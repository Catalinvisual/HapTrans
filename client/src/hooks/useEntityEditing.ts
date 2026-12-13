import { useEffect, useState } from 'react';
import { getRealtimeSocket } from '../lib/realtime';
import { useAuthStore } from '../store/authStore';

export interface EditingPeer {
  userId: string;
  name: string;
  at: number;
}

const HEARTBEAT_MS = 60_000;

/**
 * Announces that this user has the record open and returns the colleagues who
 * have it open too. The claim is a hint for the user, never a lock: the save
 * itself is protected by the record version on the server.
 */
export function useEntityEditing(entityType: string | null, entityId?: string | null) {
  const myUserId = useAuthStore((state) => state.user?.id || null);
  const [peers, setPeers] = useState<EditingPeer[]>([]);

  useEffect(() => {
    if (!entityType || !entityId) {
      setPeers([]);
      return;
    }
    const socket = getRealtimeSocket();
    const claim = { entityType, entityId };
    const announce = () => socket.emit('editing:start', claim);
    const onUpdate = (data: any) => {
      if (!data || data.entityType !== entityType || String(data.entityId) !== String(entityId)) return;
      const users = Array.isArray(data.users) ? data.users : [];
      setPeers(users.filter((user: EditingPeer) => user.userId !== myUserId));
    };
    socket.on('connect', announce);
    socket.on('editing:update', onUpdate);
    if (socket.connected) announce();
    const heartbeat = window.setInterval(announce, HEARTBEAT_MS);
    return () => {
      window.clearInterval(heartbeat);
      socket.off('connect', announce);
      socket.off('editing:update', onUpdate);
      socket.emit('editing:stop', claim);
      setPeers([]);
    };
  }, [entityType, entityId, myUserId]);

  return peers;
}
