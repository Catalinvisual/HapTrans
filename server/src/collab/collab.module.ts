import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { User } from '../users/user.entity';
import { CollabController } from './collab.controller';
import { CollabGateway } from './collab.gateway';
import { RecordActivity } from './record-activity.entity';
import { RecordActivityInterceptor } from './record-activity.interceptor';
import { RecordActivityService } from './record-activity.service';

@Module({
  imports: [TypeOrmModule.forFeature([User, RecordActivity]), AuthModule],
  controllers: [CollabController],
  providers: [
    CollabGateway,
    RecordActivityService,
    // Registered globally: co-editing covers every TMS write, not only orders.
    { provide: APP_INTERCEPTOR, useClass: RecordActivityInterceptor },
  ],
  exports: [CollabGateway, RecordActivityService],
})
export class CollabModule {}
