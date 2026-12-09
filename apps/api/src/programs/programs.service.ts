import {
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type {
  Locale,
  ProgramDetail,
  ProgramsResponse,
  Routine,
} from '@fitness/contract';
import type { Program } from '@fitness/programs';
import type { AuthContext } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import { PROGRAMS } from './programs.tokens';

/** Rest mặc định khi program không ghi (khớp mặc định của app khi thêm bài vào routine). */
const DEFAULT_REST_SECONDS = 90;

/**
 * Program (UC24, SDD 7.2): đọc YAML, ánh xạ tên bài sang catalog qua `source_ref` và chép
 * thành routine. Program không nằm trong DB.
 */
@Injectable()
export class ProgramsService {
  constructor(
    @Inject(PROGRAMS) private readonly programs: Program[],
    private readonly prisma: PrismaService,
    private readonly routines: RoutinesService,
  ) {}

  list(): ProgramsResponse {
    return {
      programs: this.programs.map(summary),
    };
  }

  async detail(id: string): Promise<ProgramDetail> {
    const program = this.find(id);
    const ids = await this.catalogIds(program);
    return {
      ...summary(program),
      days: program.days.map((day) => ({
        name: day.name,
        exercises: day.exercises.map((e) => ({
          exerciseId: ids.get(e.exercise) as string,
          sets: e.sets,
          repMin: e.repMin,
          repMax: e.repMax,
          restSeconds: e.restSeconds ?? null,
          initialWeightKg: e.initialWeightKg ?? null,
        })),
      })),
    };
  }

  async createRoutine(
    auth: AuthContext,
    id: string,
    locale: Locale,
  ): Promise<Routine> {
    const program = this.find(id);
    const ids = await this.catalogIds(program);
    return this.routines.createFromProgram(auth, {
      programId: program.id,
      name: program.name[locale],
      days: program.days.map((day) => ({
        name: day.name[locale],
        exercises: day.exercises.map((e) => ({
          exerciseId: ids.get(e.exercise) as string,
          targetSets: e.sets,
          repMin: e.repMin,
          repMax: e.repMax,
          targetDurationMinS: null,
          targetDurationMaxS: null,
          initialWeightKg: e.initialWeightKg ?? null,
          warmupEnabled: null,
          restSeconds: e.restSeconds ?? DEFAULT_REST_SECONDS,
        })),
      })),
    });
  }

  private find(id: string): Program {
    const program = this.programs.find((p) => p.id === id);
    if (!program) throw new NotFoundException('Không tìm thấy program');
    return program;
  }

  /**
   * Id catalog của từng bài trong program, tra theo `source_ref` của catalog chung. Bài
   * không có trong catalog là lỗi dữ liệu của chính program (không phải lỗi của user): 500
   * nêu tên bài để sửa YAML.
   */
  private async catalogIds(program: Program): Promise<Map<string, string>> {
    const refs = [
      ...new Set(
        program.days.flatMap((d) => d.exercises.map((e) => e.exercise)),
      ),
    ];
    const rows = await this.prisma.exercise.findMany({
      where: {
        source: 'free_exercise_db',
        sourceRef: { in: refs },
        ownerId: null,
        isArchived: false,
      },
      select: { id: true, sourceRef: true },
    });
    const ids = new Map(rows.map((r) => [r.sourceRef as string, r.id]));
    const missing = refs.filter((r) => !ids.has(r));
    if (missing.length > 0) {
      throw new InternalServerErrorException(
        `Program ${program.id} có bài không có trong catalog: ${missing.join(', ')}`,
      );
    }
    return ids;
  }
}

function summary(p: Program) {
  return {
    id: p.id,
    name: p.name,
    experienceLevel: p.experienceLevel,
    daysPerWeek: p.daysPerWeek,
    equipmentAccess: p.equipmentAccess,
    draft: p.draft,
    dayCount: p.days.length,
    exerciseCount: p.days.reduce((sum, d) => sum + d.exercises.length, 0),
  };
}
