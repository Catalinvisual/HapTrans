import { useTranslation } from 'react-i18next';
import type { RecordCollaboration } from '../../hooks/useRecordCollaboration';
import { useAuthStore } from '../../store/authStore';

interface CollabHintProps {
  collab: RecordCollaboration;
  /** Reloads the record from the server, so the form shows the current copy. */
  onReload?: () => void;
  className?: string;
}

/** A colleague who touched the record this recently is worth telling about. */
const RECENT_MINUTES = 30;

/**
 * One short line for co-editing. Shown only when it has something to say:
 * a colleague has the record open, it changed, our save was refused, or
 * someone edited the same record in the last half hour.
 */
export default function CollabHint({ collab, onReload, className }: CollabHintProps) {
  const { t } = useTranslation();
  const myUserId = useAuthStore((state) => state.user?.id || null);
  const { peers, conflict, stale, lastEdit } = collab;

  const lastEditAt = lastEdit?.at ? new Date(lastEdit.at).getTime() : null;
  const minutes = lastEditAt === null ? 0 : Math.max(1, Math.round((Date.now() - lastEditAt) / 60_000));
  const recent = !conflict
    && !stale
    && peers.length === 0
    && Boolean(lastEdit?.name)
    && lastEdit?.id !== myUserId
    && lastEditAt !== null
    && minutes <= RECENT_MINUTES;

  if (!peers.length && !conflict && !stale && !recent) return null;

  const tone = recent
    ? 'bg-surface border-border text-text-secondary'
    : 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30';
  const dot = recent ? 'bg-text-secondary/60' : 'bg-amber-500';
  const text = recent ? 'text-text-secondary' : 'text-amber-800 dark:text-amber-200';

  const label = conflict
    ? t('collab_conflict', '{{name}} saved it first', {
        name: conflict.lastEditedBy || t('collab_colleague', 'A colleague'),
      })
    : stale
      ? t('collab_stale', 'Changed while you edit')
      : peers.length > 0
        ? t('collab_editing', '{{name}} is editing', { name: peers.map((peer) => peer.name).join(', ') })
        : t('collab_recent', '{{name}} saved it {{minutes}} min ago', {
            name: lastEdit?.name || '',
            minutes,
          });

  return (
    <div className={`flex items-center gap-2 px-3 py-1 rounded-lg text-[11px] border ${tone} ${className || ''}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />
      <span className={`truncate ${text}`}>{label}</span>
      {(conflict || stale) && onReload && (
        <button
          type="button"
          onClick={onReload}
          className="ml-auto shrink-0 px-2 py-0.5 rounded-md border border-amber-300 dark:border-amber-500/40 font-semibold text-amber-800 dark:text-amber-200"
        >
          {t('collab_reload', 'Reload')}
        </button>
      )}
    </div>
  );
}
