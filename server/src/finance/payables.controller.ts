import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';
import { UserRole } from '../users/user.entity';
import { PayablesService } from './payables.service';
import type { PayablesFilters } from './payables.service';

/**
 * Supplier invoices / Accounts Payable.
 * Every figure is computed server-side from the invoice and payment rows.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('finance/payables')
export class PayablesController {
  constructor(private readonly service: PayablesService) {}

  private scope(req: any) {
    return req?.user?.companyId ?? null;
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get()
  list(@Query() filters: PayablesFilters, @Req() req: any) {
    return this.service.list(filters, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Post()
  create(@Body() dto: any, @Req() req: any) {
    return this.service.create(dto, req.user, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get(':id/payments')
  payments(@Param('id') id: string, @Req() req: any) {
    return this.service.payments(id, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Post(':id/payments')
  addPayment(@Param('id') id: string, @Body() dto: any, @Req() req: any) {
    return this.service.addPayment(id, dto, req.user, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Post(':id/cancel')
  cancel(@Param('id') id: string, @Req() req: any) {
    return this.service.cancel(id, this.scope(req));
  }
}
