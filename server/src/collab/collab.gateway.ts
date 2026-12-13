import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Repository } from 'typeorm';
import { User } from '../users/user.entity';

/** Room every authenticated socket of the TMS joins. */
const AUTHENTICATED_ROOM = 'authenticated';

/**
 * A colleague keeps their claim alive by re-sending `editing:start` every
 * minute. Three missed heartbeats drop the claim, so a closed laptop or a
 * killed browser never blocks the row for anyone.
 */
const PRESENCE_TTL_MS = 150_000;
const PRESENCE_CLEANUP_MS = 30_000;

interface PresenceEntry {
  userId: string;
  name: string;
  at: number;
}

/**
 * Co-editing support for the TMS.
 *
 * Two things live here, both of them hints and never permissions:
 *  - who has a record open for editing right now (in memory, per process);
 *  - a broadcast when a record was saved, so open views and open forms know
 *    that their copy is stale.
 *
 * The write itself is protected by the version check in the services. A
 * presence claim can be missed (another instance, a dropped socket) without
 * ever allowing a silent overwrite.
 */
@WebSocketGateway({ cors: { origin: '*' }, namespace: '/' })
export class CollabGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  @WebSocketServer() server: Server;

  private readonly presence = new Map<string, Map<string, PresenceEntry>>();
  private readonly names = new Map<string, string>();
  private cleanup: NodeJS.Timeout | null = null;

  constructor(
    private readonly jwtService: JwtService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  onModuleInit() {
    this.cleanup = setInterval(() => this.purgeExpired(), PRESENCE_CLEANUP_MS);
    // The timer must never keep the process alive on its own.
    (this.cleanup as any)?.unref?.();
  }

  onModuleDestroy() {
    if (this.cleanup) clearInterval(this.cleanup);
    this.cleanup = null;
  }

  private extractToken(client: Socket): string | null {
    const auth = client.handshake?.auth as { token?: string } | undefined;
    const header = String(client.handshake?.headers?.authorization || '');
    const bearer = header.replace(/^Bearer\s+/i, '');
    const query = client.handshake?.query?.token;
    const candidate = auth?.token || bearer || (typeof query === 'string' ? query : '');
    return candidate ? String(candidate) : null;
  }

  handleConnection(client: Socket) {
    const token = this.extractToken(client);
    if (!token) return;
    try {
      const payload: any = this.jwtService.verify(token);
      if (!payload?.sub) return;
      client.data.user = { id: String(payload.sub), role: payload.role };
      client.join(AUTHENTICATED_ROOM);
    } catch {
      // An invalid or expired token stays anonymous: no presence, no events.
    }
  }

  handleDisconnect(client: Socket) {
    const userId = String((client.data?.user as any)?.id || '');
    if (!userId) return;
    const touched: string[] = [];
    for (const [key, entries] of this.presence) {
      if (entries.delete(userId)) touched.push(key);
    }
    for (const key of touched) this.broadcastPresence(key);
  }

  private presenceKey(entityType?: string, entityId?: string): string | null {
    const type = String(entityType || '').trim();
    const id = String(entityId || '').trim();
    if (!type || !id) return null;
    return `${type}:${id}`;
  }

  private splitKey(key: string): { entityType: string; entityId: string } {
    const index = key.indexOf(':');
    return { entityType: key.slice(0, index), entityId: key.slice(index + 1) };
  }

  private requireUser(client: Socket): { id: string; role?: string } | null {
    const user = client.data?.user as { id: string; role?: string } | undefined;
    return user?.id ? user : null;
  }

  /** Names are only labels, so one lookup per user is enough for a session. */
  private async displayName(userId: string): Promise<string> {
    const cached = this.names.get(userId);
    if (cached) return cached;
    const user = await this.users
      .findOne({ where: { id: userId }, select: ['id', 'name', 'email'] })
      .catch(() => null);
    const name = user?.name || user?.email || 'TMS';
    this.names.set(userId, name);
    return name;
  }

  private presencePayload(key: string) {
    const { entityType, entityId } = this.splitKey(key);
    const entries = [...(this.presence.get(key)?.values() || [])]
      .sort((a, b) => a.at - b.at)
      .map((entry) => ({ userId: entry.userId, name: entry.name, at: entry.at }));
    return { entityType, entityId, users: entries };
  }

  private broadcastPresence(key: string) {
    if (!this.server) return;
    this.server.to(AUTHENTICATED_ROOM).emit('editing:update', this.presencePayload(key));
  }

  private purgeExpired() {
    const now = Date.now();
    const touched: string[] = [];
    for (const [key, entries] of this.presence) {
      for (const [userId, entry] of entries) {
        if (now - entry.at > PRESENCE_TTL_MS) entries.delete(userId);
      }
      if (entries.size === 0) this.presence.delete(key);
      else touched.push(key);
    }
    for (const key of touched) this.broadcastPresence(key);
  }

  @SubscribeMessage('editing:start')
  async handleEditingStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { entityType?: string; entityId?: string },
  ) {
    const user = this.requireUser(client);
    const key = this.presenceKey(data?.entityType, data?.entityId);
    if (!user || !key) return;
    const name = await this.displayName(user.id);
    const entries = this.presence.get(key) || new Map<string, PresenceEntry>();
    entries.set(user.id, { userId: user.id, name, at: Date.now() });
    this.presence.set(key, entries);
    this.broadcastPresence(key);
    return this.presencePayload(key);
  }

  @SubscribeMessage('editing:stop')
  handleEditingStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { entityType?: string; entityId?: string },
  ) {
    const user = this.requireUser(client);
    const key = this.presenceKey(data?.entityType, data?.entityId);
    if (!user || !key) return;
    const entries = this.presence.get(key);
    if (!entries?.delete(user.id)) return;
    if (entries.size === 0) this.presence.delete(key);
    this.broadcastPresence(key);
  }

  /** Who has this record open right now, for the form that is opening. */
  presenceFor(entityType: string, entityId: string) {
    const key = this.presenceKey(entityType, entityId);
    if (!key) return [];
    const now = Date.now();
    return this.presencePayload(key).users.filter((entry) => now - entry.at <= PRESENCE_TTL_MS);
  }

  /**
   * One event per saved record. The TMS reloads the affected list and marks an
   * open form as stale; it never performs the write on behalf of the server.
   */
  broadcastEntityUpdate(data: {
    entityType: string;
    entityId: string;
    version?: number | null;
    updatedBy?: { id: string | null; name: string | null } | null;
    at?: string;
  }) {
    if (!this.server) return;
    this.server.to(AUTHENTICATED_ROOM).emit('entityUpdated', {
      ...data,
      at: data.at || new Date().toISOString(),
    });
  }
}
