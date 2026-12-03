import { Module } from '@nestjs/common';
import { PricingService } from './pricing.service';
import { PricingRulesService } from './pricing-rules.service';
import { PricingController } from './pricing.controller';
import { QuotePricingService } from './quote-pricing.service';

/**
 * Pricing Engine module.
 *
 * `PricingService` is pure (no database): it prices a trip from the rules it is
 * given. `PricingRulesService` is the only component that reads the dated rules
 * from the database and the only one that migrates the legacy tariff JSON.
 */
@Module({
  controllers: [PricingController],
  providers: [PricingService, PricingRulesService, QuotePricingService],
  exports: [PricingService, PricingRulesService, QuotePricingService],
})
export class PricingModule {}
