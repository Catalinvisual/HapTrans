/**
 * Single source of truth for the commercial tariff defaults.
 *
 * These values used to be duplicated in AppController.getTariffSettings(). They
 * live here so the settings screen, the public quote endpoint and the pricing
 * engine can never drift apart again.
 */
export const DEFAULT_TARIFF_SETTINGS = {
  minPricePerKm: 1.30,
  minTripPrice: 250,
  fuelSurchargePercent: 8,
  profitMarginPercent: 15,
  handlingFee: 50,
  weightSurchargePercent: 8,
  weightThresholdKg: 20000,
  palletFactorSmall: 60,
  palletFactorMedium: 85,
  palletFactorFull: 100,
  adrSurchargeFee: 100,
  frigoSurchargeFee: 120,
  urgentSurchargeFee: 150,
  tailLiftSurchargeFee: 60,
  nightSurchargeFee: 80,
  weekendSurchargeFee: 150,
  holidaySurchargeFee: 200,
} as const;

export type TariffSettings = { [K in keyof typeof DEFAULT_TARIFF_SETTINGS]: number };

/** A stored settings blob, possibly partial or with numeric strings. */
export type TariffSettingsInput = Partial<Record<keyof TariffSettings, unknown>> | null | undefined;

export function defaultTariffSettings(): TariffSettings {
  return { ...DEFAULT_TARIFF_SETTINGS };
}
