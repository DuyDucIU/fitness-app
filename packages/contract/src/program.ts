import { z } from 'zod';
import { LocaleSchema } from './common';

/**
 * Program (chương trình mẫu, UC24, SDD 7.2). Server đọc YAML trong `packages/programs`
 * và ánh xạ tên bài sang catalog qua `source_ref`; không lưu program trong DB. Đọc và chọn
 * program đều cần mạng (ADR 0002), nên app không cache.
 */

/** Chữ song ngữ của program (D27): tiếng Anh là bản gốc, tiếng Việt là bản dịch. */
const LocalizedSchema = z.object({ en: z.string(), vi: z.string() });

/** Một dòng trong danh sách program. */
export const ProgramSummarySchema = z.object({
  /** Id trong YAML; cũng là `programId` của routine được chép ra. */
  id: z.string(),
  name: LocalizedSchema,
  experienceLevel: z.enum(['beginner', 'experienced']),
  daysPerWeek: z.int().min(1).max(7),
  equipmentAccess: z.enum(['gym', 'home']),
  /** true = nội dung chưa được founder duyệt qua PR. */
  draft: z.boolean(),
  dayCount: z.int().positive(),
  exerciseCount: z.int().positive(),
});
export type ProgramSummary = z.infer<typeof ProgramSummarySchema>;

/** GET /v1/programs — chưa lọc theo hồ sơ user (làm ở onboarding). */
export const ProgramsResponseSchema = z.object({
  programs: z.array(ProgramSummarySchema),
});
export type ProgramsResponse = z.infer<typeof ProgramsResponseSchema>;

/** Một bài trong ngày của program; `exerciseId` là id trong catalog (không phải id YAML). */
export const ProgramExerciseSchema = z.object({
  exerciseId: z.uuid(),
  sets: z.int().positive(),
  repMin: z.int().positive(),
  repMax: z.int().positive(),
  /** `null` = program không ghi; routine dùng mặc định. */
  restSeconds: z.int().positive().nullable(),
  /** Tạ khởi điểm tĩnh của program (R8); `null` = không có. */
  initialWeightKg: z.number().positive().nullable(),
});
export type ProgramExercise = z.infer<typeof ProgramExerciseSchema>;

export const ProgramDaySchema = z.object({
  name: LocalizedSchema,
  exercises: z.array(ProgramExerciseSchema),
});
export type ProgramDay = z.infer<typeof ProgramDaySchema>;

/** GET /v1/programs/:id — các ngày và bài, theo thứ tự trong YAML. */
export const ProgramDetailSchema = ProgramSummarySchema.extend({
  days: z.array(ProgramDaySchema),
});
export type ProgramDetail = z.infer<typeof ProgramDetailSchema>;

/**
 * POST /v1/programs/:id/routines — chép program thành routine mới của user
 * (`source = 'program'`), đặt làm routine đang dùng. Tên routine và tên ngày lấy theo
 * `locale` rồi thành dữ liệu của user, không dịch lại (SDD 3.5).
 */
export const CreateRoutineFromProgramRequestSchema = z.object({
  locale: LocaleSchema,
});
export type CreateRoutineFromProgramRequest = z.infer<
  typeof CreateRoutineFromProgramRequestSchema
>;
