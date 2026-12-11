import type { ReactNode } from 'react';

/**
 * One currency list for every dropdown in the TMS. The coloured badge keeps a
 * currency recognisable at a glance (Windows does not render flag emoji), and
 * every entry carries its ISO code and its name.
 */
export interface CurrencyDef {
  code: string;
  symbol: string;
  name: string;
  color: string;
}

export const CURRENCY_DEFS: CurrencyDef[] = [
  { code: 'EUR', symbol: '€', name: 'Euro', color: '#2563EB' },
  { code: 'RON', symbol: 'lei', name: 'Romanian leu', color: '#F59E0B' },
  { code: 'USD', symbol: '$', name: 'US dollar', color: '#16A34A' },
  { code: 'GBP', symbol: '£', name: 'Pound sterling', color: '#7C3AED' },
  { code: 'PLN', symbol: 'zł', name: 'Polish złoty', color: '#DC2626' },
  { code: 'HUF', symbol: 'Ft', name: 'Hungarian forint', color: '#0EA5E9' },
  { code: 'CZK', symbol: 'Kč', name: 'Czech koruna', color: '#14B8A6' },
  { code: 'BGN', symbol: 'лв', name: 'Bulgarian lev', color: '#EA580C' },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss franc', color: '#E11D48' },
  { code: 'SEK', symbol: 'kr', name: 'Swedish krona', color: '#0891B2' },
  { code: 'NOK', symbol: 'kr', name: 'Norwegian krone', color: '#4F46E5' },
  { code: 'DKK', symbol: 'kr', name: 'Danish krone', color: '#DB2777' },
  { code: 'TRY', symbol: '₺', name: 'Turkish lira', color: '#DC2626' },
  { code: 'UAH', symbol: '₴', name: 'Ukrainian hryvnia', color: '#2563EB' },
  { code: 'MDL', symbol: 'L', name: 'Moldovan leu', color: '#7C3AED' },
  { code: 'RSD', symbol: 'дин', name: 'Serbian dinar', color: '#0F766E' },
  { code: 'HRK', symbol: '€', name: 'Croatian euro', color: '#0EA5E9' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian dollar', color: '#EF4444' },
  { code: 'AUD', symbol: 'A$', name: 'Australian dollar', color: '#F59E0B' },
  { code: 'CNY', symbol: '¥', name: 'Chinese yuan', color: '#B91C1C' },
  { code: 'JPY', symbol: '¥', name: 'Japanese yen', color: '#BE123C' },
];

export function currencyDef(code?: string | null): CurrencyDef {
  const upper = String(code || '').toUpperCase();
  return CURRENCY_DEFS.find((item) => item.code === upper) || {
    code: upper || 'EUR',
    symbol: upper || '€',
    name: upper || 'Euro',
    color: '#64748B',
  };
}

/** Plain `EUR (€)` text for selects that only accept strings. */
export function currencyText(code?: string | null): string {
  const def = currencyDef(code);
  return `${def.code} (${def.symbol})`;
}

export function currencyPlainOptions(): Array<{ value: string; label: string }> {
  return CURRENCY_DEFS.map((def) => ({ value: def.code, label: currencyText(def.code) }));
}

/** Rich option for CustomSelect: coloured symbol badge, ISO code and name. */
export function currencySelectOptions(): Array<{ value: string; label: ReactNode }> {
  return CURRENCY_DEFS.map((def) => ({
    value: def.code,
    label: (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <span
          className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[9px] font-black leading-none text-white shadow-sm"
          style={{ backgroundColor: def.color }}
        >
          {def.symbol}
        </span>
        <span className="font-bold">{def.code}</span>
        <span className="truncate text-[11px] font-medium text-slate-400">{def.name}</span>
      </span>
    ),
  }));
}
