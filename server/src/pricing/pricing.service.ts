import { Injectable } from '@nestjs/common';

export type TransportMode = 'ftl' | 'groupage' | 'express';

export interface PriceLine {
  /** Stable key the UI translates; never a raw user-facing sentence. */
  key: string;
  /** Amount in EUR (2 decimals). Negative only for explicit discounts. */
  amount: number;
  /** Language-neutral arithmetic for audit: "1 200 km × 1,30 €/km × 1,00". */
  formula?: string;
}

export interface PriceFloorLine {
  key: 'min_trip_price' | 'min_price_per_km' | 'cost_floor';
  amount: number;
  applied: boolean;
}

const MONEY = (v: number) => Math.round(v * 100) / 100;
const ceil10 = (v: number) => Math.ceil(v / 10) * 10;
const has = (v: any) => v !== undefined && v !== null && v !== '';

/**
 * Pricing Engine — the single place that turns a trip into a commercial price.
 *
 * Layering (never mixed):
 *   • Cost Engine  (`FinanceService.costEstimate`)  → what the trip costs us.
 *   • Pricing Engine (this service)                 → what we charge.
 *   • Quote Generator (`QuotesService`)             → the offer document.
 *
 * Order of calculation (approved Phase 2):
 *   1. transport base      distance × commercial rate per km
 *   2. volume modifier     pallet band, applied to the transport base only
 *   3. additions           handling (when the service applies) + selected
 *                          special services, each only when its rule is active
 *   4. weight surcharge    % of the transport component only
 *   5. fuel surcharge      % of the transport component only (never on handling
 *                          or special services: those are not fuel-driven)
 *   6. margin              price = base / (1 − margin), a margin on the selling
 *                          price, never a markup
 *   7. floors              minimum trip price, minimum €/km and the fleet cost
 *                          floor are applied LAST, so no modifier can push the
 *                          price below any of them
 *
 * Every amount is returned in `breakdown` with its formula, so a dispatcher can
 * see exactly where each euro comes from.
 */
@Injectable()
export class PricingService {
  computeQuote(
    settings: any,
    distanceKm: number,
    body: any,
    fleetCostPerKm: number | null = null,
    rulesMeta?: {
      version?: string;
      source?: string;
      disabled?: string[];
      unconfigured?: string[];
    },
  ) {
    const dist = Number(distanceKm) || 0;
    const weight = Number(body?.weightKg) || 5000;
    const pallets = Number(body?.pallets) || 10;
    // Transport mode is a business classification, not a pallet count: an
    // explicit selection (or the transport type already stored on the order)
    // always wins. The pallet heuristic is a last resort and is flagged.
    const resolvedMode = this.resolveTransportMode(body, pallets, settings);
    const mode: TransportMode = resolvedMode.mode;

    // ------------------------------------------------------------------ rates
    // Every rate comes from the resolved pricing rules; the engine holds no
    // defaults of its own. A required rule that is missing stops the price
    // instead of silently becoming zero.
    const baseRatePerKm = Number(settings?.minPricePerKm);
    const marginSetting = Number(settings?.profitMarginPercent);
    const missingRequired: string[] = [];
    if (!Number.isFinite(baseRatePerKm) || baseRatePerKm <= 0) missingRequired.push('base_rate_per_km');
    if (!Number.isFinite(marginSetting)) missingRequired.push('default_margin_pct');
    if (missingRequired.length) {
      return {
        success: false,
        error: 'pricing_rules_incomplete',
        missingRules: missingRequired,
        rules: rulesMeta ?? null,
      };
    }
    const minPricePerKmFloor = Number(settings?.minPricePerKmFloor) > 0
      ? Number(settings.minPricePerKmFloor)
      : null;
    const minTripPrice = Number(settings?.minTripPrice) > 0 ? Number(settings.minTripPrice) : null;
    const fuelSurchargePercent = Number(settings?.fuelSurchargePercent) > 0 ? Number(settings.fuelSurchargePercent) : 0;
    const weightSurchargePercent = Number(settings?.weightSurchargePercent) > 0 ? Number(settings.weightSurchargePercent) : 0;
    const weightThresholdKg = Number(settings?.weightThresholdKg) > 0 ? Number(settings.weightThresholdKg) : null;
    const handlingFee = Number(settings?.handlingFee) > 0 ? Number(settings.handlingFee) : 0;

    const requestedMargin = body?.profitMarginPercent;
    const requestedMarginPercent =
      requestedMargin !== undefined && requestedMargin !== null && Number.isFinite(Number(requestedMargin))
        ? Math.max(0, Number(requestedMargin))
        : marginSetting;
    // The margin is capped at 95% because the formula divides by (1 − margin).
    // The cap is never silent: the requested value and the applied value are
    // both returned, with a warning the UI can show.
    const MAX_MARGIN_PERCENT = 95;
    const effectiveMarginPercent = Math.min(MAX_MARGIN_PERCENT, Math.max(0, requestedMarginPercent));
    const marginCap = requestedMarginPercent > MAX_MARGIN_PERCENT
      ? {
        requestedPercent: requestedMarginPercent,
        maxPercent: MAX_MARGIN_PERCENT,
        appliedPercent: effectiveMarginPercent,
      }
      : null;
    const marginRate = effectiveMarginPercent / 100;
    const applyMargin = (net: number) => (marginRate >= 1 ? net : net / (1 - marginRate));

    const palletFactor = this.palletFactor(settings, pallets);

    // -------------------------------------------------------- 1. transport
    const transportBase = MONEY(dist * baseRatePerKm);
    const transport = MONEY(transportBase * palletFactor.multiplier);
    const volumeEffect = MONEY(transport - transportBase);

    // --------------------------------------------------- 2. weight surcharge
    const weightSurcharge = weightThresholdKg !== null && weight > weightThresholdKg
      ? MONEY(transport * (weightSurchargePercent / 100))
      : 0;

    // ----------------------------------------------------- 3. fuel surcharge
    const fuelSurcharge = MONEY(transport * (fuelSurchargePercent / 100));

    // ----------------------------------------------------------- 4. handling
    const handlingApplies = this.handlingApplies(settings, mode);
    const handling = handlingApplies ? MONEY(handlingFee) : 0;

    // --------------------------------------------------- 5. special services
    const special = this.specialServices(settings, body);

    const netCommercial = MONEY(
      transport + weightSurcharge + fuelSurcharge + handling +
      special.reduce((sum, line) => sum + line.amount, 0),
    );

    // ------------------------------------------------------------- 6. margin
    const priceBeforeFloors = MONEY(applyMargin(netCommercial));
    const marginAmount = MONEY(priceBeforeFloors - netCommercial);

    // ------------------------------------------------ 7. floors (applied last)
    const fleetCost = fleetCostPerKm !== null && fleetCostPerKm > 0 && dist > 0
      ? MONEY(dist * fleetCostPerKm)
      : null;
    const costFloorPrice = fleetCost === null ? null : MONEY(applyMargin(fleetCost));
    const minTripFloorPrice = minTripPrice;
    const minPerKmFloorPrice = minPricePerKmFloor === null ? null : MONEY(dist * minPricePerKmFloor);

    const floors: PriceFloorLine[] = [
      { key: 'min_trip_price', amount: minTripFloorPrice ?? 0, applied: false },
      { key: 'min_price_per_km', amount: minPerKmFloorPrice ?? 0, applied: false },
      { key: 'cost_floor', amount: costFloorPrice ?? 0, applied: false },
    ].filter((f) => f.amount > 0) as PriceFloorLine[];

    let finalPrice = priceBeforeFloors;
    let bindingFloor: PriceFloorLine['key'] | null = null;
    for (const floor of floors) {
      if (floor.amount > finalPrice) {
        finalPrice = floor.amount;
        bindingFloor = floor.key;
      }
      floor.applied = bindingFloor === floor.key;
    }
    finalPrice = MONEY(finalPrice);

    const recommendedPrice = Math.round(finalPrice);
    // Website estimate range: never below the calculated price (approved
    // decision 4), so the published band can never undercut a floor.
    const minEstimate = ceil10(finalPrice);
    const maxEstimate = ceil10(finalPrice * 1.08);

    const breakdown: PriceLine[] = [
      {
        key: 'transport',
        amount: transport,
        formula: `${dist} km × ${baseRatePerKm} €/km × ${palletFactor.multiplier}`,
      },
    ];
    if (weightSurcharge) {
      breakdown.push({
        key: 'weight_surcharge',
        amount: weightSurcharge,
        formula: `${weight} kg > ${weightThresholdKg} kg → ${weightSurchargePercent}% of transport`,
      });
    }
    if (fuelSurcharge) {
      breakdown.push({
        key: 'fuel_surcharge',
        amount: fuelSurcharge,
        formula: `${fuelSurchargePercent}% of transport`,
      });
    }
    if (handling) {
      breakdown.push({
        key: 'handling',
        amount: handling,
        formula: `${mode} service → handling fee`,
      });
    }
    for (const line of special) breakdown.push(line);
    if (marginAmount) {
      breakdown.push({
        key: 'margin',
        amount: marginAmount,
        formula: `${netCommercial} / (1 − ${effectiveMarginPercent}%) = ${priceBeforeFloors}`,
      });
    }
    if (bindingFloor) {
      const applied = floors.find((f) => f.key === bindingFloor)!;
      breakdown.push({
        key: `floor_${bindingFloor}`,
        amount: MONEY(finalPrice - priceBeforeFloors),
        formula: `price raised to ${applied.amount} by ${bindingFloor}`,
      });
    }

    return {
      success: true,
      recommendedPrice,
      minEstimate,
      maxEstimate,
      marginPercent: effectiveMarginPercent,
      marginRequestedPercent: requestedMarginPercent,
      marginCap,
      currency: 'EUR',
      // `pricingBasis` keeps its historical values for existing consumers.
      pricingBasis: bindingFloor === 'cost_floor' ? 'cost_floor' : 'tariff',
      floorApplied: bindingFloor,
      transportMode: mode,
      transportModeSource: resolvedMode.source,
      handlingApplied: handling > 0,
      netCommercial,
      priceBeforeFloors,
      tariffPrice: Math.round(priceBeforeFloors),
      costFloorPrice: costFloorPrice === null ? null : Math.round(costFloorPrice),
      breakEvenPrice: Math.round(fleetCost === null ? netCommercial : Math.max(netCommercial, fleetCost)),
      // Only computable when a fleet cost is known; null is honest, 0 is not.
      estimatedProfit: fleetCost === null ? null : Math.round(finalPrice - fleetCost),
      costBasis: fleetCost === null ? 'none' : 'fleet_average',
      // This endpoint prices from the commercial tariff; it is not a complete
      // trip cost calculation. Callers must not present it as one.
      costComplete: false,
      rules: rulesMeta
        ? {
          version: rulesMeta.version ?? null,
          source: rulesMeta.source ?? null,
          disabled: rulesMeta.disabled ?? [],
          unconfigured: rulesMeta.unconfigured ?? [],
        }
        : null,
      warnings: [
        ...(resolvedMode.inferred ? ['transport_mode_inferred'] : []),
        ...(marginCap ? ['margin_capped'] : []),
        ...(fleetCost === null ? ['no_fleet_cost_rate'] : []),
      ],
      // Additive lines: transport + surcharges + services + margin + floor
      // adjustment = final price. Subtotal and volume effect are reported
      // separately so the breakdown is never double counted.
      breakdown,
      volumeModifier: {
        band: palletFactor.band,
        multiplier: palletFactor.multiplier,
        effect: volumeEffect,
      },
      floors,
      calculationDetails: { distanceKm: dist, weightKg: weight, pallets },
      surchargesApplied: Object.fromEntries(
        special.map((line) => [line.key, line.amount]),
      ) as Record<string, number>,
    };
  }

  /** Canonical transport mode, tolerant of the legacy spellings in orders. */
  private normalizeMode(value: unknown): TransportMode | null {
    const key = String(value ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');
    if (['ftl', 'fcl', 'full', 'full truck', 'full truckload', 'dedicated', 'complettladung', 'camion complet'].includes(key)) return 'ftl';
    if (['ltl', 'groupage', 'grupaj', 'sammelgut', 'partial', 'less than truckload'].includes(key)) return 'groupage';
    if (['express', 'expres', 'urgent'].includes(key)) return 'express';
    return null;
  }

  /**
   * Mode precedence: explicit request → stored order transport type →
   * configured default → pallet heuristic (flagged). Never silently guess.
   */
  private resolveTransportMode(
    body: any,
    pallets: number,
    settings: any,
  ): { mode: TransportMode; source: 'request' | 'transportType' | 'settings' | 'pallets'; inferred: boolean } {
    const fromRequest = this.normalizeMode(body?.transportMode) || this.normalizeMode(body?.mode);
    if (fromRequest) return { mode: fromRequest, source: 'request', inferred: false };
    const fromOrder = this.normalizeMode(body?.transportType);
    if (fromOrder) return { mode: fromOrder, source: 'transportType', inferred: false };
    const configured = this.normalizeMode(settings?.defaultTransportMode);
    if (configured) return { mode: configured, source: 'settings', inferred: false };
    return { mode: pallets <= 5 ? 'groupage' : 'ftl', source: 'pallets', inferred: true };
  }

  private palletFactor(settings: any, pallets: number): { band: string; multiplier: number } {
    const read = (value: any): number | null => {
      const n = Number(value);
      if (!Number.isFinite(n) || n <= 0) return null;
      // Settings may store percentages (60) or multipliers (0.6).
      return n > 2 ? n / 100 : n;
    };
    const small = read(settings?.palletFactorSmall);
    const medium = read(settings?.palletFactorMedium);
    const full = read(settings?.palletFactorFull);
    // An unconfigured band applies no volume modifier (×1); the rule state is
    // reported through `rules.unconfigured`, never as a zero price.
    if (pallets <= 5) return { band: '0-5', multiplier: small ?? 1 };
    if (pallets <= 15) return { band: '6-15', multiplier: medium ?? 1 };
    return { band: '16-33', multiplier: full ?? 1 };
  }

  private handlingApplies(settings: any, mode: TransportMode): boolean {
    const raw = settings?.handlingAppliesTo;
    if (!has(raw)) return false; // unconfigured: no handling, reported by rules state
    const appliesTo: string[] = Array.isArray(raw)
      ? raw.map((v: any) => String(v))
      : String(raw).split(',').map((v) => v.trim()).filter(Boolean);
    if (appliesTo.includes('all')) return true;
    return appliesTo.includes(mode);
  }

  /** A surcharge is applied only when the service is selected AND its rule is on. */
  private specialServices(settings: any, body: any): PriceLine[] {
    const lines: PriceLine[] = [];
    const add = (key: string, selected: boolean, feeKey: string, enabledKey: string) => {
      if (!selected) return;
      if (settings?.[enabledKey] === false) return;
      const fee = Number(settings?.[feeKey]);
      if (!Number.isFinite(fee) || fee <= 0) return;
      lines.push({ key, amount: MONEY(fee), formula: `flat fee ${MONEY(fee)} €` });
    };

    add('adr', Boolean(body?.adr || body?.adrSurcharge), 'adrSurchargeFee', 'adrSurchargeEnabled');
    add('frigo', Boolean(body?.frigo || body?.frigoSurcharge), 'frigoSurchargeFee', 'frigoSurchargeEnabled');
    add('urgent', Boolean(body?.urgent || body?.urgentSurcharge), 'urgentSurchargeFee', 'urgentSurchargeEnabled');
    add('tail_lift', Boolean(body?.tailLift || body?.tailLiftSurcharge), 'tailLiftSurchargeFee', 'tailLiftSurchargeEnabled');
    add('night', Boolean(body?.nightSurcharge), 'nightSurchargeFee', 'nightSurchargeEnabled');
    add('weekend', Boolean(body?.weekendSurcharge), 'weekendSurchargeFee', 'weekendSurchargeEnabled');
    add('holiday', Boolean(body?.holidaySurcharge), 'holidaySurchargeFee', 'holidaySurchargeEnabled');
    return lines;
  }
}
