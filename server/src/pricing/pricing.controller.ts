import { Body, Controller, Get, Put, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PricingRulesService } from './pricing-rules.service';
import { PRICING_RULE_DEFS } from './pricing-rule-defs';

/**
 * Authenticated access to the dated commercial rules and their history.
 * The public website never reaches these endpoints: it gets a price, not the
 * pricing policy.
 */
@Controller('pricing')
export class PricingController {
  constructor(private readonly rules: PricingRulesService) {}

  @UseGuards(JwtAuthGuard)
  @Get('rules')
  async list(@Query('date') date?: string, @Req() req?: any) {
    const companyId = req?.user?.companyId ?? null;
    const resolved = await this.rules.resolve(date || undefined, companyId);
    const history = await this.rules.list(companyId).catch(() => []);
    return {
      success: true,
      date: resolved.date,
      version: resolved.version,
      source: resolved.source,
      catalogue: PRICING_RULE_DEFS,
      rules: resolved.rules,
      states: resolved.states,
      missingRequired: resolved.missingRequired,
      unconfigured: resolved.unconfigured,
      disabled: resolved.disabled,
      settings: resolved.settings,
      quote: resolved.quote,
      history,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Put('rules')
  async save(@Body() body: any, @Req() req: any) {
    const inputs = Array.isArray(body?.rules) ? body.rules : [body];
    const result = await this.rules.save(inputs, req?.user);
    const resolved = await this.rules.resolve(undefined, req?.user?.companyId ?? null);
    return {
      ...result,
      version: resolved.version,
      states: resolved.states,
      missingRequired: resolved.missingRequired,
      unconfigured: resolved.unconfigured,
    };
  }
}
