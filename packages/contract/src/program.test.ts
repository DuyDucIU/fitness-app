import { describe, expect, it } from 'vitest';
import {
  CreateRoutineFromProgramRequestSchema,
  ProgramDetailSchema,
  ProgramsResponseSchema,
} from './index';

const BENCH = '00000000-0000-4000-8000-000000000001';

const summary = {
  id: 'full-body-3day',
  name: { en: 'Full body, 3 days a week', vi: 'Full body 3 buổi/tuần' },
  experienceLevel: 'beginner',
  daysPerWeek: 3,
  equipmentAccess: 'gym',
  draft: true,
  dayCount: 2,
  exerciseCount: 6,
};

describe('Program (UC24)', () => {
  it('danh sách program: tên song ngữ, cấp độ, số buổi/tuần, dụng cụ, số ngày và số bài', () => {
    const parsed = ProgramsResponseSchema.parse({ programs: [summary] });
    expect(parsed.programs[0]?.name.vi).toBe('Full body 3 buổi/tuần');
    expect(
      ProgramsResponseSchema.safeParse({
        programs: [{ ...summary, name: { en: 'x' } }],
      }).success,
    ).toBe(false);
    expect(
      ProgramsResponseSchema.safeParse({
        programs: [{ ...summary, equipmentAccess: 'beach' }],
      }).success,
    ).toBe(false);
  });

  it('chi tiết program: các ngày kèm bài đã ánh xạ sang id catalog', () => {
    const detail = ProgramDetailSchema.parse({
      ...summary,
      days: [
        {
          name: { en: 'Full body A', vi: 'Full body A' },
          exercises: [
            {
              exerciseId: BENCH,
              sets: 3,
              repMin: 5,
              repMax: 8,
              restSeconds: null,
              initialWeightKg: null,
            },
          ],
        },
      ],
    });
    expect(detail.days[0]?.exercises[0]?.exerciseId).toBe(BENCH);
    expect(
      ProgramDetailSchema.safeParse({
        ...summary,
        days: [
          {
            name: { en: 'A', vi: 'A' },
            exercises: [
              {
                exerciseId: 'Barbell_Squat',
                sets: 3,
                repMin: 5,
                repMax: 8,
                restSeconds: null,
                initialWeightKg: null,
              },
            ],
          },
        ],
      }).success,
    ).toBe(false);
  });

  it('tạo routine từ program: cần ngôn ngữ để chọn tên en hay vi', () => {
    expect(
      CreateRoutineFromProgramRequestSchema.parse({ locale: 'vi' }).locale,
    ).toBe('vi');
    expect(
      CreateRoutineFromProgramRequestSchema.safeParse({ locale: 'fr' }).success,
    ).toBe(false);
    expect(CreateRoutineFromProgramRequestSchema.safeParse({}).success).toBe(
      false,
    );
  });
});
