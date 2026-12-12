import type {
  CatalogExercise,
  LoadInput,
  PersonalRecord,
  PrType,
  SetLog,
  WorkoutSession,
} from '@fitness/contract';
import type { NewRecord, PastSet } from '@fitness/engine';

import { exerciseNames } from '@/catalog/display';
import { formatNumber } from '@/lib/format';
import { getLocale } from '@/lib/i18n';
import { m } from '@/paraglide/messages.js';
import type { SetValues, WorkoutExercise } from '@/workout/session';

/** Cách hiển thị bài và set, dùng chung cho màn ghi buổi tập và lịch sử. */

/** Bài ghi bằng tạ × reps, chỉ reps, hay chưa ghi được (thời gian, quãng đường — #13). */
export type LogKind = 'weight_reps' | 'reps' | 'unsupported';

export function logKind(item: WorkoutExercise): LogKind {
  const metric = item.exercise?.metricType ?? 'weight_reps';
  return metric === 'weight_reps' || metric === 'reps' ? metric : 'unsupported';
}

/** Số user đang gõ cho một set; `null`: ô trống hay không đọc được. */
export interface SetDraft {
  weight: number | null;
  reps: number | null;
}

export function draftFrom(set: SetLog | undefined): SetDraft {
  return { weight: set?.weightValue ?? null, reps: set?.reps ?? null };
}

export function setWeightError(weight: number | null): string | null {
  if (weight === null || !Number.isFinite(weight))
    return m.log_weight_required();
  return weight < 0 ? m.log_weight_nonnegative() : null;
}

export function setRepsError(reps: number | null): string | null {
  if (reps === null || !Number.isFinite(reps)) return m.log_reps_required();
  if (reps <= 0) return m.log_reps_positive();
  return Number.isInteger(reps) ? null : m.log_reps_integer();
}

/**
 * Số ghi được của một bản nháp, `null` khi chưa hợp lệ: reps nguyên lớn hơn 0, tạ từ 0
 * trở lên (bài chỉ reps thì bỏ tạ). Dùng chung cho ghi set và sửa set của buổi cũ.
 */
export function setValuesOf(kind: LogKind, draft: SetDraft): SetValues | null {
  const { weight, reps } = draft;
  if (reps === null || setRepsError(reps)) return null;
  if (kind === 'reps') return { weight: null, reps };
  return setWeightError(weight) ? null : { weight, reps };
}

export function exerciseName(item: WorkoutExercise): string {
  return item.exercise
    ? exerciseNames(item.exercise, getLocale()).name
    : m.log_unknown_exercise();
}

/** "80 × 8", "12 reps"; số chưa có hiện "–". */
export function setText(
  kind: LogKind,
  weight: number | null,
  reps: number | null,
): string {
  const r = reps ?? '–';
  if (kind === 'reps') return `${r} ${m.log_unit_reps()}`;
  return `${weight === null ? '–' : formatNumber(weight)} × ${r}`;
}

/** Như `setText` nhưng dấu × sát hai số ("80×8"), cho danh sách nhiều set trên một dòng. */
export function compactSetText(
  kind: LogKind,
  weight: number | null,
  reps: number | null,
): string {
  if (kind === 'reps') return setText(kind, weight, reps);
  return `${weight === null ? '–' : formatNumber(weight)}×${reps ?? '–'}`;
}

/**
 * Các set của lần trước, mỗi set một mục, như prototype: chỉ ghi mức tạ khi khác set
 * trước, nên cùng mức tạ là ["80×8", "8", "7"], đổi mức là ["100×3", "95×4", "80×10",
 * "8"]; bài chỉ reps ["12", "10", "9"]. Dấu × sát hai số để mỗi cặp đọc là một set.
 */
export function pastSetTexts(kind: LogKind, sets: PastSet[]): string[] {
  return sets.map((s, i) => {
    const reps = String(s.reps ?? '–');
    if (kind === 'reps' || (i > 0 && s.weight === sets[i - 1].weight)) {
      return reps;
    }
    return `${s.weight === null ? '–' : formatNumber(s.weight)}×${reps}`;
  });
}

/** Quy ước ghi tạ đã dịch (SRS Phụ lục B). */
export function loadLabel(loadInput: LoadInput): string {
  switch (loadInput) {
    case 'total':
      return m.log_load_total();
    case 'per_side':
      return m.log_load_per_side();
    case 'per_dumbbell':
      return m.log_load_per_dumbbell();
    case 'stack':
      return m.log_load_stack();
    case 'added_weight':
      return m.log_load_added_weight();
  }
}

/** Loại PR trên hàng set (prototype › .prrow): "e1RM 107,7 kg", "most reps", "heaviest for 5". */
export function recordTypeText(record: NewRecord): string {
  switch (record.type) {
    case 'e1rm':
      return m.log_pr_e1rm({
        value: formatNumber(record.value, { maxFractionDigits: 1 }),
      });
    case 'weight_at_reps':
      return m.log_pr_weight_at_reps({ reps: record.reps ?? 0 });
    case 'max_reps':
      return m.log_pr_max_reps();
    case 'session_volume':
      return m.log_pr_session_volume();
  }
}

/**
 * Số mới của PR trên dải số áo: PR theo set là chính set đó ("85 × 8", "16 reps");
 * `session_volume` là tổng của buổi ("1.960 kg", "28 reps").
 */
export function recordValueText(
  kind: LogKind,
  record: NewRecord,
  weight: number | null,
  reps: number | null,
): string {
  if (record.type !== 'session_volume') return setText(kind, weight, reps);
  return kind === 'reps'
    ? `${formatNumber(record.value)} ${m.log_unit_reps()}`
    : m.log_pr_volume_kg({ value: formatNumber(record.value) });
}

/** Tên loại PR trên màn PR và màn bài (prototype › PRTYPE). */
export function recordTypeLabel(type: PrType): string {
  switch (type) {
    case 'e1rm':
      return m.record_type_e1rm();
    case 'weight_at_reps':
      return m.record_type_weight_at_reps();
    case 'max_reps':
      return m.record_type_max_reps();
    case 'session_volume':
      return m.record_type_session_volume();
  }
}

/**
 * Số của một PR chuẩn từ server: e1RM và volume là kg ("107,7 kg", "1.960 kg"), `weight_at_reps`
 * là mức tạ × reps ("80 × 8", bài reps có tạ đeo thêm: "+7,5 × 6"), `max_reps` là số reps. Bài chỉ
 * reps thì volume là tổng reps.
 */
export function personalRecordText(
  kind: LogKind,
  record: Pick<PersonalRecord, 'type' | 'value' | 'reps'>,
): string {
  switch (record.type) {
    case 'e1rm':
      return m.record_kg({
        value: formatNumber(record.value, { maxFractionDigits: 1 }),
      });
    case 'weight_at_reps':
      return kind === 'reps'
        ? `+${formatNumber(record.value)} × ${record.reps ?? '–'}`
        : setText(kind, record.value, record.reps);
    case 'max_reps':
      return `${formatNumber(record.value)} ${m.log_unit_reps()}`;
    case 'session_volume':
      return kind === 'reps'
        ? `${formatNumber(record.value)} ${m.log_unit_reps()}`
        : m.record_kg({ value: formatNumber(record.value) });
  }
}

/** Tên buổi: tên ngày tập, hoặc "Tập tự do". Chưa có routine trên máy nên chưa có tên ngày. */
export function workoutName(
  session: Pick<WorkoutSession, 'routineDayId'>,
): string {
  return session.routineDayId === null
    ? m.log_freestyle()
    : m.history_routine_workout();
}

/** Kiểu ghi theo `metric_type` của bài trong catalog: chỉ reps, hay tạ × reps (cả khi chưa rõ). */
export function metricKind(
  metric: CatalogExercise['metricType'] | undefined,
): LogKind {
  return metric === 'reps' ? 'reps' : 'weight_reps';
}
