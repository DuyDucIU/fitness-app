import { Injectable } from '@nestjs/common';
import type {
  PersonalRecord,
  RecordsQuery,
  RecordsResponse,
} from '@fitness/contract';
import {
  type BuildRecordsRow,
  buildRecords,
  type LoadInput,
  type Metric,
} from '@fitness/engine';
import type { AuthContext } from '../auth/auth.types';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';

/** Transaction của Prisma: tính lại PR chạy trong cùng transaction với lần push. */
export type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

/** 1 lb = 0,45359237 kg (định nghĩa quốc tế). */
const KG_PER_LB = 0.45359237;

interface SetRow {
  session_id: string;
  started_at: Date;
  load_input: LoadInput;
  metric_type: Metric;
  set_id: string;
  completed_at: Date;
  set_index: number;
  weight: number | null;
  input_unit: 'kg' | 'lb' | null;
  reps: number | null;
  row_id: string;
}

/**
 * PR chuẩn (UC17 bước 4, UC20 bước 3, SDD 7.2): `PERSONAL_RECORDS` là cache dẫn xuất nên
 * tính lại từ set và buổi gốc bằng `buildRecords` của engine, không cộng dồn. Chỉ tính buổi đã
 * kết thúc, chưa xoá; set `working` chưa xoá của bài chưa xoá. Tạ quy về kg theo `input_unit`.
 */
@Injectable()
export class RecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
  ) {}

  async list(auth: AuthContext, query: RecordsQuery): Promise<RecordsResponse> {
    const userId = await this.users.ensureUserId(auth);
    const rows = await this.prisma.personalRecord.findMany({
      where: {
        userId,
        ...(query.exerciseId && { exerciseId: query.exerciseId }),
        ...(query.type && { prType: query.type }),
      },
      // Cùng một set: PR theo set trước `session_volume` (thứ tự khai báo của enum).
      orderBy: [
        { achievedAt: 'desc' },
        { prType: 'asc' },
        { reps: 'asc' },
        { id: 'asc' },
      ],
      include: {
        setLog: {
          select: { sessionExercise: { select: { sessionId: true } } },
        },
      },
    });
    return {
      records: rows.map((r): PersonalRecord => ({
        id: r.id,
        exerciseId: r.exerciseId,
        loadInput: r.loadInput,
        type: r.prType,
        reps: r.reps,
        value: r.value.toNumber(),
        setLogId: r.setLogId,
        sessionId: r.setLog.sessionExercise.sessionId,
        achievedAt: r.achievedAt.toISOString(),
      })),
    };
  }

  /**
   * Tính lại PR của các bài `exerciseIds` của user: xoá hết dòng của user × bài rồi ghi lại từ
   * dữ liệu gốc, nên chạy lại bao nhiêu lần cũng ra cùng kết quả. Gọi trong transaction của lần
   * push (đọc được thay đổi vừa ghi). Khoá theo user để hai lần push đồng thời không ghi chồng.
   */
  async recompute(
    tx: Tx,
    userId: string,
    exerciseIds: string[],
  ): Promise<void> {
    if (exerciseIds.length === 0) return;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`records:${userId}`}))`;
    for (const exerciseId of exerciseIds) {
      const sets = await tx.$queryRaw<SetRow[]>`
        SELECT se.session_id::text AS session_id, ws.started_at,
               se.load_input::text AS load_input, e.metric_type::text AS metric_type,
               se.id::text AS row_id, sl.id::text AS set_id, sl.completed_at,
               sl.set_index, sl.weight_value::float8 AS weight,
               sl.input_unit::text AS input_unit, sl.reps
        FROM session_exercises se
        JOIN workout_sessions ws ON ws.id = se.session_id
        JOIN exercises e ON e.id = se.exercise_id
        JOIN set_logs sl
          ON sl.session_exercise_id = se.id
         AND sl.set_type = 'working'
         AND sl.deleted_at IS NULL
        WHERE ws.user_id = ${userId}::uuid
          AND se.exercise_id = ${exerciseId}::uuid
          AND ws.ended_at IS NOT NULL
          AND ws.deleted_at IS NULL
          AND se.deleted_at IS NULL`;

      const rows = new Map<string, BuildRecordsRow>();
      for (const s of sets) {
        const row = rows.get(s.row_id) ?? {
          sessionId: s.session_id,
          startedAt: s.started_at.toISOString(),
          loadInput: s.load_input,
          sets: [],
        };
        rows.set(s.row_id, row);
        row.sets.push({
          id: s.set_id,
          completedAt: s.completed_at.toISOString(),
          setIndex: s.set_index,
          weight:
            s.weight === null
              ? null
              : s.input_unit === 'lb'
                ? s.weight * KG_PER_LB
                : s.weight,
          reps: s.reps,
        });
      }

      const built = buildRecords({
        metric: sets[0]?.metric_type ?? 'weight_reps',
        rows: [...rows.values()],
      });
      await tx.personalRecord.deleteMany({ where: { userId, exerciseId } });
      if (built.length > 0) {
        await tx.personalRecord.createMany({
          data: built.map((r) => ({
            userId,
            exerciseId,
            loadInput: r.loadInput,
            prType: r.type,
            reps: r.reps,
            value: new Prisma.Decimal(r.value),
            setLogId: r.setId,
            achievedAt: new Date(r.achievedAt),
          })),
        });
      }
    }
  }
}
