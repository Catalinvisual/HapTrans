import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';
import { PDF_LANGUAGES, getPdfLang, rememberPdfLang } from '../../lib/pdfLang';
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
 * Wraps an existing PDF button. A click opens the language menu anchored to the
 * button; picking a language calls onPick with it.
 */
export function PdfLangPicker({
  onPick,
  children,
  className = '',
  align = 'right',
}: {
  onPick: (lang: PdfLang) => void;
  children: React.ReactNode;
  className?: string;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const select = (lang: PdfLang) => {
    rememberPdfLang(lang);
    setOpen(false);
    onPick(lang);
  };

  return (
    <div
      ref={wrapRef}
      className={`relative inline-flex ${className}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setOpen((prev) => !prev);
      }}
    >
      {children}
      {open && (
        <PdfLangMenuList
          value={getPdfLang()}
          onSelect={select}
          onClose={() => setOpen(false)}
          anchor={wrapRef.current}
          align={align}
        />
      )}
    </div>
  );
}

export default PdfLangSwitch;
