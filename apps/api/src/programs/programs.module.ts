import { Module } from '@nestjs/common';
import { loadPrograms } from '@fitness/programs';
import { RoutinesModule } from '../routines/routines.module';
import { ProgramsController } from './programs.controller';
import { ProgramsService } from './programs.service';
import { PROGRAMS } from './programs.tokens';

@Module({
  imports: [RoutinesModule],
  controllers: [ProgramsController],
  providers: [
    // Đọc YAML lúc khởi động: file sai schema làm app không lên, không để tới lúc user chọn.
    { provide: PROGRAMS, useFactory: () => loadPrograms() },
    ProgramsService,
  ],
})
export class ProgramsModule {}
