import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, PowerOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface InactiveSectionProps {
  count: number;
  children: ReactNode;
  defaultOpen?: boolean;
}

/**
 * Collapsible "Inactive" panel rendered at the bottom of a master-data page.
 * Inactive records keep all their details here and can be reactivated.
 */
export default function InactiveSection({ count, children, defaultOpen = true }: InactiveSectionProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultOpen);
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <section
      className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden"
      aria-label={t('inactive_section_title', 'Inactive')}
    >
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        className="w-full px-3 py-2.5 flex items-center gap-2 text-left hover:bg-surface/50 transition-colors"
      >
        <span className="w-7 h-7 rounded-lg bg-surface text-text-secondary flex items-center justify-center shrink-0">
          <PowerOff className="w-3.5 h-3.5" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-2">
            <span className="text-sm font-bold text-text-primary">{t('inactive_section_title', 'Inactive')}</span>
            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-surface border border-border text-text-secondary">
              {count}
            </span>
          </span>
          <span className="block text-[11px] text-text-secondary truncate">
            {t('inactive_section_hint', 'Inactive records keep all their data. You can reactivate them at any time.')}
          </span>
        </span>
        <Chevron className="w-4 h-4 text-text-secondary shrink-0" />
      </button>
      {open && (
        <div className="border-t border-border/70 opacity-90">
          {count > 0 ? children : (
            <div className="p-8 text-center text-sm text-text-secondary">
              {t('inactive_empty', 'No inactive records.')}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
