import { describe, expect, it } from 'vitest';
import { RecordsQuerySchema, RecordsResponseSchema } from './index';

const BENCH = '00000000-0000-4000-8000-000000000002';
const SESSION = '00000000-0000-4000-8000-000000000003';
const SET = '00000000-0000-4000-8000-000000000004';

const record = {
  id: '00000000-0000-4000-8000-000000000005',
  exerciseId: BENCH,
  loadInput: 'total',
  type: 'e1rm',
  reps: 8,
  value: 107.67,
  setLogId: SET,
  sessionId: SESSION,
  achievedAt: '2026-11-08T10:05:00.000Z',
};

describe('Records (UC20 bước 3)', () => {
  it('nhận danh sách PR, với session_volume không có reps', () => {
    const volume = { ...record, type: 'session_volume', reps: null };
    const body = { records: [record, volume] };
    expect(RecordsResponseSchema.parse(body)).toEqual(body);
  });

  it('từ chối loại PR lạ', () => {
    expect(
      RecordsResponseSchema.safeParse({
        records: [{ ...record, type: 'most_sets' }],
      }).success,
    ).toBe(false);
  });

  it('lọc theo bài và theo loại; cả hai đều tuỳ chọn', () => {
    expect(RecordsQuerySchema.parse({})).toEqual({});
    expect(
      RecordsQuerySchema.parse({ exerciseId: BENCH, type: 'max_reps' }),
    ).toEqual({ exerciseId: BENCH, type: 'max_reps' });
  });

  it('từ chối id bài không phải UUID hay loại lạ', () => {
    expect(RecordsQuerySchema.safeParse({ exerciseId: 'bench' }).success).toBe(
      false,
    );
    expect(RecordsQuerySchema.safeParse({ type: 'x' }).success).toBe(false);
  });
});
