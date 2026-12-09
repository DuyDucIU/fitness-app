import type { LoadInput } from '@fitness/contract';
import {
  type BuildRecordsRow,
  buildRecords,
  type NewRecord,
} from '@fitness/engine';

import type { Workout } from '@/workout/session';

/**
 * PR tạm của các buổi đã kết thúc trên máy (UC17), tính bằng cùng hàm engine với server
 * (`buildRecords`): chạy offline, và cho số PR ở History. Server vẫn là nguồn chuẩn (tab PRs,
 * màn bài); hai bên chỉ lệch ngắn hạn tới khi đồng bộ.
 */

/** Một PR của buổi, gắn với set đã lập nó. */
export interface RecordHit {
  /** Duy nhất trong buổi: bài, quy ước ghi tạ, loại PR (và reps với `weight_at_reps`). */
  key: string;
  exerciseId: string;
  setId: string;
  record: NewRecord;
}

/**
 * Một bài lập cùng loại PR nhiều lần trong buổi thì chỉ giữ PR lớn nhất (các PR trước bị PR sau
 * thay thế); `weight_at_reps` ở mỗi mức reps là một kỷ lục riêng.
 */
export function recordKey(
  exerciseId: string,
  loadInput: LoadInput,
  record: NewRecord,
): string {
  return `${exerciseId} ${loadInput} ${record.type} ${record.reps ?? ''}`;
}

/** Giữ mỗi `key` một mục có PR lớn nhất; mục đầu tiên của mỗi `key` giữ vị trí. */
export function keepLargest<T extends { key: string; record: NewRecord }>(
  hits: T[],
): T[] {
  const largest = new Map<string, T>();
  for (const hit of hits) {
    const kept = largest.get(hit.key);
    if (!kept || hit.record.value > kept.record.value) {
      largest.set(hit.key, hit);
    }
  }
  return [...largest.values()];
}

/**
 * PR tạm của từng buổi trong `workouts` (mọi buổi đã kết thúc, chưa xoá): mỗi set so với các buổi
 * bắt đầu trước nó, nên phải truyền cả lịch sử chứ không riêng khoảng đang xem. Theo id buổi;
 * buổi không lập PR thì không có mặt.
 */
export function recordsBySession(
  workouts: Workout[],
): Map<string, RecordHit[]> {
  const byExercise = new Map<
    string,
    {
      metric: Parameters<typeof buildRecords>[0]['metric'];
      rows: BuildRecordsRow[];
    }
  >();
  for (const { session, exercises } of workouts) {
    for (const { row, exercise, sets } of exercises) {
      const entry = byExercise.get(row.exerciseId) ?? {
        metric: exercise?.metricType ?? 'weight_reps',
        rows: [],
      };
      byExercise.set(row.exerciseId, entry);
      entry.rows.push({
        sessionId: session.id,
        startedAt: session.startedAt,
        loadInput: row.loadInput,
        sets: sets
          .filter((s) => s.setType === 'working')
          .map((s) => ({
            id: s.id,
            completedAt: s.completedAt,
            setIndex: s.setIndex,
            weight: s.weightValue,
            reps: s.reps,
          })),
      });
    }
  }

  const result = new Map<string, RecordHit[]>();
  for (const [exerciseId, { metric, rows }] of byExercise) {
    for (const found of buildRecords({ metric, rows })) {
      const { type, value, reps, setId, sessionId, loadInput } = found;
      const record: NewRecord = { type, value, reps };
      const hits = result.get(sessionId) ?? [];
      hits.push({
        key: recordKey(exerciseId, loadInput, record),
        exerciseId,
        setId,
        record,
      });
      result.set(sessionId, hits);
    }
  }
  for (const [sessionId, hits] of result) {
    result.set(sessionId, keepLargest(hits));
  }
  return result;
}
