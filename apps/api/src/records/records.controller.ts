import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type RecordsResponse,
  RecordsQuerySchema,
  RecordsResponseSchema,
} from '@fitness/contract';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { type AuthContext, CurrentAuth } from '../auth/auth.types';
import { RecordsService } from './records.service';

class RecordsQueryDto extends createZodDto(RecordsQuerySchema) {}
class RecordsResponseDto extends createZodDto(RecordsResponseSchema) {}

/** PR chuẩn theo bài và loại (UC20 bước 3), cần mạng: app không có bản cache. */
@ApiTags('records')
@ApiBearerAuth()
@Controller()
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  /** Mọi PR của user, mới nhất trước; lọc theo `exerciseId` và `type` nếu có. */
  @Get('records')
  @ZodResponse({ type: RecordsResponseDto })
  list(
    @CurrentAuth() auth: AuthContext,
    @Query() query: RecordsQueryDto,
  ): Promise<RecordsResponse> {
    return this.records.list(auth, query);
  }
}
