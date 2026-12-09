import { z } from 'zod';
import { LoadInputSchema } from './workout';

/**
 * PR chuẩn trên server (UC17 bước 4, UC20 bước 3): GET /v1/records. Server tính lại từ set và
 * buổi đã đồng bộ bằng hàm thuần của `@fitness/engine`, nên PR tạm trên máy mà server không
 * công nhận thì không có mặt ở đây. Cần mạng để xem (không có bản trên máy).
 */

/** Loại PR (`PERSONAL_RECORDS.pr_type`), khớp `PR_TYPES` của engine. */
export const PR_TYPES = [
  'e1rm',
  'weight_at_reps',
  'max_reps',
  'session_volume',
] as const;
export const PrTypeSchema = z.enum(PR_TYPES);
export type PrType = z.infer<typeof PrTypeSchema>;

/** Lọc theo bài và theo loại PR; không lọc thì trả mọi PR của user. */
export const RecordsQuerySchema = z.object({
  exerciseId: z.uuid().optional(),
  type: PrTypeSchema.optional(),
});
export type RecordsQuery = z.infer<typeof RecordsQuerySchema>;

/** Một lần vượt kỷ lục. */
export const PersonalRecordSchema = z.object({
  id: z.uuid(),
  exerciseId: z.uuid(),
  /** PR chỉ so trong cùng quy ước ghi tạ (D15), nên mỗi dòng thuộc một quy ước. */
  loadInput: LoadInputSchema,
  type: PrTypeSchema,
  /** Số reps của set (với `weight_at_reps` là N); `null` với `session_volume`. */
  reps: z.int().positive().nullable(),
  /** e1RM (kg), tạ (kg), số reps, hay tổng volume của buổi (tạ × reps, kg). */
  value: z.number().positive(),
  setLogId: z.uuid(),
  /** Buổi chứa set, để mở buổi đó từ danh sách PR. */
  sessionId: z.uuid(),
  achievedAt: z.iso.datetime(),
});
export type PersonalRecord = z.infer<typeof PersonalRecordSchema>;

export const RecordsResponseSchema = z.object({
  /** Mới nhất trước. */
  records: z.array(PersonalRecordSchema),
});
export type RecordsResponse = z.infer<typeof RecordsResponseSchema>;
