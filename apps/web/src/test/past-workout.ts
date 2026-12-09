import type {
  LoadInput,
  SessionExercise,
  SetLog,
  WorkoutSession,
} from '@fitness/contract';

import { db } from '@/db/db';

/** Một set trong buổi cũ: [tạ, reps], tuỳ chọn loại set và đã xoá. */
export interface PastSetSeed {
  weight: number | null;
  reps: number;
  setType?: SetLog['setType'];
  deleted?: boolean;
}

/**
 * Ghi thẳng vào máy một buổi cũ có một bài (lịch sử giả). Mặc định đã kết thúc 45 phút
 * sau khi bắt đầu, chưa xoá, ghi tổng tạ.
 */
export async function seedPastWorkout(
  startedAt: string,
  exerciseId: string,
  sets: PastSetSeed[],
  {
    loadInput = 'total',
    deleted = false,
  }: { loadInput?: LoadInput; deleted?: boolean } = {},
) {
  const session: WorkoutSession = {
    id: crypto.randomUUID(),
    routineDayId: null,
    startedAt,
    endedAt: new Date(Date.parse(startedAt) + 45 * 60_000).toISOString(),
    notes: null,
    deletedAt: deleted ? startedAt : null,
  };
  const row: SessionExercise = {
    id: crypto.randomUUID(),
    sessionId: session.id,
    exerciseId,
    routineExerciseId: null,
    loadInput,
    position: 0,
    supersetGroup: null,
    deletedAt: null,
  };
  await db.workoutSessions.put(session);
  await db.sessionExercises.put(row);
  await db.setLogs.bulkPut(
    sets.map((s, setIndex) => ({
      id: crypto.randomUUID(),
      sessionExerciseId: row.id,
      setIndex,
      setType: s.setType ?? 'working',
      weightValue: s.weight,
      inputUnit: s.weight === null ? null : 'kg',
      reps: s.reps,
      durationS: null,
      distanceM: null,
      rpe: null,
      completedAt: startedAt,
      deletedAt: s.deleted ? startedAt : null,
    })),
  );
}
