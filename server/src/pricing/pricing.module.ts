import { Module } from '@nestjs/common';
import { PricingService } from './pricing.service';

/**
 * Pricing Engine module. No database access: the caller supplies the resolved
 * tariff settings and the fleet cost per kilometre, which keeps the formula
 * pure and testable.
 */
@Module({
  providers: [PricingService],
  exports: [PricingService],
})
export class PricingModule {}
