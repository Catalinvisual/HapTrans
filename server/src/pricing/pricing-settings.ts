import { PRICING_RULE_DEFS } from './pricing-rule-defs';

/**
 * Legacy-shaped defaults, derived from the single rule catalogue.
 *
 * These exist only for backward compatibility with callers that still read the
 * old `tariff_settings` shape (and for tests). The engine itself has no baked-in
 * values: it receives resolved rules.
 */
const numericDefaults: Record<string, number> = {};
for (const def of PRICING_RULE_DEFS) {
  if (!def.legacyKey) continue;
  if (typeof def.defaultValue !== 'number') continue;
  numericDefaults[def.legacyKey] = def.defaultValue;
}

export const DEFAULT_TARIFF_SETTINGS = {
  ...numericDefaults,
  handlingAppliesTo: 'groupage',
} as const;

export type TariffSettings = Record<string, number | string | undefined>;

export function defaultTariffSettings(): TariffSettings {
  return { ...DEFAULT_TARIFF_SETTINGS };
}
