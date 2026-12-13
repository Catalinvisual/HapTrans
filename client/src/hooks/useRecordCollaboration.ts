import { useEffect, useState } from 'react';
import api from '../lib/api';
import {
  fetchRecordSnapshot,
  isEditConflict,
  rememberRecordVersion,
  saveRecord,
} from '../lib/recordCollab';
import { useEntityEditing } from './useEntityEditing';

/**
 * Everything a form needs to work next to a colleague: who else has the record
 * open, who wrote it last, and whether the copy on screen is still current.
 *
 * The write itself is guarded on the server through the record version.
 */
export function useRecordCollaboration(entityType: string | null, entityId?: string | null) {
  const peers = useEntityEditing(entityType, entityId || null);
  const [lastEdit, setLastEdit] = useState<{ id: string | null; name: string | null; at: string | null } | null>(null);
  const [conflict, setConflict] = useState<any>(null);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    setConflict(null);
    setStale(false);
    if (!entityType || !entityId) {
      setLastEdit(null);
      return;
    }
    let alive = true;
    fetchRecordSnapshot(entityType, entityId).then((snapshot) => {
      if (!alive || !snapshot) return;
      setLastEdit(snapshot.updatedByName
        ? { id: snapshot.updatedById, name: snapshot.updatedByName, at: snapshot.updatedAt }
        : null);
    });
    const onUpdated = (event: any) => {
      const detail = event?.detail;
      if (!detail || detail.entityType !== entityType || String(detail.entityId) !== String(entityId)) return;
      setStale(true);
      if (detail.version) rememberRecordVersion(entityType, entityId, Number(detail.version));
      if (detail.updatedBy?.name) {
        setLastEdit({ id: detail.updatedBy.id ?? null, name: detail.updatedBy.name, at: detail.at ?? null });
      }
    };
    window.addEventListener('hapcargo:entity-updated', onUpdated);
    return () => {
      alive = false;
      window.removeEventListener('hapcargo:entity-updated', onUpdated);
    };
  }, [entityType, entityId]);

  /** Save with the version this form loaded. Replaces a plain `api.patch`. */
  const save = async (
    method: 'post' | 'patch' | 'put' | 'delete',
    url: string,
    data?: any,
  ) => {
    if (!entityType || !entityId) return api.request({ method, url, data });
    const response = await saveRecord(method, url, data, { entityType, entityId });
    setStale(false);
    setConflict(null);
    return response;
  };

  /** True when the save was refused because a colleague wrote first. */
  const captureConflict = (error: any) => {
    if (!isEditConflict(error)) return false;
    setConflict(error.response.data);
    setStale(true);
    return true;
  };

  const clear = () => {
    setConflict(null);
    setStale(false);
  };

  return { peers, lastEdit, conflict, stale, save, captureConflict, clear };
}

export type RecordCollaboration = ReturnType<typeof useRecordCollaboration>;
