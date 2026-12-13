import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CollabGateway } from './collab.gateway';
import { RecordActivityService } from './record-activity.service';

/**
 * Opens a record for editing: the version to send back on save, who wrote it
 * last, and who has it open right now.
 */
@Controller('collab')
@UseGuards(JwtAuthGuard)
export class CollabController {
  constructor(
    private readonly activity: RecordActivityService,
    private readonly collab: CollabGateway,
  ) {}

  @Get('records/:entityType/:entityId')
  async record(
    @Param('entityType') entityType: string,
    @Param('entityId') entityId: string,
  ) {
    const snapshot = await this.activity.snapshot(entityType, entityId);
    return { ...snapshot, editors: this.collab.presenceFor(entityType, entityId) };
  }
}
