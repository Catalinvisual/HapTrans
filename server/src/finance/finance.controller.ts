import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';
import { UserRole } from '../users/user.entity';
import { FinanceService } from './finance.service';
import type { FinanceFilters } from './finance.service';

/**
 * Financial control centre.
 *
 * Read-only. Every figure is produced by the central cost model
 * (`cost-model.ts` v2.1) and the canonical per-trip calculator
 * (`analytics/financial-calculator.ts`), never by the browser.
 *
 * Access: admin, manager and accountant (same audience as the Financials page).
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('finance')
export class FinanceController {
  constructor(private readonly service: FinanceService) {}

  private scope(req: any) {
    return req?.user?.companyId ?? null;
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('fleet-costs')
  fleetCosts(@Query() filters: FinanceFilters, @Req() req: any) {
    return this.service.getFleetCosts(filters, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('order-profitability')
  orderProfitability(@Query() filters: FinanceFilters & { method?: string }, @Req() req: any) {
    return this.service.getOrderProfitability(filters, this.scope(req), filters.method);
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('estimated-vs-actual')
  estimatedVsActual(@Query() filters: FinanceFilters, @Req() req: any) {
    return this.service.getEstimatedVsActual(filters, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('reconciliation')
  reconciliation(@Query() filters: FinanceFilters, @Req() req: any) {
    return this.service.getReconciliation(filters, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('forecast')
  forecast(@Query() filters: FinanceFilters, @Req() req: any) {
    return this.service.getForecast(filters, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Post('break-even')
  breakEven(@Body() body: any, @Req() req: any) {
    return this.service.breakEven(body, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Post('expansion')
  expansion(@Body() body: any, @Req() req: any) {
    return this.service.expansion(body, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT, UserRole.DISPATCHER, UserRole.SALES)
  @Post('cost-estimate')
  costEstimate(@Body() body: any, @Req() req: any) {
    return this.service.costEstimate(body, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('reports')
  reports() {
    return { reports: this.service.reports() };
  }
}
