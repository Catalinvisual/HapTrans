import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Check, FileText, Globe, X } from 'lucide-react';
import { PDF_LANGUAGES, getPdfLang, rememberPdfLang, pdfTranslator, normalizePdfLang } from '../../lib/pdfLang';
import type { PdfLang } from '../../lib/pdfLang';

/**
 * The header language switch, reused for PDF generation. It changes the
 * document language only — the interface stays in the user's language.
 */
function PdfLangMenuList({
  value,
  onSelect,
  onClose,
  anchor,
  align = 'right',
}: {
  value: PdfLang;
  onSelect: (lang: PdfLang) => void;
  onClose: () => void;
  anchor: HTMLElement | null;
  align?: 'left' | 'right';
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  const width = 196;

  useLayoutEffect(() => {
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const height = PDF_LANGUAGES.length * 42 + 8;
    let left = align === 'left' ? rect.left : rect.right - width;
    left = Math.max(8, Math.min(left, vw - width - 8));
    const below = rect.bottom + 8;
    const top = below + height <= vh - 8 ? below : Math.max(8, rect.top - height - 8);
    setPos({ left, top, width });
  }, [anchor, align]);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (anchor && anchor.contains(target)) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [anchor, onClose]);

  if (!pos) return null;

  return createPortal(
    <div
      ref={menuRef}
      role="listbox"
      aria-label="PDF language"
      className="fixed z-[10060] overflow-hidden rounded-xl border border-border bg-card shadow-2xl animate-fade-in"
      style={{ left: pos.left, top: pos.top, width: pos.width }}
    >
      {PDF_LANGUAGES.map((lang) => {
        const active = lang.code === value;
        return (
          <button
            key={lang.code}
            type="button"
            role="option"
            aria-selected={active}
            onClick={() => onSelect(lang.code)}
            className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-sm transition-colors ${
              active ? 'bg-primary/10 font-semibold text-primary' : 'text-text hover:bg-surface'
            }`}
          >
            <img
              src={lang.flag}
              alt={lang.label}
              className="h-5 w-5 shrink-0 select-none rounded-full border border-border object-cover shadow-sm"
            />
            <span className="truncate font-semibold">{lang.label}</span>
            {active && <Check className="ml-auto h-3.5 w-3.5 shrink-0 text-primary" />}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}

/**
 * Centered modal shown before a PDF is generated. Its texts follow the
 * interface language; picking a language confirms and starts the export.
 */
function PdfLangDialog({
  initial,
  onSelect,
  onClose,
}: {
  initial: PdfLang;
  onSelect: (lang: PdfLang) => void;
  onClose: () => void;
}) {
  const { i18n } = useTranslation();
  const uiTranslator = pdfTranslator(normalizePdfLang(i18n.language) || 'en');
  const [selected, setSelected] = useState<PdfLang>(initial);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Enter' && (event.target as HTMLElement)?.closest('[role="dialog"]')) {
        onSelect(selected);
      }
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose, onSelect, selected]);

  const content = (
    <div
      data-pdf-lang-dialog=""
      className="fixed inset-0 z-[100002] flex items-center justify-center p-4"
      onMouseDown={(event) => {
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.stopPropagation();
      }}
    >
      <div
        className="absolute inset-0 bg-slate-900/20 backdrop-blur-sm animate-fade-in dark:bg-black/60"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-lang-title"
        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-border/70 bg-card text-text shadow-[0_24px_60px_-24px_rgba(15,23,42,0.35)] animate-fade-in dark:shadow-2xl"
      >
        <div className="flex items-start gap-3 border-b border-border/60 px-5 pb-4 pt-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <FileText className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="pdf-lang-title" className="text-base font-black text-text">
              {uiTranslator('ui_pdf_lang_title')}
            </h2>
            <p className="mt-1 text-xs font-medium leading-relaxed text-text-secondary">
              {uiTranslator('ui_pdf_lang_subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
            className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-surface hover:text-text"
            aria-label={uiTranslator('ui_pdf_lang_cancel')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4">
          <div className="mb-2 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-text-secondary">
            <Globe className="h-3.5 w-3.5 text-primary" />
            {uiTranslator('ui_pdf_lang_title')}
          </div>
          <div role="radiogroup" className="grid grid-cols-2 gap-2">
            {PDF_LANGUAGES.map((lang) => {
              const active = lang.code === selected;
              return (
                <button
                  key={lang.code}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSelected(lang.code)}
                  onDoubleClick={() => onSelect(lang.code)}
                  className={`group flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm transition-all ${
                    active
                      ? 'border-primary bg-primary/10 text-primary shadow-sm'
                      : 'border-border/70 bg-surface/40 text-text hover:border-primary/50 hover:bg-orange-50 dark:hover:bg-primary/15'
                  }`}
                >
                  <img
                    src={lang.flag}
                    alt={lang.label}
                    className="h-6 w-6 shrink-0 select-none rounded-full border border-border object-cover shadow-sm"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{lang.label}</span>
                    <span className="block text-[10px] font-bold uppercase tracking-wide text-text-secondary">
                      {lang.code}
                    </span>
                  </span>
                  {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border/60 bg-surface/40 px-5 py-4">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
            className="btn-secondary !px-4 !py-2 text-xs"
          >
            {uiTranslator('ui_pdf_lang_cancel')}
          </button>
          <button
            type="button"
            onClick={() => onSelect(selected)}
            className="btn-primary !px-4 !py-2 text-xs"
          >
            <FileText className="h-3.5 w-3.5" />
            {uiTranslator('ui_pdf_lang_generate')}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : null;
}

/** Standalone switch (flag + code + chevron), same look as the header language switch. */
export function PdfLangSwitch({
  value,
  onChange,
  className = '',
}: {
  value: PdfLang;
  onChange: (lang: PdfLang) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const current = PDF_LANGUAGES.find((lang) => lang.code === value) || PDF_LANGUAGES[1];

  const select = useCallback(
    (lang: PdfLang) => {
      rememberPdfLang(lang);
      onChange(lang);
      setOpen(false);
    },
    [onChange],
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 text-xs font-bold text-text shadow-sm transition-all hover:border-primary/50 hover:bg-orange-50 ${className}`}
        title={current.label}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <img src={current.flag} alt={current.label} className="h-4 w-4 rounded-full border border-border object-cover" />
        <span className="uppercase text-text-secondary">{current.code}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-text-secondary transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <PdfLangMenuList value={value} onSelect={select} onClose={() => setOpen(false)} anchor={triggerRef.current} />
      )}
    </>
  );
}

/**
 * Wraps an existing PDF button. A click opens a centered language dialog;
 * confirming with a language calls onPick with it.
 */
export function PdfLangPicker({
  onPick,
  children,
  className = '',
}: {
  onPick: (lang: PdfLang) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  const select = (lang: PdfLang) => {
    rememberPdfLang(lang);
    setOpen(false);
    onPick(lang);
  };

  return (
    <div
      className={`relative inline-flex ${className}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        // Clicks inside the portalled dialog bubble through the React tree.
        // Ignore them here so closing the dialog never reopens it.
        if ((event.target as HTMLElement | null)?.closest?.('[data-pdf-lang-dialog]')) return;
        setOpen(true);
      }}
    >
      {children}
      {open && (
        <PdfLangDialog
          initial={getPdfLang()}
          onSelect={select}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

export default PdfLangSwitch;
