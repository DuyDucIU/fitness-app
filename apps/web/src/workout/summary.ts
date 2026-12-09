import type { SetLog } from '@fitness/contract';
import type { NewRecord } from '@fitness/engine';
import { useLiveQuery } from 'dexie-react-hooks';

import { db } from '@/db/db';
import { sessionMinutes } from '@/workout/history';
import { findSessionRecords } from '@/workout/records';
import {
  readWorkout,
  type Workout,
  type WorkoutExercise,
} from '@/workout/session';
import { WORKOUT_PATH } from '@/workout/workout-resume-bar';

/**
 * Trang tóm tắt sau khi kết thúc buổi (UC10 bước 1, #65): mọi số dựng lại từ dữ liệu đã lưu
 * trên máy, không cần mạng và không cần trạng thái nào của màn ghi buổi.
 */

/** Địa chỉ trang tóm tắt của một buổi (dưới `WORKOUT_PATH`). */
export function summaryPath(sessionId: string): string {
  return `${WORKOUT_PATH}/summary/${sessionId}`;
}

/** Một PR tạm của buổi (UC17), tính trên máy bằng cùng hàm với màn ghi buổi. */
export interface SummaryRecord {
  /** Duy nhất trong buổi: bài, quy ước ghi tạ và loại PR. */
  key: string;
  exercise: WorkoutExercise;
  set: SetLog;
  record: NewRecord;
}

/** Một buổi đã kết thúc, kèm số liệu cho trang tóm tắt. */
export interface WorkoutSummary extends Workout {
  /** Số set working (không tính khởi động, drop…). */
  workingSets: number;
  minutes: number;
  /** PR mới của buổi, theo thứ tự ghi set. */
  records: SummaryRecord[];
  /** Số bản ghi của buổi (buổi, bài, set, gợi ý) còn sự kiện outbox chưa đẩy lên server. */
  pending: number;
  /** Trong số đó, số set chưa đẩy. */
  pendingSets: number;
}

/**
 * Bản ghi của một buổi còn sự kiện outbox chưa đẩy (chính nó, các bài, set và gợi ý back-off,
 * kể cả bản đã xoá). Outbox thêm một sự kiện cho mỗi lần ghi nên một bản ghi sửa nhiều lần có
 * nhiều sự kiện: đếm theo bản ghi, không theo sự kiện.
 */
async function readPending(workout: Workout) {
  const { session } = workout;
  const rows = await db.sessionExercises
    .where('sessionId')
    .equals(session.id)
    .toArray();
  const sets = await db.setLogs
    .where('sessionExerciseId')
    .anyOf(rows.map((r) => r.id))
    .toArray();
  const suggestions = await db.suggestions
    .where('sessionExerciseId')
    .anyOf(rows.map((r) => r.id))
    .toArray();
  const events = await db.outbox
    .where('[entity+entityId]')
    .anyOf([
      ['workout_sessions', session.id],
      ...rows.map((r) => ['session_exercises', r.id]),
      ...sets.map((s) => ['set_logs', s.id]),
      ...suggestions.map((s) => ['suggestions', s.id]),
    ])
    .toArray();
  const ids = (entity: string) =>
    new Set(events.filter((e) => e.entity === entity).map((e) => e.entityId));
  return {
    pending: new Set(events.map((e) => e.entityId)).size,
    pendingSets: ids('set_logs').size,
  };
}

async function readSummary(sessionId: string): Promise<WorkoutSummary | null> {
  const session = await db.workoutSessions.get(sessionId);
  if (!session || session.endedAt === null || session.deletedAt !== null) {
    return null;
  }
  const workout = await readWorkout(session);
  const found = await Promise.all(
    workout.exercises.map(async (exercise) => ({
      exercise,
      byId: await findSessionRecords(exercise.exercise, exercise.row),
    })),
  );
  // Một bài lập cùng loại PR nhiều lần trong buổi thì chỉ giữ PR lớn nhất (các PR trước bị
  // PR sau thay thế); `weight_at_reps` ở mỗi mức reps là một kỷ lục riêng.
  const largest = new Map<string, SummaryRecord>();
  for (const { exercise, byId } of found) {
    for (const set of exercise.sets) {
      for (const record of byId.get(set.id) ?? []) {
        const key = `${exercise.row.exerciseId} ${exercise.row.loadInput} ${record.type} ${record.reps ?? ''}`;
        const kept = largest.get(key);
        if (!kept || record.value > kept.record.value) {
          largest.set(key, { key, exercise, set, record });
        }
      }
    }
  }
  const records = [...largest.values()].sort((a, b) =>
    a.set.completedAt.localeCompare(b.set.completedAt),
  );
  const sets = workout.exercises.flatMap((e) => e.sets);
  return {
    ...workout,
    workingSets: sets.filter((s) => s.setType === 'working').length,
    minutes: sessionMinutes(session),
    records,
    ...(await readPending(workout)),
  };
}

/**
 * Tóm tắt của một buổi đã kết thúc, tự cập nhật khi outbox đẩy xong. `undefined` khi đang
 * đọc IndexedDB; `null` khi không có buổi đó (sai id, đã xoá, chưa kết thúc).
 */
export function useWorkoutSummary(
  sessionId: string,
): WorkoutSummary | null | undefined {
  return useLiveQuery(() => readSummary(sessionId), [sessionId]);
}
