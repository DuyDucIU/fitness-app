import type {
  LoadInput,
  SessionExercise,
  SetLog,
  WorkoutSession,
} from '@fitness/contract';
import { useLiveQuery } from 'dexie-react-hooks';

import { db } from '@/db/db';
import { findSessionRecords } from '@/workout/records';
import { readWorkout, type Workout } from '@/workout/session';
import {
  keepLargest,
  type RecordHit,
  recordKey,
  recordsBySession,
} from '@/workout/session-records';

/**
 * Lịch sử buổi tập trên máy (UC20 bước 1–2): buổi ghi trên máy này và buổi kéo về từ
 * server (`sync/pull`). Chỉ gồm buổi đã kết thúc, chưa xoá (tombstone).
 */

const isFinished = (s: WorkoutSession) =>
  s.endedAt !== null && s.deletedAt === null;

/** Một buổi đã kết thúc trong lịch sử, kèm số liệu để hiển thị. */
export interface HistoryWorkout extends Workout {
  /** Số set working (không tính khởi động, drop…). */
  workingSets: number;
  /** Số phút từ lúc bắt đầu tới lúc kết thúc. */
  minutes: number;
  /** Còn thay đổi chưa lên server (chờ đẩy hoặc bị server từ chối). */
  unsynced: boolean;
  /**
   * PR tạm của buổi (UC17): tính trên máy nên có cả khi offline, và có thể lệch server tới khi
   * đồng bộ. Mỗi bài, loại PR chỉ một PR lớn nhất.
   */
  records: RecordHit[];
}

/** Số phút từ lúc bắt đầu tới lúc kết thúc buổi (buổi còn mở: 0). */
export function sessionMinutes(
  session: Pick<WorkoutSession, 'startedAt' | 'endedAt'>,
): number {
  const end = Date.parse(session.endedAt ?? session.startedAt);
  return Math.max(
    0,
    Math.round((end - Date.parse(session.startedAt)) / 60_000),
  );
}

/** Một tuần (thứ Hai – Chủ nhật, giờ trên máy) có buổi tập, buổi mới nhất trước. */
export interface HistoryWeek {
  /** 0 giờ thứ Hai đầu tuần. */
  start: Date;
  /** 0 giờ Chủ nhật cuối tuần. */
  end: Date;
  workouts: HistoryWorkout[];
}

/** 0 giờ thứ Hai của tuần chứa `date` (giờ trên máy). */
export function weekStart(date: Date): Date {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
}

/** Nhóm các buổi (đã xếp mới nhất trước) theo tuần, tuần mới nhất trước. */
export function groupByWeek(workouts: HistoryWorkout[]): HistoryWeek[] {
  const weeks: HistoryWeek[] = [];
  for (const workout of workouts) {
    const start = weekStart(new Date(workout.session.startedAt));
    let week = weeks.at(-1);
    if (week?.start.getTime() !== start.getTime()) {
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      week = { start, end, workouts: [] };
      weeks.push(week);
    }
    week.workouts.push(workout);
  }
  return weeks;
}

/** Id của các bản ghi còn thay đổi chưa lên server (outbox hoặc bị từ chối). */
async function unsyncedIds(): Promise<Set<string>> {
  const [pending, rejected] = await Promise.all([
    db.outbox.toArray(),
    db.syncRejects.toArray(),
  ]);
  return new Set([
    ...pending.map((e) => e.entityId),
    ...rejected.map((r) => r.event.entityId),
  ]);
}

function toHistoryWorkout(
  workout: Workout,
  unsynced: Set<string>,
  records: RecordHit[],
): HistoryWorkout {
  const { session, exercises } = workout;
  const sets = exercises.flatMap((e) => e.sets);
  const ids = [
    session.id,
    ...exercises.map((e) => e.row.id),
    ...sets.map((s) => s.id),
  ];
  return {
    ...workout,
    workingSets: sets.filter((s) => s.setType === 'working').length,
    minutes: sessionMinutes(session),
    unsynced: ids.some((id) => unsynced.has(id)),
    records,
  };
}

/** Lọc danh sách buổi (UC20 bước 1): theo bài, và/hoặc từ một mốc (ISO 8601) về sau. */
export interface HistoryFilter {
  exerciseId: string | null;
  /** Chỉ buổi bắt đầu từ mốc này; `null` là mọi lúc. */
  from: string | null;
}

export const NO_FILTER: HistoryFilter = { exerciseId: null, from: null };

/**
 * Các buổi đã kết thúc theo `filter`, mới nhất trước, tự cập nhật khi dữ liệu đổi (kể cả khi
 * kéo về). `total` là số buổi khi chưa lọc, để phân biệt "chưa có buổi nào" với "không buổi nào
 * khớp bộ lọc". `undefined` khi đang đọc IndexedDB. PR tính trên toàn bộ lịch sử rồi mới lọc, vì
 * PR của một buổi phụ thuộc các buổi trước nó.
 */
export function useHistory(
  filter: HistoryFilter = NO_FILTER,
): { workouts: HistoryWorkout[]; total: number } | undefined {
  const { exerciseId, from } = filter;
  return useLiveQuery(async () => {
    const sessions = await db.workoutSessions
      .orderBy('startedAt')
      .reverse()
      .filter(isFinished)
      .toArray();
    const [all, unsynced] = await Promise.all([
      Promise.all(sessions.map(readWorkout)),
      unsyncedIds(),
    ]);
    const records = recordsBySession(all);
    const workouts = all
      .filter(
        (w) =>
          (from === null || w.session.startedAt >= from) &&
          (exerciseId === null ||
            w.exercises.some((e) => e.row.exerciseId === exerciseId)),
      )
      .map((w) =>
        toHistoryWorkout(w, unsynced, records.get(w.session.id) ?? []),
      );
    return { workouts, total: all.length };
  }, [exerciseId, from]);
}

/** Một bài có trong lịch sử, để chọn ở bộ lọc "Workouts with…". */
export interface LoggedExercise {
  exerciseId: string;
  /** Số buổi đã kết thúc có bài này. */
  workouts: number;
}

/** Các bài user đã tập trong buổi đã kết thúc, chưa xoá. `undefined` khi đang đọc. */
export function useLoggedExercises(): LoggedExercise[] | undefined {
  return useLiveQuery(async () => {
    const rows = (await db.sessionExercises.toArray()).filter(
      (r) => r.deletedAt === null,
    );
    const sessions = await db.workoutSessions.bulkGet(
      rows.map((r) => r.sessionId),
    );
    const sessionsOf = new Map<string, Set<string>>();
    rows.forEach((row, i) => {
      const session = sessions[i];
      if (!session || !isFinished(session)) return;
      const set = sessionsOf.get(row.exerciseId) ?? new Set<string>();
      set.add(session.id);
      sessionsOf.set(row.exerciseId, set);
    });
    return [...sessionsOf].map(([exerciseId, s]) => ({
      exerciseId,
      workouts: s.size,
    }));
  }, []);
}

/** Một lần tập một bài trong buổi đã kết thúc: các working set đã ghi. */
export interface ExerciseSession {
  session: WorkoutSession;
  loadInput: LoadInput;
  row: SessionExercise;
  sets: SetLog[];
}

/**
 * Các buổi đã kết thúc có `exerciseId`, mới nhất trước (UC20 bước 1: lịch sử theo bài). Chỉ
 * working set chưa xoá; lần tập không còn set nào thì bỏ. `undefined` khi đang đọc.
 */
export function useExerciseSessions(
  exerciseId: string,
): ExerciseSession[] | undefined {
  return useLiveQuery(async () => {
    const rows = (
      await db.sessionExercises.where('exerciseId').equals(exerciseId).toArray()
    ).filter((r) => r.deletedAt === null);
    const sessions = await db.workoutSessions.bulkGet(
      rows.map((r) => r.sessionId),
    );
    const finished = rows.flatMap((row, i) => {
      const session = sessions[i];
      return session && isFinished(session) ? [{ row, session }] : [];
    });
    const sets = await db.setLogs
      .where('sessionExerciseId')
      .anyOf(finished.map((f) => f.row.id))
      .toArray();
    return finished
      .map(({ row, session }) => ({
        session,
        row,
        loadInput: row.loadInput,
        sets: sets
          .filter(
            (s) =>
              s.sessionExerciseId === row.id &&
              s.setType === 'working' &&
              s.deletedAt === null,
          )
          .sort((a, b) => a.setIndex - b.setIndex),
      }))
      .filter((e) => e.sets.length > 0)
      .sort(
        (a, b) =>
          b.session.startedAt.localeCompare(a.session.startedAt) ||
          a.row.position - b.row.position,
      );
  }, [exerciseId]);
}

/**
 * Một buổi đã kết thúc theo id. `undefined` khi đang đọc; `null` khi không có (sai id, đã
 * xoá, chưa kết thúc).
 */
export function useFinishedWorkout(
  id: string,
): HistoryWorkout | null | undefined {
  return useLiveQuery(async () => {
    const session = await db.workoutSessions.get(id);
    if (!session || !isFinished(session)) return null;
    const workout = await readWorkout(session);
    // PR của riêng buổi này: mỗi bài so với lịch sử của bài đó trước buổi.
    const found = await Promise.all(
      workout.exercises.map(async ({ row, exercise, sets }) => {
        const bySet = await findSessionRecords(exercise, row);
        return sets.flatMap((set) =>
          (bySet.get(set.id) ?? []).map((record) => ({
            key: recordKey(row.exerciseId, row.loadInput, record),
            exerciseId: row.exerciseId,
            setId: set.id,
            record,
          })),
        );
      }),
    );
    return toHistoryWorkout(
      workout,
      await unsyncedIds(),
      keepLargest(found.flat()),
    );
  }, [id]);
}
