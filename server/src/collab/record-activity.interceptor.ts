import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, catchError, tap, throwError } from 'rxjs';
import { CollabGateway } from './collab.gateway';
import { RecordActivityService } from './record-activity.service';
import { resolveRecordTarget } from './record-target';

const WRITE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);
const VERSION_HEADER = 'x-record-version';

/**
 * Applies co-editing to every TMS write, without touching each service.
 *
 * - The version is taken atomically before the handler runs. A form that sends
 *   the number it loaded is refused with 409 EDIT_CONFLICT when a colleague
 *   wrote in between; the answer names that colleague.
 * - After a successful write the other screens hear about it (entityUpdated)
 *   and an open form on the same record marks its copy as stale.
 *
 * Callers that send no version (driver app, imports, cron) are only counted,
 * never refused.
 */
@Injectable()
export class RecordActivityInterceptor implements NestInterceptor {
  constructor(
    private readonly activity: RecordActivityService,
    private readonly collab: CollabGateway,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const request = context.switchToHttp().getRequest();
    const method = String(request?.method || '').toUpperCase();
    if (!WRITE_METHODS.has(method)) return next.handle();

    const target = resolveRecordTarget(String(request?.originalUrl || request?.url || ''));
    if (!target) return next.handle();

    const header = request?.headers?.[VERSION_HEADER];
    const rawVersion = Array.isArray(header) ? header[0] : header;
    const expected = rawVersion === undefined || rawVersion === null || rawVersion === ''
      ? null
      : Number(rawVersion);
    const user = request?.user || null;

    const claim = await this.activity.claim(
      target.entityType,
      target.entityId,
      expected !== null && Number.isFinite(expected) ? expected : null,
      user,
    );

    if (!claim.ok) {
      throw new ConflictException({
        code: 'EDIT_CONFLICT',
        message: 'This record was saved by someone else in the meantime',
        entityType: target.entityType,
        entityId: target.entityId,
        currentVersion: claim.current.version,
        updatedAt: claim.current.updatedAt,
        lastEditedBy: claim.current.updatedByName,
      });
    }

    return next.handle().pipe(
      tap(() => {
        this.collab.broadcastEntityUpdate({
          entityType: target.entityType,
          entityId: target.entityId,
          version: claim.version,
          updatedBy: { id: user?.id ?? null, name: user?.name ?? user?.email ?? null },
        });
      }),
      catchError((error) => {
        // The write did not happen, so the version must not be spent either.
        void this.activity.release(target.entityType, target.entityId, claim.version);
        return throwError(() => error);
      }),
    );
  }
}
