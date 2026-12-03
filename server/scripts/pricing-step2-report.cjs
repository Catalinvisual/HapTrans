/*
 * Step 2 comparison report: pre-refactor prices (frozen fixture) vs the new
 * engine. The legacy formula is modelled here ONLY to itemise the difference;
 * the model is validated against the frozen fixture before anything is
 * printed, so a drift between the model and the real old code fails loudly.
 *
 * Usage: npm run build && node scripts/pricing-step2-report.cjs
 */
const fs = require('fs');
const path = require('path');

const { PricingService } = require('../dist/pricing/pricing.service');

const fixturePath = path.join(__dirname, '..', 'src', 'pricing', '__fixtures__', 'pricing-baseline.ts');
const raw = fs.readFileSync(fixturePath, 'utf8');
const BASELINE = JSON.parse(raw.slice(raw.indexOf('['), raw.lastIndexOf(']') + 1));

const service = new PricingService();
const money = (v) => Math.round(v * 100) / 100;

/** Old formula, itemised. Must reproduce the frozen fixture exactly. */
function legacyParts(settings, distanceKm, body, fleetCostPerKm) {
  const dist = Number(distanceKm) || 0;
  const weight = Number(body?.weightKg) || 5000;
  const pallets = Number(body?.pallets) || 10;
  const rate = Number(settings.minPricePerKm) || 1.3;
  const minTrip = Number(settings.minTripPrice) || 250;
  const fuelPct = Number(settings.fuelSurchargePercent) || 8;
  const weightPct = Number(settings.weightSurchargePercent) || 8;
  const threshold = Number(settings.weightThresholdKg) || 20000;
  const handlingFee = Number(settings.handlingFee) || 50;
  const margin = Number(body?.profitMarginPercent) >= 0 && body?.profitMarginPercent !== undefined && body?.profitMarginPercent !== null
    ? Math.max(0, Number(body.profitMarginPercent))
    : (Number(settings.profitMarginPercent) || 15);
  let factor = Number(settings.palletFactorSmall) || 60;
  if (factor > 2) factor /= 100;
  const factorM = (() => { let f = Number(settings.palletFactorMedium) || 85; return f > 2 ? f / 100 : f; })();
  const factorF = (() => { let f = Number(settings.palletFactorFull) || 100; return f > 2 ? f / 100 : f; })();
  const band = pallets <= 5 ? factor : pallets <= 15 ? factorM : factorF;

  let base = dist * rate;
  if (base < minTrip) base = minTrip;
  base *= band;
  const handling = handlingFee;
  base += handling;
  const specials = [];
  const special = (key, on, fee) => { if (on && Number(fee) > 0) { base += Number(fee); specials.push({ key, amount: Number(fee) }); } };
  special('adr', body.adr || body.adrSurcharge, settings.adrSurchargeFee || 100);
  special('frigo', body.frigo || body.frigoSurcharge, settings.frigoSurchargeFee || 120);
  special('urgent', body.urgent || body.urgentSurcharge, settings.urgentSurchargeFee || 150);
  special('tail_lift', body.tailLift || body.tailLiftSurcharge, settings.tailLiftSurchargeFee || 60);
  special('night', body.nightSurcharge, settings.nightSurchargeFee || 80);
  special('weekend', body.weekendSurcharge, settings.weekendSurchargeFee || 150);
  special('holiday', body.holidaySurcharge, settings.holidaySurchargeFee || 200);
  const specialTotal = specials.reduce((s, x) => s + x.amount, 0);
  const transport = money(base - handling - specialTotal);
  const weightAmount = weight > threshold ? (base * weightPct) / 100 : 0;
  const afterWeight = base + weightAmount;
  const fuelAmount = (afterWeight * fuelPct) / 100;
  const net = afterWeight + fuelAmount;
  const gross = net / (1 - Math.min(95, margin) / 100);
  const fleet = fleetCostPerKm ? money(dist * fleetCostPerKm) : null;
  const costFloor = fleet === null ? null : fleet / (1 - Math.min(95, margin) / 100);
  const final = Math.max(gross, costFloor ?? 0);
  return {
    net, gross, final, costFloor, fleet, margin,
    lines: { transport, weight: weightAmount, fuel: fuelAmount, handling, special: specialTotal },
  };
}

const scenarios = BASELINE.map((c) => c);
let mismatches = 0;
for (const c of scenarios) {
  const legacy = legacyParts(c.settings, c.distanceKm, c.body, c.fleetCostPerKm);
  if (Math.round(legacy.final) !== c.result.recommendedPrice) {
    mismatches++;
    console.error(`LEGACY MODEL MISMATCH ${c.id}: modelled ${Math.round(legacy.final)} vs frozen ${c.result.recommendedPrice}`);
  }
}
if (mismatches) {
  console.error(`\n${mismatches} mismatch(es) — refusing to report.`);
  process.exit(1);
}

const rows = [];
for (const c of scenarios) {
  const before = legacyParts(c.settings, c.distanceKm, c.body, c.fleetCostPerKm);
  // The fixtures predate the handling rule; its documented default (groupage)
  // is supplied explicitly, exactly like the pricing lock test does.
  const after = service.computeQuote(
    { ...c.settings, handlingAppliesTo: 'groupage' },
    c.distanceKm,
    c.body,
    c.fleetCostPerKm,
  );

  // Component contributions to the GROSS price, so they add up to the delta.
  const mOld = 1 - Math.min(95, before.margin) / 100;
  const grossPartsBefore = {
    transport: money(before.lines.transport / mOld),
    weight: money(before.lines.weight / mOld),
    fuel: money(before.lines.fuel / mOld),
    handling: money(before.lines.handling / mOld),
    special: money(before.lines.special / mOld),
    margin: money(before.gross - before.net),
    floor: money(before.final - before.gross),
  };
  const net = after.netCommercial;
  const mA = 1 - after.marginPercent / 100;
  const grossPartsAfter = {
    transport: money(after.breakdown.find((b) => b.key === 'transport').amount / mA),
    weight: money((after.breakdown.find((b) => b.key === 'weight_surcharge')?.amount || 0) / mA),
    fuel: money((after.breakdown.find((b) => b.key === 'fuel_surcharge')?.amount || 0) / mA),
    handling: money((after.breakdown.find((b) => b.key === 'handling')?.amount || 0) / mA),
    special: money(after.breakdown.filter((b) => !['transport', 'weight_surcharge', 'fuel_surcharge', 'handling', 'margin'].includes(b.key) && !b.key.startsWith('floor_')).reduce((s, b) => s + b.amount, 0) / mA),
    margin: money(after.priceBeforeFloors - net),
    floor: money(after.recommendedPrice - after.priceBeforeFloors),
  };
  const drivers = Object.keys(grossPartsAfter)
    .map((key) => ({ key, delta: money(grossPartsAfter[key] - grossPartsBefore[key]) }))
    .filter((d) => Math.abs(d.delta) >= 0.5);

  rows.push({
    id: c.id,
    note: c.note,
    distanceKm: c.distanceKm,
    before: c.result.recommendedPrice,
    after: after.recommendedPrice,
    delta: after.recommendedPrice - c.result.recommendedPrice,
    deltaPercent: c.result.recommendedPrice ? money(((after.recommendedPrice - c.result.recommendedPrice) / c.result.recommendedPrice) * 100) : null,
    mode: after.transportMode,
    handlingApplied: after.handlingApplied,
    floorApplied: after.floorApplied,
    drivers,
    beforeLines: before.lines,
    afterBreakdown: after.breakdown,
  });
}

const pad = (v, n) => String(v).padEnd(n);
console.log('\n| Cursă | Înainte € | După € | Δ € | Δ % | Mod | Componente |\n|---|---|---|---|---|---|---|');
for (const r of rows) {
  console.log(`| ${r.id} | ${r.before} | ${r.after} | ${r.delta > 0 ? '+' : ''}${r.delta} | ${r.deltaPercent > 0 ? '+' : ''}${r.deltaPercent}% | ${r.mode} | ${r.drivers.map((d) => `${d.key} ${d.delta > 0 ? '+' : ''}${d.delta}`).join(', ') || '—'} |`);
}

const out = `/* Step 2 prices (formula v2), generated by scripts/pricing-step2-report.cjs.
 * The pre-Step-2 numbers stay frozen in pricing-baseline.ts; this file only
 * locks the new behaviour, it is not a before/after source of truth.
 */
export const PRICING_STEP2 = ${JSON.stringify(rows, null, 2)} as const;
`;
fs.writeFileSync(path.join(__dirname, '..', 'src', 'pricing', '__fixtures__', 'pricing-step2.ts'), out);
console.log('\nWrote src/pricing/__fixtures__/pricing-step2.ts');
