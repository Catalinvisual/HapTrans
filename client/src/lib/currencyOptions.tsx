/**
 * One currency list for every dropdown in the TMS. The label is plain text
 * (`EUR · Euro`): no coloured badge, so every field reads the same.
 */
export interface CurrencyDef {
  code: string;
  symbol: string;
  name: string;
}

export const CURRENCY_DEFS: CurrencyDef[] = [
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'RON', symbol: 'lei', name: 'Romanian leu' },
  { code: 'USD', symbol: '$', name: 'US dollar' },
  { code: 'GBP', symbol: '£', name: 'Pound sterling' },
  { code: 'PLN', symbol: 'zł', name: 'Polish złoty' },
  { code: 'HUF', symbol: 'Ft', name: 'Hungarian forint' },
  { code: 'CZK', symbol: 'Kč', name: 'Czech koruna' },
  { code: 'BGN', symbol: 'лв', name: 'Bulgarian lev' },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss franc' },
  { code: 'SEK', symbol: 'kr', name: 'Swedish krona' },
  { code: 'NOK', symbol: 'kr', name: 'Norwegian krone' },
  { code: 'DKK', symbol: 'kr', name: 'Danish krone' },
  { code: 'TRY', symbol: '₺', name: 'Turkish lira' },
  { code: 'UAH', symbol: '₴', name: 'Ukrainian hryvnia' },
  { code: 'MDL', symbol: 'L', name: 'Moldovan leu' },
  { code: 'RSD', symbol: 'дин', name: 'Serbian dinar' },
  { code: 'HRK', symbol: '€', name: 'Croatian euro' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian dollar' },
  { code: 'AUD', symbol: 'A$', name: 'Australian dollar' },
  { code: 'CNY', symbol: '¥', name: 'Chinese yuan' },
  { code: 'JPY', symbol: '¥', name: 'Japanese yen' },
];

export function currencyDef(code?: string | null): CurrencyDef {
  const upper = String(code || '').toUpperCase();
  return CURRENCY_DEFS.find((item) => item.code === upper) || {
    code: upper || 'EUR',
    symbol: upper || '€',
    name: upper || 'Euro',
  };
}

/** Plain `EUR (€)` text for selects that only accept strings. */
export function currencyText(code?: string | null): string {
  const def = currencyDef(code);
  return `${def.code} (${def.symbol})`;
}

export function currencyPlainOptions(): Array<{ value: string; label: string }> {
  return CURRENCY_DEFS.map((def) => ({ value: def.code, label: `${def.code} · ${def.name}` }));
}

/** Option for CustomSelect: code and name, no icon. */
export function currencySelectOptions(): Array<{ value: string; label: string }> {
  return CURRENCY_DEFS.map((def) => ({ value: def.code, label: `${def.code} · ${def.name}` }));
}
