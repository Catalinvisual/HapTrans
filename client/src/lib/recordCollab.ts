import api from './api';

export interface RecordEditor {
  userId: string;
  name: string;
  at: number;
}

export interface RecordSnapshot {
  entityType: string;
  entityId: string;
  version: number;
  updatedById: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
  editors: RecordEditor[];
}

export type RecordTarget = { entityType: string; entityId: string };

/**
 * Version the TMS holds for a record, per browser tab. It is refreshed each
 * time a form opens, so a save sends the number the user actually looked at.
 */
const versions = new Map<string, number>();

const keyOf = (entityType: string, entityId: string) => `${entityType}:${entityId}`;

export function rememberRecordVersion(entityType: string, entityId: string, version: number) {
  if (Number.isFinite(Number(version))) versions.set(keyOf(entityType, entityId), Number(version));
}

export function knownRecordVersion(entityType: string, entityId: string): number | null {
  const stored = versions.get(keyOf(entityType, entityId));
  return typeof stored === 'number' ? stored : null;
}

/** Version, last editor and current editors of one record, in one request. */
export async function fetchRecordSnapshot(entityType: string, entityId: string): Promise<RecordSnapshot | null> {
  try {
    const { data } = await api.get(
      `/collab/records/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`,
    );
    const snapshot: RecordSnapshot = {
      entityType,
      entityId,
      version: Number(data?.version ?? 0),
      updatedById: data?.updatedById ?? null,
      updatedByName: data?.updatedByName ?? null,
      updatedAt: data?.updatedAt ?? null,
      editors: Array.isArray(data?.editors) ? data.editors : [],
    };
    rememberRecordVersion(entityType, entityId, snapshot.version);
    return snapshot;
  } catch {
    // Co-editing is a hint: a failed lookup must never block the form.
    return null;
  }
}

/**
 * Sends the write with the version this tab loaded. The server refuses it when
 * a colleague saved in between.
 */
export async function saveRecord(
  method: 'post' | 'patch' | 'put' | 'delete',
  url: string,
  data: any,
  target: RecordTarget,
) {
  const version = knownRecordVersion(target.entityType, target.entityId)
    ?? (await fetchRecordSnapshot(target.entityType, target.entityId))?.version
    ?? null;
  const headers: Record<string, string> = version === null ? {} : { 'x-record-version': String(version) };
  const response = await api.request({ method, url, data, headers });
  rememberRecordVersion(target.entityType, target.entityId, version === null ? 1 : version + 1);
  return response;
}

export function isEditConflict(error: any): boolean {
  return error?.response?.status === 409 && error?.response?.data?.code === 'EDIT_CONFLICT';
}
