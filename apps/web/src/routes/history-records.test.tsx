import type {
  LoadInput,
  PersonalRecord,
  PrType,
  ProgressResponse,
} from '@fitness/contract';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AN, clearDb } from '@/auth/testing';
import { BENCH, CATALOG, SQUAT } from '@/catalog/testing';
import { db } from '@/db/db';
import { ApiError } from '@/lib/errors';
import { openApp } from '@/test/open-app';
import { seedPastWorkout } from '@/test/past-workout';

beforeEach(async () => {
  await db.exercises.bulkPut(CATALOG.exercises);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await clearDb();
});

const signedInAn = {
  stored: { kind: 'session', user: AN },
  owner: AN,
} as const;

const BENCH_NAME = 'Barbell Bench Press - Medium Grip';
const SQUAT_NAME = 'Barbell Squat';

const uuid = (n: number) =>
  `00000000-0000-4000-a000-${String(n).padStart(12, '0')}`;

/** PR chuẩn từ server; `achievedAt` là ISO. */
function record(
  n: number,
  over: Partial<PersonalRecord> & Pick<PersonalRecord, 'type' | 'value'>,
): PersonalRecord {
  return {
    id: uuid(n),
    exerciseId: BENCH.id,
    loadInput: 'total',
    reps: 8,
    setLogId: uuid(100 + n),
    sessionId: uuid(200 + n),
    achievedAt: '2026-11-19T10:05:00.000Z',
    ...over,
  };
}

const rowsOf = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

const historyRows = () =>
  screen
    .queryAllByRole('list', { name: /^Week of/ })
    .flatMap((list) => within(list).getAllByRole('link'));

describe('History › lọc theo bài và khoảng ngày (UC20 bước 1)', () => {
  it('lọc theo bài: chọn ở sheet "Workouts with…", chip ghi tên bài, bỏ chip thì thấy lại mọi buổi', async () => {
    const user = userEvent.setup();
    await seedPastWorkout('2026-11-19T10:00:00.000Z', BENCH.id, [
      { weight: 80, reps: 8 },
    ]);
    await seedPastWorkout('2026-11-17T10:00:00.000Z', SQUAT.id, [
      { weight: 100, reps: 5 },
    ]);
    await openApp('/history', signedInAn);
    await waitFor(() => expect(historyRows()).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: 'Exercise' }));
    const sheet = await screen.findByRole('dialog', {
      name: 'Workouts with…',
    });
    // Chỉ liệt kê bài đã tập, kèm số buổi.
    expect(
      within(sheet)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([`${BENCH_NAME}1 workout`, `${SQUAT_NAME}1 workout`]);

    await user.type(
      within(sheet).getByRole('searchbox', { name: 'Find exercise' }),
      'squat',
    );
    expect(within(sheet).getAllByRole('listitem')).toHaveLength(1);
    await user.click(within(sheet).getByRole('button', { name: /Squat/ }));

    await waitFor(() => expect(historyRows()).toHaveLength(1));
    // Chip ghi tên bài đang lọc, thay nút "Exercise".
    expect(
      within(screen.getByRole('group', { name: 'Filters' })).getByText(
        SQUAT_NAME,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Exercise' }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Clear exercise filter' }),
    );
    await waitFor(() => expect(historyRows()).toHaveLength(2));
  });

  it('bài chưa từng tập: báo không có bài đó', async () => {
    const user = userEvent.setup();
    await seedPastWorkout('2026-11-19T10:00:00.000Z', BENCH.id, [
      { weight: 80, reps: 8 },
    ]);
    await openApp('/history', signedInAn);
    await waitFor(() => expect(historyRows()).toHaveLength(1));

    await user.click(screen.getByRole('button', { name: 'Exercise' }));
    const sheet = await screen.findByRole('dialog');
    await user.type(
      within(sheet).getByRole('searchbox', { name: 'Find exercise' }),
      'xyz',
    );
    expect(
      within(sheet).getByText('You haven’t logged an exercise called “xyz”.'),
    ).toBeInTheDocument();
  });

  it('khoảng ngày: 4 tuần, 3 tháng, tất cả; không buổi nào khớp thì báo và "Show all time" bỏ khoảng', async () => {
    const user = userEvent.setup();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 1, 12, 0));
    await seedPastWorkout('2026-11-20T10:00:00.000Z', BENCH.id, [
      { weight: 80, reps: 8 },
    ]);
    await seedPastWorkout('2026-09-15T10:00:00.000Z', BENCH.id, [
      { weight: 80, reps: 8 },
    ]);
    await seedPastWorkout('2026-06-01T10:00:00.000Z', SQUAT.id, [
      { weight: 100, reps: 5 },
    ]);
    await openApp('/history', signedInAn);
    await waitFor(() => expect(historyRows()).toHaveLength(3));
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: '3 months' }));
    await waitFor(() => expect(historyRows()).toHaveLength(2));
    expect(screen.getByRole('button', { name: '3 months' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: '4 weeks' }));
    await waitFor(() => expect(historyRows()).toHaveLength(1));

    // Bài chỉ tập hồi tháng 6: không có buổi nào trong 4 tuần.
    await user.click(screen.getByRole('button', { name: 'Exercise' }));
    await user.click(
      await screen.findByRole('button', { name: new RegExp(SQUAT_NAME) }),
    );
    expect(
      await screen.findByText(`No workouts with ${SQUAT_NAME} in this range.`),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show all time' }));
    await waitFor(() => expect(historyRows()).toHaveLength(1));
    // Bỏ khoảng ngày; bộ lọc theo bài vẫn giữ.
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      screen.getByRole('button', { name: 'Clear exercise filter' }),
    ).toBeInTheDocument();
  });
});

describe('History › PR tạm trên máy (UC17, offline)', () => {
  beforeEach(async () => {
    await seedPastWorkout('2026-11-05T10:00:00.000Z', BENCH.id, [
      { weight: 80, reps: 8 },
    ]);
    await seedPastWorkout('2026-11-12T10:00:00.000Z', BENCH.id, [
      { weight: 85, reps: 8 },
    ]);
  });

  it('buổi lập PR có pill "N PR" ở danh sách; buổi đầu tiên không có', async () => {
    await openApp('/history', signedInAn);
    await waitFor(() => expect(historyRows()).toHaveLength(2));
    // Mới nhất trước: e1RM và volume cùng vượt buổi trước.
    expect(historyRows()[0]).toHaveTextContent('2 PR');
    expect(historyRows()[1]).not.toHaveTextContent('PR');
  });

  it('chi tiết buổi: band "N PR" và set lập PR đảo nền kèm loại PR', async () => {
    const user = userEvent.setup();
    await openApp('/history', signedInAn);
    await waitFor(() => expect(historyRows()).toHaveLength(2));
    await user.click(historyRows()[0]);

    expect(await screen.findByText('2 PR')).toBeInTheDocument();
    expect(rowsOf(BENCH_NAME)).toEqual(['Set 185 × 8PR · e1RM 107.7 kg']);
  });
});

describe('History › PRs (UC20 bước 3, PR chuẩn trên server)', () => {
  const fetchRecords = (records: PersonalRecord[]) =>
    vi.fn(async () => ({ records }));

  it('kỷ lục mới nhất của từng bài, bấm vào mở màn bài đúng cách ghi tạ', async () => {
    const user = userEvent.setup();
    const app = await openApp('/history/prs', {
      ...signedInAn,
      fetchRecords: fetchRecords([
        record(1, { type: 'e1rm', value: 107.667 }),
        record(2, {
          type: 'session_volume',
          value: 1960,
          reps: null,
          achievedAt: '2026-11-19T10:05:00.000Z',
        }),
        record(3, {
          exerciseId: SQUAT.id,
          loadInput: 'per_side',
          type: 'e1rm',
          value: 140,
          reps: 5,
          achievedAt: '2026-11-12T10:05:00.000Z',
        }),
        record(4, {
          type: 'e1rm',
          value: 101.3,
          achievedAt: '2026-11-05T10:05:00.000Z',
        }),
      ]),
    });

    expect(
      await screen.findByText(/^Latest record per exercise/),
    ).toBeVisible();
    expect(rowsOf('Personal records')).toEqual([
      `${BENCH_NAME}Estimated 1RM · Nov 19107.7 kg`,
      `${SQUAT_NAME}Estimated 1RM · Nov 12140 kg`,
    ]);

    await user.click(
      screen.getByRole('link', { name: new RegExp(SQUAT_NAME) }),
    );
    await waitFor(() =>
      expect(app.router.state.location.pathname).toBe(
        `/history/exercises/${SQUAT.id}`,
      ),
    );
    expect(app.router.state.location.search).toBe('?load=per_side');
  });

  it('chưa có PR nào: báo trống và dẫn về Today', async () => {
    await openApp('/history/prs', {
      ...signedInAn,
      fetchRecords: fetchRecords([]),
    });
    expect(await screen.findByText('No records yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Today' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('offline: báo cần mạng; có mạng lại thì tự tải', async () => {
    let online = false;
    const fetch = vi.fn(async () => {
      if (!online) throw new ApiError('network', 0);
      return { records: [record(1, { type: 'e1rm', value: 107.667 })] };
    });
    const app = await openApp('/history/prs', {
      ...signedInAn,
      fetchRecords: fetch,
    });
    expect(
      await screen.findByText('Records need a connection'),
    ).toBeInTheDocument();

    online = true;
    app.reconnect();
    window.dispatchEvent(new Event('online'));
    expect(await screen.findByText(BENCH_NAME)).toBeInTheDocument();
    expect(screen.queryByText('Records need a connection')).toBeNull();
  });

  it('server lỗi: báo lỗi kèm nút thử lại', async () => {
    const user = userEvent.setup();
    const fetch = vi
      .fn<() => Promise<{ records: PersonalRecord[] }>>()
      .mockRejectedValueOnce(new ApiError('internal', 500))
      .mockResolvedValue({
        records: [record(1, { type: 'e1rm', value: 107.667 })],
      });
    await openApp('/history/prs', { ...signedInAn, fetchRecords: fetch });
    expect(
      await screen.findByText('Couldn’t load your records'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(BENCH_NAME)).toBeInTheDocument();
  });
});

describe('History › một bài (UC17 bước 3, UC20)', () => {
  const progressFor = (
    ...series: { loadInput: LoadInput; e1rmKg: number }[]
  ): ProgressResponse => ({
    today: '2026-11-19',
    weeks: [],
    months: [],
    e1rm: series.map((s, i) => ({
      exerciseId: BENCH.id,
      loadInput: s.loadInput,
      points: [
        {
          sessionId: uuid(300 + i),
          date: '2026-11-19',
          e1rmKg: s.e1rmKg,
          weightKg: 85,
          reps: 8,
        },
      ],
    })),
  });

  const open = (
    url: string,
    records: PersonalRecord[],
    progress: ProgressResponse,
  ) =>
    openApp(url, {
      ...signedInAn,
      fetchRecords: async (query) => ({
        records: records.filter(
          (r) =>
            (!query?.exerciseId || r.exerciseId === query.exerciseId) &&
            (!query?.type || r.type === query.type),
        ),
      }),
      fetchProgress: async () => progress,
    });

  beforeEach(async () => {
    await seedPastWorkout('2026-11-12T10:00:00.000Z', BENCH.id, [
      { weight: 80, reps: 8 },
      { weight: 80, reps: 7 },
    ]);
    await seedPastWorkout('2026-11-19T10:00:00.000Z', BENCH.id, [
      { weight: 85, reps: 8 },
    ]);
  });

  it('biểu đồ e1RM, kỷ lục mới nhất mỗi loại và các buổi của bài, mới nhất trước', async () => {
    await open(
      `/history/exercises/${BENCH.id}`,
      [
        record(1, { type: 'session_volume', value: 680, reps: null }),
        record(2, { type: 'e1rm', value: 107.667 }),
        record(3, {
          type: 'e1rm',
          value: 101.3,
          achievedAt: '2026-11-12T10:05:00.000Z',
        }),
      ],
      progressFor({ loadInput: 'total', e1rmKg: 107.667 }),
    );

    expect(
      await screen.findByRole('heading', { name: BENCH_NAME }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: /kg estimated 1RM/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('108').length).toBeGreaterThan(0);
    await waitFor(() =>
      expect(rowsOf('Records')).toEqual([
        'Estimated 1RMNov 19107.7 kg',
        'Best session volumeNov 19680 kg',
      ]),
    );
    expect(rowsOf('Every session')).toEqual([
      'Nov 19Workout85×8'.replace('Workout', 'Freestyle'),
      'Nov 12Freestyle80×8 · 7',
    ]);
    expect(
      screen.getByRole('link', { name: 'Exercise settings' }),
    ).toHaveAttribute('href', `/plans/exercises/${BENCH.id}`);
  });

  it('bài chưa có kỷ lục: báo chưa có', async () => {
    await open(
      `/history/exercises/${BENCH.id}`,
      [],
      progressFor({ loadInput: 'total', e1rmKg: 107.667 }),
    );
    expect(await screen.findByText('No records yet')).toBeInTheDocument();
  });

  it('offline: các buổi của bài vẫn hiện từ máy, biểu đồ và kỷ lục báo cần mạng', async () => {
    await openApp(`/history/exercises/${BENCH.id}`, signedInAn);
    expect(
      await screen.findByText('Records need a connection'),
    ).toBeInTheDocument();
    expect(rowsOf('Every session')).toHaveLength(2);
    expect(screen.queryByRole('heading', { name: 'Records' })).toBeNull();
  });

  it('bài ghi nhiều cách: mỗi cách một biểu đồ và bộ kỷ lục; ?load= chọn sẵn cách ghi', async () => {
    const user = userEvent.setup();
    await seedPastWorkout(
      '2026-11-20T10:00:00.000Z',
      BENCH.id,
      [{ weight: 30, reps: 10 }],
      { loadInput: 'per_dumbbell' },
    );
    await open(
      `/history/exercises/${BENCH.id}?load=total`,
      [
        record(1, { type: 'e1rm', value: 107.667 }),
        record(2, {
          loadInput: 'per_dumbbell',
          type: 'max_reps',
          value: 12,
          reps: 12,
        }),
      ],
      progressFor(
        { loadInput: 'total', e1rmKg: 107.667 },
        { loadInput: 'per_dumbbell', e1rmKg: 40 },
      ),
    );

    const group = await screen.findByRole('radiogroup', { name: 'Logged as' });
    expect(within(group).getByRole('radio', { name: 'total' })).toBeChecked();
    await waitFor(() =>
      expect(rowsOf('Records')).toEqual(['Estimated 1RMNov 19107.7 kg']),
    );

    await user.click(
      within(group).getByRole('radio', { name: 'per dumbbell' }),
    );
    expect(rowsOf('Records')).toEqual(['Most repsNov 1912 reps']);
    expect(screen.getAllByText('40').length).toBeGreaterThan(0);
  });

  it('id bài không có trên máy và chưa có buổi nào: báo không tìm thấy', async () => {
    await open(`/history/exercises/${uuid(999)}`, [], progressFor());
    expect(
      await screen.findByText("This exercise isn't on this device."),
    ).toBeInTheDocument();
  });

  it('PRs gỡ khỏi server: màn bài không còn kỷ lục đó (UC17 bước 4)', async () => {
    await open(
      `/history/exercises/${BENCH.id}`,
      [],
      progressFor({ loadInput: 'total', e1rmKg: 101.3 }),
    );
    expect(await screen.findByText('No records yet')).toBeInTheDocument();
    const types: PrType[] = ['e1rm', 'session_volume'];
    for (const type of types) {
      expect(screen.queryByText(`PR · ${type}`)).toBeNull();
    }
  });
});
