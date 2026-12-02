import { Module } from '@nestjs/common';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { OpsController } from './ops.controller';
import { OpsService } from './ops.service';
import { PayablesController } from './payables.controller';
import { PayablesService } from './payables.service';

@Module({
  controllers: [FinanceController, PayablesController, OpsController],
  providers: [FinanceService, PayablesService, OpsService],
  exports: [FinanceService, PayablesService, OpsService],
})
export class FinanceModule {}
