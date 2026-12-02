import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';
import { UserRole } from '../users/user.entity';
import { OpsService } from './ops.service';

/**
 * Financial governance: period closing, audit trail, adjustments, dated driver
 * cost rules, VAT/FX rates, toll validity and company settings.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('finance')
export class OpsController {
  constructor(private readonly service: OpsService) {}

  private scope(req: any) {
    return req?.user?.companyId ?? null;
  }

  // ---------------------------------------------------------------- periods
  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('periods')
  periods(@Req() req: any) {
    return this.service.listPeriods(this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.ACCOUNTANT)
  @Post('periods/close')
  close(@Body() dto: any, @Req() req: any) {
    return this.service.closePeriod(dto, req.user, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.ACCOUNTANT)
  @Post('periods/:id/reopen')
  reopen(@Param('id') id: string, @Body() dto: any, @Req() req: any) {
    return this.service.reopenPeriod(id, dto, req.user, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('audit')
  audit(@Query() q: any, @Req() req: any) {
    return this.service.listAudit(q, this.scope(req));
  }

  // ------------------------------------------------------------ adjustments
  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('adjustments')
  adjustments(@Query() q: any, @Req() req: any) {
    return this.service.listAdjustments(q, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.ACCOUNTANT)
  @Post('adjustments')
  createAdjustment(@Body() dto: any, @Req() req: any) {
    return this.service.createAdjustment(dto, req.user, this.scope(req));
  }

  // ------------------------------------------------------- driver cost rules
  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('driver-cost-rules')
  driverRules(@Query('driverId') driverId: string, @Req() req: any) {
    return this.service.listDriverRules(this.scope(req), driverId || null);
  }

  @Roles(UserRole.ADMIN, UserRole.ACCOUNTANT)
  @Post('driver-cost-rules')
  createDriverRule(@Body() dto: any, @Req() req: any) {
    return this.service.createDriverRule(dto, req.user, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.ACCOUNTANT)
  @Delete('driver-cost-rules/:id')
  deleteDriverRule(@Param('id') id: string, @Req() req: any) {
    return this.service.deleteDriverRule(id, req.user, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('driver-cost')
  driverCost(@Query() q: any, @Req() req: any) {
    return this.service.driverCost(
      q.driverId,
      q.date,
      {
        workDays: q.workDays !== undefined ? Number(q.workDays) : null,
        hours: q.hours !== undefined ? Number(q.hours) : null,
        perDiemDays: q.perDiemDays !== undefined ? Number(q.perDiemDays) : null,
        overtimeHours: q.overtimeHours !== undefined ? Number(q.overtimeHours) : null,
        km: q.km !== undefined ? Number(q.km) : null,
        trips: q.trips !== undefined ? Number(q.trips) : null,
      },
      this.scope(req),
    );
  }

  // -------------------------------------------------------------------- FX
  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('fx-rates')
  fxRates(@Query() q: any) {
    return this.service.listFxRates(q);
  }

  @Roles(UserRole.ADMIN, UserRole.ACCOUNTANT)
  @Post('fx-rates')
  createFxRate(@Body() dto: any, @Req() req: any) {
    return this.service.createFxRate(dto, req.user);
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('fx-convert')
  convert(@Query() q: any) {
    return this.service.convert(q);
  }

  // ------------------------------------------------------------------- VAT
  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('vat-rules')
  vatRules(@Query() q: any) {
    return this.service.listVatRules(q);
  }

  @Roles(UserRole.ADMIN, UserRole.ACCOUNTANT)
  @Post('vat-rules')
  createVatRule(@Body() dto: any, @Req() req: any) {
    return this.service.createVatRule(dto, req.user);
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('vat')
  vat(@Query() q: any) {
    return this.service.vatFor(q);
  }

  // ------------------------------------------------------------------ toll
  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT, UserRole.DISPATCHER)
  @Get('toll')
  toll(@Query() q: any) {
    return this.service.tollFor(q);
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('toll-rules')
  tollRules(@Query() q: any) {
    return this.service.listTollRules(q);
  }

  @Roles(UserRole.ADMIN, UserRole.ACCOUNTANT)
  @Post('toll-rules')
  upsertTollRule(@Body() dto: any, @Req() req: any) {
    return this.service.upsertTollRule(dto, req.user);
  }

  // -------------------------------------------------------------- settings
  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('settings')
  settings(@Req() req: any) {
    return this.service.getSettings(this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.ACCOUNTANT)
  @Put('settings')
  updateSettings(@Body() dto: any, @Req() req: any) {
    return this.service.updateSettings(dto, req.user, this.scope(req));
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @Get('cash-position')
  cash(@Req() req: any) {
    return this.service.cashPosition(this.scope(req));
  }
}
