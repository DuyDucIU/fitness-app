import { describe, expect, it } from 'vitest';
import {
  type BuildRecordsRow,
  buildRecords,
  e1rm,
  newRecords,
  type NewRecordsInput,
} from './records';

/** Bench (tạ đòn, ghi tổng): buổi trước 80 × 8, 80 × 8, 80 × 7. */
function input(extra: Partial<NewRecordsInput> = {}): NewRecordsInput {
  return {
    metric: 'weight_reps',
    loadInput: 'total',
    history: [
      {
        loadInput: 'total',
        sets: [
          { weight: 80, reps: 8 },
          { weight: 80, reps: 8 },
          { weight: 80, reps: 7 },
        ],
      },
    ],
    earlier: [],
    set: { weight: 80, reps: 8 },
    ...extra,
  };
}

const types = (i: NewRecordsInput) => newRecords(i).map((r) => r.type);

describe('e1rm — Epley', () => {
  it('Given 100 kg × 5, Then e1RM = 100 × (1 + 5/30)', () => {
    expect(e1rm(100, 5)).toBeCloseTo(116.667, 3);
  });
});

describe('newRecords — e1RM (tạ × reps)', () => {
  it('Given set vượt e1RM cũ, When ghi xong, Then có PR e1RM với giá trị mới', () => {
    expect(newRecords(input({ set: { weight: 85, reps: 8 } }))).toEqual([
      { type: 'e1rm', value: e1rm(85, 8), reps: 8 },
    ]);
  });

  it('Given set bằng e1RM cũ, When ghi xong, Then không có PR', () => {
    expect(newRecords(input())).toEqual([]);
  });

  it('Given 80 × 6 có e1RM bằng đúng kỷ lục 72 × 10 (cùng 96), Then không có PR', () => {
    expect(
      types(
        input({
          history: [{ loadInput: 'total', sets: [{ weight: 72, reps: 10 }] }],
          set: { weight: 80, reps: 6 },
        }),
      ),
    ).toEqual([]);
  });

  it('Given set trước trong buổi đã vượt kỷ lục, When set sau thấp hơn set đó, Then không có PR', () => {
    expect(
      types(
        input({
          earlier: [{ weight: 90, reps: 8 }],
          set: { weight: 85, reps: 8 },
        }),
      ),
    ).not.toContain('e1rm');
  });

  it('Given lịch sử ghi theo quy ước khác (mỗi bên), When ghi tổng, Then không so với lịch sử đó', () => {
    expect(
      newRecords(
        input({
          history: [
            { loadInput: 'per_side', sets: [{ weight: 30, reps: 8 }] },
            {
              loadInput: 'total',
              sets: [
                { weight: 80, reps: 8 },
                { weight: 80, reps: 8 },
              ],
            },
          ],
          set: { weight: 82.5, reps: 8 },
        }),
      ).map((r) => r.type),
    ).toEqual(['e1rm']);
    expect(
      newRecords(
        input({
          history: [{ loadInput: 'total', sets: [{ weight: 30, reps: 8 }] }],
          loadInput: 'per_side',
          set: { weight: 35, reps: 8 },
        }),
      ),
    ).toEqual([]);
  });
});

describe('newRecords — e1RM chỉ tính cho set ≤ 12 reps', () => {
  it('Given set 60 × 22 có e1RM 104 vượt kỷ lục, When ghi xong, Then không có PR e1RM vì quá 12 reps', () => {
    expect(types(input({ set: { weight: 60, reps: 22 } }))).not.toContain(
      'e1rm',
    );
  });

  it('Given set đúng 12 reps vượt e1RM cũ, Then vẫn có PR e1RM', () => {
    expect(types(input({ set: { weight: 75, reps: 12 } }))).toEqual(['e1rm']);
  });

  it('Given lịch sử có set 70 × 20 (e1RM 116,7), When ghi 85 × 8 (107,7), Then set quá 12 reps không làm mốc nên vẫn có PR', () => {
    expect(
      types(
        input({
          history: [
            {
              loadInput: 'total',
              sets: [
                { weight: 80, reps: 8 },
                { weight: 80, reps: 8 },
                { weight: 70, reps: 20 },
              ],
            },
          ],
          set: { weight: 85, reps: 8 },
        }),
      ),
    ).toEqual(['e1rm']);
  });
});

describe('newRecords — lần đầu tập bài', () => {
  it('Given chưa có buổi nào của bài, When ghi set, Then không có PR', () => {
    expect(newRecords(input({ history: [] }))).toEqual([]);
  });

  it('Given chưa có buổi nào, When set 2 trong buổi đầu vượt set 1, Then vẫn không có PR', () => {
    expect(
      newRecords(
        input({
          history: [],
          earlier: [{ weight: 60, reps: 8 }],
          set: { weight: 70, reps: 8 },
        }),
      ),
    ).toEqual([]);
  });

  it('Given buổi trước không có set nào đủ số, Then coi như chưa có lịch sử', () => {
    expect(
      newRecords(
        input({
          history: [{ loadInput: 'total', sets: [{ weight: 80, reps: null }] }],
        }),
      ),
    ).toEqual([]);
  });
});

describe('newRecords — session_volume', () => {
  it('Given tổng tạ × reps trong buổi vượt buổi cao nhất trước đó (1840), When set đẩy tổng qua kỷ lục, Then có PR session_volume với tổng mới', () => {
    expect(
      newRecords(
        input({
          earlier: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
          set: { weight: 80, reps: 8 },
        }),
      ),
    ).toEqual([{ type: 'session_volume', value: 1920, reps: null }]);
  });

  it('Given tổng đã vượt kỷ lục ở set trước, When ghi thêm set, Then không báo lại', () => {
    expect(
      types(
        input({
          earlier: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
          set: { weight: 60, reps: 8 },
        }),
      ),
    ).toEqual([]);
  });

  it('Given một set vừa vượt e1RM vừa đẩy tổng qua kỷ lục, Then có cả hai, PR theo set đứng trước', () => {
    expect(
      types(
        input({
          earlier: [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 8 },
          ],
          set: { weight: 85, reps: 8 },
        }),
      ),
    ).toEqual(['e1rm', 'session_volume']);
  });
});

describe('newRecords — bài chỉ reps', () => {
  const pushups = (extra: Partial<NewRecordsInput>) =>
    input({
      metric: 'reps',
      loadInput: 'added_weight',
      history: [
        {
          loadInput: 'added_weight',
          sets: [
            { weight: null, reps: 15 },
            { weight: null, reps: 12 },
          ],
        },
      ],
      ...extra,
    });

  it('Given set nhiều reps hơn mọi set trước, Then có PR max_reps', () => {
    expect(newRecords(pushups({ set: { weight: null, reps: 16 } }))).toEqual([
      { type: 'max_reps', value: 16, reps: 16 },
    ]);
  });

  it('Given set bằng số reps cao nhất, Then không có PR max_reps', () => {
    expect(types(pushups({ set: { weight: null, reps: 15 } }))).toEqual([]);
  });

  it('Given tổng reps trong buổi vượt buổi cao nhất (27), Then có PR session_volume tính bằng reps', () => {
    expect(
      newRecords(
        pushups({
          earlier: [{ weight: null, reps: 14 }],
          set: { weight: null, reps: 14 },
        }),
      ),
    ).toEqual([{ type: 'session_volume', value: 28, reps: null }]);
  });
});

describe('newRecords — tạ đeo thêm (weight_at_reps)', () => {
  const pullups = (extra: Partial<NewRecordsInput>) =>
    input({
      metric: 'reps',
      loadInput: 'added_weight',
      history: [
        {
          loadInput: 'added_weight',
          sets: [
            { weight: 10, reps: 8 },
            { weight: 0, reps: 12 },
          ],
        },
      ],
      ...extra,
    });

  it('Given tạ đeo thêm nặng hơn mọi set trước có ít nhất N reps, Then có PR weight_at_reps cho N', () => {
    expect(newRecords(pullups({ set: { weight: 12.5, reps: 5 } }))).toEqual([
      { type: 'weight_at_reps', value: 12.5, reps: 5 },
    ]);
  });

  it('Given tạ bằng mức nặng nhất ở ≥ N reps, Then không có PR', () => {
    expect(types(pullups({ set: { weight: 10, reps: 6 } }))).toEqual([]);
  });

  it('Given lịch sử chỉ có set đeo tạ, When set BW đầu tiên, Then chưa có set BW nào để vượt nên không có max_reps', () => {
    expect(
      types(
        pullups({
          history: [
            { loadInput: 'added_weight', sets: [{ weight: 10, reps: 8 }] },
          ],
          set: { weight: 0, reps: 5 },
        }),
      ),
    ).toEqual([]);
  });

  it('Given set BW (0 kg) nhiều reps hơn mọi set BW trước, Then là max_reps, không so với set có tạ', () => {
    expect(types(pullups({ set: { weight: 0, reps: 13 } }))).toEqual([
      'max_reps',
    ]);
  });
});

describe('newRecords — bài bấm giờ, quãng đường', () => {
  it('Given bài bấm giờ, Then chưa có loại PR', () => {
    expect(
      newRecords(
        input({ metric: 'duration', set: { weight: null, reps: null } }),
      ),
    ).toEqual([]);
  });
});

describe('buildRecords — tính lại PR của một bài từ mọi buổi (server, UC17 bước 4)', () => {
  const set = (
    id: string,
    weight: number | null,
    reps: number,
    completedAt: string,
    setIndex = 0,
  ) => ({ id, weight, reps, completedAt, setIndex });
  const bench = (
    sessionId: string,
    startedAt: string,
    sets: ReturnType<typeof set>[],
    loadInput: BuildRecordsRow['loadInput'] = 'total',
  ): BuildRecordsRow => ({ sessionId, startedAt, loadInput, sets });

  const s1 = bench('s1', '2026-11-01T10:00:00Z', [
    set('a1', 80, 8, '2026-11-01T10:05:00Z'),
    set('a2', 80, 8, '2026-11-01T10:10:00Z', 1),
  ]);

  it('Given chỉ một buổi, When tính lại, Then không có PR (chưa có gì để vượt)', () => {
    expect(buildRecords({ metric: 'weight_reps', rows: [s1] })).toEqual([]);
  });

  it('Given buổi sau vượt buổi trước, Then PR gắn với đúng set, buổi và giờ ghi set', () => {
    const s2 = bench('s2', '2026-11-08T10:00:00Z', [
      set('b1', 85, 8, '2026-11-08T10:05:00Z'),
    ]);
    expect(buildRecords({ metric: 'weight_reps', rows: [s1, s2] })).toEqual([
      {
        setId: 'b1',
        sessionId: 's2',
        loadInput: 'total',
        type: 'e1rm',
        value: e1rm(85, 8),
        reps: 8,
        achievedAt: '2026-11-08T10:05:00Z',
      },
    ]);
  });

  it('Given set của buổi sau bị sửa xuống thấp, When tính lại, Then PR không còn', () => {
    const edited = bench('s2', '2026-11-08T10:00:00Z', [
      set('b1', 75, 8, '2026-11-08T10:05:00Z'),
    ]);
    expect(buildRecords({ metric: 'weight_reps', rows: [s1, edited] })).toEqual(
      [],
    );
  });

  it('Given thứ tự hàng đầu vào bị xáo, Then kết quả không đổi', () => {
    const s2 = bench('s2', '2026-11-08T10:00:00Z', [
      set('b1', 85, 8, '2026-11-08T10:05:00Z'),
    ]);
    expect(buildRecords({ metric: 'weight_reps', rows: [s2, s1] })).toEqual(
      buildRecords({ metric: 'weight_reps', rows: [s1, s2] }),
    );
  });

  it('Given buổi trước ghi quy ước khác, Then không so với nhau (D15)', () => {
    const other = bench(
      's2',
      '2026-11-08T10:00:00Z',
      [set('b1', 100, 8, '2026-11-08T10:05:00Z')],
      'per_dumbbell',
    );
    expect(buildRecords({ metric: 'weight_reps', rows: [s1, other] })).toEqual(
      [],
    );
  });

  it('Given hai buổi bắt đầu cùng lúc, Then không buổi nào là lịch sử của buổi kia', () => {
    const a = bench('sa', '2026-11-01T10:00:00Z', [
      set('x1', 90, 8, '2026-11-01T10:05:00Z'),
    ]);
    expect(buildRecords({ metric: 'weight_reps', rows: [s1, a] })).toEqual([]);
  });

  it('Given bài thêm hai lần trong buổi cùng quy ước, Then set lần sau so với set lần trước (không lập e1RM, volume gộp cả hai lần)', () => {
    const s2 = [
      bench('s2', '2026-11-08T10:00:00Z', [
        set('b1', 90, 8, '2026-11-08T10:05:00Z'),
      ]),
      bench('s2', '2026-11-08T10:00:00Z', [
        set('b2', 85, 8, '2026-11-08T10:20:00Z'),
      ]),
    ];
    const found = buildRecords({
      metric: 'weight_reps',
      rows: [s1, ...s2],
    });
    expect(found.map((r) => [r.setId, r.type])).toEqual([
      ['b1', 'e1rm'],
      ['b2', 'session_volume'],
    ]);
  });

  it('Given tổng volume vượt buổi cao nhất, Then có PR session_volume ở set đẩy qua mốc', () => {
    const s2 = bench('s2', '2026-11-08T10:00:00Z', [
      set('b1', 80, 8, '2026-11-08T10:05:00Z'),
      set('b2', 80, 8, '2026-11-08T10:10:00Z', 1),
      set('b3', 80, 1, '2026-11-08T10:15:00Z', 2),
    ]);
    expect(
      buildRecords({ metric: 'weight_reps', rows: [s1, s2] }).map((r) => [
        r.setId,
        r.type,
        r.value,
        r.reps,
      ]),
    ).toEqual([['b3', 'session_volume', 1360, null]]);
  });
});
