import { Injectable } from '@nestjs/common';

/**
 * Pricing Engine — the single place that turns a trip into a commercial price.
 *
 * This is a behaviour-preserving extraction of the former
 * `AppController.computeQuote` (Step 1 of the pricing unification). The formula
 * is intentionally unchanged: the golden test in `pricing.service.spec.ts`
 * compares every reference trip against the numbers the previous engine
 * produced. Later steps change semantics deliberately, one at a time, with the
 * baseline regenerated and the reason recorded.
 *
 * Layers:
 *   • Cost Engine  (`FinanceService.costEstimate`)  → what the trip costs us.
 *   • Pricing Engine (this service)                 → what we charge.
 *   • Quote Generator (`QuotesService`)             → the offer document.
 */
@Injectable()
export class PricingService {
  computeQuote(
    settings: any,
    distanceKm: number,
    body: any,
    fleetCostPerKm: number | null = null,
  ) {
    const dist = Number(distanceKm) || 0;
    const weight = Number(body?.weightKg) || 5000;
    const pallets = Number(body?.pallets) || 10;

    const minPricePerKm = Number(settings.minPricePerKm) || 1.30;
    const minTripPrice = Number(settings.minTripPrice) || 250;
    const fuelSurchargePercent = Number(settings.fuelSurchargePercent) || 8;
    // The TMS may price a specific lane with its own margin; the public website
    // always uses the configured tariff margin.
    const requestedMargin = body?.profitMarginPercent;
    const profitMarginPercent =
      requestedMargin !== undefined && requestedMargin !== null && Number.isFinite(Number(requestedMargin))
        ? Math.max(0, Number(requestedMargin))
        : Number(settings.profitMarginPercent) || 15;
    const handlingFee = Number(settings.handlingFee) || 50;
    const weightSurchargePercent = Number(settings.weightSurchargePercent) || 8;
    const weightThresholdKg = Number(settings.weightThresholdKg) || 20000;
    let palletFactorSmall = Number(settings.palletFactorSmall) || 60;
    let palletFactorMedium = Number(settings.palletFactorMedium) || 85;
    let palletFactorFull = Number(settings.palletFactorFull) || 100;

    const adrSurchargeFee = Number(settings.adrSurchargeFee) || 100;
    const frigoSurchargeFee = Number(settings.frigoSurchargeFee) || 120;
    const urgentSurchargeFee = Number(settings.urgentSurchargeFee) || 150;
    const tailLiftSurchargeFee = Number(settings.tailLiftSurchargeFee) || 60;
    const nightSurchargeFee = Number(settings.nightSurchargeFee) || 80;
    const weekendSurchargeFee = Number(settings.weekendSurchargeFee) || 150;
    const holidaySurchargeFee = Number(settings.holidaySurchargeFee) || 200;

    // If user entered as percentage (e.g. 60, 85, 100), convert to multiplier (0.6, 0.85, 1.0). If they entered 0.6, keep it.
    if (palletFactorSmall > 2) palletFactorSmall /= 100;
    if (palletFactorMedium > 2) palletFactorMedium /= 100;
    if (palletFactorFull > 2) palletFactorFull /= 100;

    // Base price calculation
    let basePrice = dist * minPricePerKm;
    if (basePrice < minTripPrice) {
      basePrice = minTripPrice;
    }

    // Pallet volume modifier (LTL vs FTL)
    if (pallets <= 5) {
      basePrice *= palletFactorSmall;
    } else if (pallets <= 15) {
      basePrice *= palletFactorMedium;
    } else {
      basePrice *= palletFactorFull;
    }

    // Handling fee
    basePrice += handlingFee;

    let adrCost = 0;
    let frigoCost = 0;
    let urgentCost = 0;
    let tailLiftCost = 0;
    let nightCost = 0;
    let weekendCost = 0;
    let holidayCost = 0;

    if (body.adr || body.adrSurcharge) { adrCost = adrSurchargeFee; basePrice += adrCost; }
    if (body.frigo || body.frigoSurcharge) { frigoCost = frigoSurchargeFee; basePrice += frigoCost; }
    if (body.urgent || body.urgentSurcharge) { urgentCost = urgentSurchargeFee; basePrice += urgentCost; }
    if (body.tailLift || body.tailLiftSurcharge) { tailLiftCost = tailLiftSurchargeFee; basePrice += tailLiftCost; }
    if (body.nightSurcharge) { nightCost = nightSurchargeFee; basePrice += nightCost; }
    if (body.weekendSurcharge) { weekendCost = weekendSurchargeFee; basePrice += weekendCost; }
    if (body.holidaySurcharge) { holidayCost = holidaySurchargeFee; basePrice += holidayCost; }

    // Weight surcharge
    if (weight > weightThresholdKg) {
      basePrice *= (1 + weightSurchargePercent / 100);
    }

    // Fuel surcharge
    basePrice *= (1 + fuelSurchargePercent / 100);

    // Profit margin is a margin on the selling price, not a markup on cost:
    // price = base / (1 - margin). At 20% a 1.000 € base yields 1.250 €, not 1.200 €.
    const marginRate = Math.min(95, Math.max(0, profitMarginPercent)) / 100;
    const tariffPrice = marginRate >= 1 ? basePrice : basePrice / (1 - marginRate);

    // The fleet's own cost for this distance is a floor: the public calculator
    // must never quote below what operating the truck costs.
    const fleetCost = fleetCostPerKm !== null && fleetCostPerKm > 0 && dist > 0
      ? Math.round(dist * fleetCostPerKm * 100) / 100
      : null;
    const costFloorPrice = fleetCost === null ? null : (marginRate >= 1 ? fleetCost : fleetCost / (1 - marginRate));
    const finalPrice = costFloorPrice === null ? tariffPrice : Math.max(tariffPrice, costFloorPrice);
    const baseForBreakEven = fleetCost === null ? basePrice : Math.max(basePrice, fleetCost);

    // Estimate range for website (rounded to nearest 10). The minimum never
    // goes below the break-even reference.
    const minEstimate = Math.max(Math.round(baseForBreakEven / 10) * 10, Math.round((finalPrice * 0.92) / 10) * 10);
    const maxEstimate = Math.round((finalPrice * 1.08) / 10) * 10;

    return {
      success: true,
      recommendedPrice: Math.round(finalPrice),
      minEstimate,
      maxEstimate,
      marginPercent: profitMarginPercent,
      pricingBasis: costFloorPrice !== null && costFloorPrice > tariffPrice ? 'cost_floor' : 'tariff',
      tariffPrice: Math.round(tariffPrice),
      costFloorPrice: costFloorPrice === null ? null : Math.round(costFloorPrice),
      breakEvenPrice: Math.round(baseForBreakEven),
      estimatedProfit: Math.round(finalPrice - baseForBreakEven),
      currency: 'EUR',
      calculationDetails: {
        distanceKm: dist,
        weightKg: weight,
        pallets: pallets,
      },
      surchargesApplied: {
        adr: adrCost,
        frigo: frigoCost,
        urgent: urgentCost,
        tailLift: tailLiftCost,
        night: nightCost,
        weekend: weekendCost,
        holiday: holidayCost,
      },
    };
  }
}
