/** Server program giả trong bộ nhớ cho test: chỉ import từ file test. */
import { type ProgramDetail, ProgramSummarySchema } from '@fitness/contract';
import { vi } from 'vitest';

import { BENCH, SQUAT } from '@/catalog/testing';
import type { ProgramsApi } from '@/lib/api';
import { ApiError } from '@/lib/errors';

/** Program mẫu: 2 ngày (A/B) cho 3 buổi/tuần, 3 bài, không có tạ khởi điểm. */
export const FULL_BODY: ProgramDetail = {
  id: 'full-body-3day',
  name: { en: 'Full body, 3 days a week', vi: 'Full body 3 buổi/tuần' },
  experienceLevel: 'beginner',
  daysPerWeek: 3,
  equipmentAccess: 'gym',
  draft: true,
  dayCount: 2,
  exerciseCount: 3,
  days: [
    {
      name: { en: 'Full body A', vi: 'Full body A' },
      exercises: [
        {
          exerciseId: SQUAT.id,
          sets: 3,
          repMin: 5,
          repMax: 8,
          restSeconds: null,
          initialWeightKg: null,
        },
        {
          exerciseId: BENCH.id,
          sets: 4,
          repMin: 6,
          repMax: 10,
          restSeconds: null,
          initialWeightKg: null,
        },
      ],
    },
    {
      name: { en: 'Full body B', vi: 'Full body B' },
      exercises: [
        {
          exerciseId: SQUAT.id,
          sets: 2,
          repMin: 8,
          repMax: 12,
          restSeconds: null,
          initialWeightKg: null,
        },
      ],
    },
  ],
};

/** REST program giả; đặt `online = false` để như đang mất mạng. */
export function fakeProgramsServer(programs: ProgramDetail[] = [FULL_BODY]) {
  const server = {
    online: true,
    api: {
      list: vi.fn<ProgramsApi['list']>(async () => {
        if (!server.online) throw new ApiError('network', 0);
        return {
          programs: programs.map((p) => ProgramSummarySchema.parse(p)),
        };
      }),
      detail: vi.fn<ProgramsApi['detail']>(async (id) => {
        if (!server.online) throw new ApiError('network', 0);
        const program = programs.find((p) => p.id === id);
        if (!program) throw new ApiError('not_found', 404);
        return structuredClone(program);
      }),
    } satisfies ProgramsApi,
  };
  return server;
}
