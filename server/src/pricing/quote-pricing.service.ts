import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { PricingService } from './pricing.service';
import { PricingRulesService } from './pricing-rules.service';
import { averageFleetCostPerKm } from './fleet-cost';
import { customerServiceLines } from './public-quote';

export interface QuotePricingResult {
  success: boolean;
  error?: string;
  /** Net commercial price to quote. */
  net?: number;
  minEstimate?: number;
  maxEstimate?: number;
  currency?: string;
  rulesVersion?: string | null;
  rulesSource?: string | null;
  settings?: Record<string, any>;
  breakdown?: Array<{ key: string; amount: number }>;
  services?: Array<{ key: string; amount: number }>;
  /** `active` rules that were disabled or unconfigured, for the dispatcher. */
  unconfigured?: string[];
  disabled?: string[];
}

/**
 * Prices a quote with the same Pricing Engine and the same dated rules as every
 * other flow. Nothing here is a second pricing implementation: it resolves the
 * rules, asks `PricingService` for the price and returns the payload a frozen
 * offer version needs.
 */
@Injectable()
export class QuotePricingService {
  constructor(
    private readonly pricing: PricingService,
    private readonly rules: PricingRulesService,
    private readonly em: EntityManager,
  ) {}

  async priceQuote(distanceKm: number, body: any = {}, companyId: string | null = null): Promise<QuotePricingResult> {
    const dist = Number(distanceKm);
    if (!(dist > 0)) return { success: false, error: 'distance_required' };

    // The quote belongs to a company: price it with that company's rules (its
    // own dated rows win over the shared defaults).
    const resolved = await this.rules.resolve(undefined, companyId);
    if (resolved.missingRequired.length) {
      return {
        success: false,
        error: 'pricing_rules_incomplete',
        unconfigured: resolved.missingRequired,
      };
    }

    const fleetCostPerKm = await averageFleetCostPerKm(this.em as any);
    const engine = this.pricing.computeQuote(resolved.settings, dist, body, fleetCostPerKm, {
      version: resolved.version,
      source: resolved.source,
      disabled: resolved.disabled,
      unconfigured: resolved.unconfigured,
    });
    if (!engine?.success) {
      return { success: false, error: engine?.error || 'pricing_failed' };
    }

    const net = Number(engine.recommendedPrice);
    return {
      success: true,
      net,
      minEstimate: Number(engine.minEstimate),
      maxEstimate: Number(engine.maxEstimate),
      currency: engine.currency || 'EUR',
      rulesVersion: resolved.version ?? null,
      rulesSource: resolved.source ?? null,
      settings: resolved.settings,
      breakdown: engine.breakdown,
      // Additive lines that add up to the net price: the printed offer and the
      // frozen snapshot use the same figures as the public calculator.
      services: customerServiceLines(engine.breakdown, net),
      unconfigured: resolved.unconfigured,
      disabled: resolved.disabled,
    };
  }
}
