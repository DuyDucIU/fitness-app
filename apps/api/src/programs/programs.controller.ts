import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CreateRoutineFromProgramRequestSchema,
  type ProgramDetail,
  ProgramDetailSchema,
  type ProgramsResponse,
  ProgramsResponseSchema,
  type Routine,
  RoutineSchema,
} from '@fitness/contract';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { type AuthContext, CurrentAuth } from '../auth/auth.types';
import { ProgramsService } from './programs.service';

class ProgramsResponseDto extends createZodDto(ProgramsResponseSchema) {}
class ProgramDetailDto extends createZodDto(ProgramDetailSchema) {}
class RoutineDto extends createZodDto(RoutineSchema) {}
class CreateRoutineFromProgramRequestDto extends createZodDto(
  CreateRoutineFromProgramRequestSchema,
) {}

/**
 * Program (chương trình mẫu, UC24): danh sách, chi tiết và chép thành routine. Cần mạng
 * (ADR 0002). Id là id trong YAML, không phải UUID.
 */
@ApiTags('programs')
@ApiBearerAuth()
@Controller('programs')
export class ProgramsController {
  constructor(private readonly programs: ProgramsService) {}

  @Get()
  @ZodResponse({ type: ProgramsResponseDto })
  list(): ProgramsResponse {
    return this.programs.list();
  }

  @Get(':id')
  @ZodResponse({ type: ProgramDetailDto })
  detail(@Param('id') id: string): Promise<ProgramDetail> {
    return this.programs.detail(id);
  }

  /** Chép program thành routine mới của user và đặt làm routine đang dùng. */
  @Post(':id/routines')
  @ZodResponse({ status: 201, type: RoutineDto })
  createRoutine(
    @CurrentAuth() auth: AuthContext,
    @Param('id') id: string,
    @Body() body: CreateRoutineFromProgramRequestDto,
  ): Promise<Routine> {
    return this.programs.createRoutine(auth, id, body.locale);
  }
}
