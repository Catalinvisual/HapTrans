import i18n from './i18n';
import { PDF_LANG_ORDER, pdfLabels } from './pdfI18n';

export type PdfLang = (typeof PDF_LANG_ORDER)[number];

export const PDF_LANGUAGES: { code: PdfLang; label: string; flag: string }[] = [
  { code: 'ro', label: 'Română', flag: 'https://flagcdn.com/w40/ro.png' },
  { code: 'en', label: 'English', flag: 'https://flagcdn.com/w40/gb.png' },
  { code: 'nl', label: 'Nederlands', flag: 'https://flagcdn.com/w40/nl.png' },
  { code: 'de', label: 'Deutsch', flag: 'https://flagcdn.com/w40/de.png' },
  { code: 'fr', label: 'Français', flag: 'https://flagcdn.com/w40/fr.png' },
  { code: 'es', label: 'Español', flag: 'https://flagcdn.com/w40/es.png' },
  { code: 'pl', label: 'Polski', flag: 'https://flagcdn.com/w40/pl.png' },
];

const STORAGE_KEY = 'hapcargo_pdf_lang';

export function normalizePdfLang(value: string | null | undefined): PdfLang | null {
  const code = String(value || '').toLowerCase().slice(0, 2);
  return (PDF_LANG_ORDER as readonly string[]).includes(code) ? (code as PdfLang) : null;
}

/** Language chosen for the next PDF, falling back to the current UI language. */
export function getPdfLang(): PdfLang {
  try {
    const stored = normalizePdfLang(window.localStorage.getItem(STORAGE_KEY));
    if (stored) return stored;
  } catch {
    /* storage disabled */
  }
  return normalizePdfLang(i18n.language) || 'en';
}

export function rememberPdfLang(lang: PdfLang): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* storage disabled */
  }
}

/**
 * Returns a translator for one PDF language. Every key lives in pdfI18n.ts, so
 * a document never mixes a translated label with an English one.
 */
export function pdfTranslator(lang?: string | null) {
  const code = normalizePdfLang(lang) || getPdfLang();
  const index = PDF_LANG_ORDER.indexOf(code);
  return (key: string, fallback?: string, vars?: Record<string, string | number>): string => {
    const row = pdfLabels[key];
    let text = row ? row[index] : undefined;
    if (!text) text = fallback ?? key;
    if (vars) {
      for (const [name, value] of Object.entries(vars)) {
        text = text.replace(new RegExp(`\\{\\{${name}\\}\\}`, 'g'), String(value));
      }
    }
    return text;
  };
}

export type PdfT = ReturnType<typeof pdfTranslator>;

/** Translates a stored status code (e.g. maintenance, en_route_to_delivery). */
export function pdfStatusLabel(status: unknown, t: PdfT): string {
  const key = String(status || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!key) return '—';
  const translated = t(`st_${key}`, '');
  if (translated) return translated;
  return key
    .split('_')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Translator over the main UI dictionary, fixed to one PDF language. */
export function fixedTranslator(lang?: string | null): (key: string, fallbackOrOptions?: any, vars?: Record<string, any>) => string {
  const code = normalizePdfLang(lang) || getPdfLang();
  const fixed = i18n.getFixedT(code) as any;
  return (key: string, fallbackOrOptions?: any, vars?: Record<string, any>) => {
    const opts = fallbackOrOptions && typeof fallbackOrOptions === 'object'
      ? { ...fallbackOrOptions }
      : { ...(vars || {}), defaultValue: fallbackOrOptions ?? key };
    if (!('defaultValue' in opts)) opts.defaultValue = key;
    const result = fixed(key, opts);
    return typeof result === 'string' ? result : key;
  };
}
