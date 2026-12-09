import { Module } from '@nestjs/common';
import { RecordsModule } from '../records/records.module';
import { UsersModule } from '../users/users.module';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

@Module({
  imports: [UsersModule, RecordsModule],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
