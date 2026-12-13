import type { Routine } from '@fitness/contract';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AN, clearDb } from '@/auth/testing';
import { BENCH, CATALOG, DUMBBELL_BENCH } from '@/catalog/testing';
import { db } from '@/db/db';
import { openApp } from '@/test/open-app';
import { openExercisePicker } from '@/test/open-picker';
import { seedPastWorkout } from '@/test/past-workout';
import {
  addExercise as addSessionExercise,
  finishSession,
  logSet,
  startFreestyle as startFreestyleSession,
  startRoutineDay,
} from '@/workout/session';
import { summaryPath } from '@/workout/summary';

const signedInAn = {
  stored: { kind: 'session', user: AN },
  owner: AN,
} as const;

const BENCH_NAME = 'Barbell Bench Press - Medium Grip';
const DUMBBELL_BENCH_NAME = DUMBBELL_BENCH.nameEn;

beforeEach(async () => {
  await db.exercises.bulkPut(CATALOG.exercises);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await clearDb();
});

type User = ReturnType<typeof userEvent.setup>;

async function startFreestyle(user: User) {
  await user.click(
    await screen.findByRole('button', { name: 'Start freestyle' }),
  );
  await screen.findByRole('heading', { name: 'Freestyle' });
}

async function addExercise(user: User, query: string, name: RegExp) {
  await openExercisePicker(user);
  await user.keyboard(query);
  await user.click(await screen.findByRole('button', { name }));
  await screen.findByRole('region', { name });
}

async function type(user: User, label: string, value: string) {
  const input = screen.getByRole('textbox', { name: label });
  await user.clear(input);
  await user.type(input, value);
}

/** Bấm Finish rồi xác nhận trong sheet. */
async function finishWorkout(user: User) {
  await user.click(screen.getByRole('button', { name: 'Exit workout' }));
  const dialog = await screen.findByRole('dialog', { name: 'Exit workout?' });
  await user.click(
    within(dialog).getByRole('button', { name: 'Finish workout' }),
  );
}

const text = (el: HTMLElement | null | undefined) =>
  el?.textContent?.replace(/\s+/g, ' ').trim();

describe('trang tóm tắt sau khi kết thúc buổi', () => {
  beforeEach(async () => {
    await seedPastWorkout('2026-11-19T10:00:00.000Z', BENCH.id, [
      { weight: 80, reps: 8 },
      { weight: 80, reps: 8 },
      { weight: 80, reps: 7 },
    ]);
  });

  it('kết thúc buổi offline có 1 PR: tóm tắt hiện số set, PR, "Saved on this device"; Back to home về Today', async () => {
    const user = userEvent.setup();
    await openApp('/', signedInAn);
    await startFreestyle(user);
    await addExercise(user, 'bench', /Barbell Bench Press - Medium Grip/);
    await type(user, 'Weight (total)', '85');
    await user.click(screen.getByRole('button', { name: 'Log set 1' }));
    await screen.findByRole('button', { name: 'Log set 2' });

    await finishWorkout(user);

    const summary = await screen.findByRole('region', {
      name: 'Workout summary',
    });
    expect(text(summary)).toContain('Freestyle · done');
    // Số lớn nằm ngay trước nhãn của nó.
    const stat = (label: string) =>
      within(summary).getByText(label).previousElementSibling?.textContent;
    expect(stat('working sets')).toBe('1');
    expect(stat('minutes')).toBe('0');
    const prs = screen.getByRole('list', { name: 'New PRs' });
    expect(within(prs).getAllByRole('listitem')).toHaveLength(1);
    expect(within(prs).getByText(`PR · ${BENCH_NAME}`)).toBeInTheDocument();
    expect(within(prs).getByText('85 × 8')).toBeInTheDocument();
    const sync = screen
      .getByText('Saved on this device')
      .closest('[role=status]');
    expect(text(sync as HTMLElement)).toContain('1 set will sync');
    const done = screen.getByRole('list', {
      name: 'Exercises in this session',
    });
    expect(within(done).getByText(BENCH_NAME)).toBeInTheDocument();
    expect(within(done).getByText('85×8')).toBeInTheDocument();
    expect(within(done).queryByText(/Skipped/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Back to home' }));
    expect(
      await screen.findByRole('button', { name: 'Start freestyle' }),
    ).toBeInTheDocument();
  });

  it('buổi không lập PR nào: ẩn khối PR', async () => {
    const id = await startFreestyleSession();
    const bench = await addSessionExercise(id, BENCH);
    await logSet(bench, { weight: 70, reps: 8 }, 0);
    await finishSession(id);

    await openApp(summaryPath(id), signedInAn);

    await screen.findByRole('region', { name: 'Workout summary' });
    expect(
      screen.queryByRole('list', { name: 'New PRs' }),
    ).not.toBeInTheDocument();
  });

  it('một bài lập PR nhiều lần cùng loại: chỉ hiện PR lớn nhất', async () => {
    const id = await startFreestyleSession();
    const bench = await addSessionExercise(id, BENCH);
    await logSet(bench, { weight: 85, reps: 8 }, 1);
    await logSet(bench, { weight: 90, reps: 8 }, 0);
    await finishSession(id);

    await openApp(summaryPath(id), signedInAn);

    const prs = await screen.findByRole('list', { name: 'New PRs' });
    expect(within(prs).getAllByRole('listitem')).toHaveLength(1);
    expect(within(prs).getByText('90 × 8')).toBeInTheDocument();
  });

  it('chỉ so với các buổi trước nó: buổi tập sau đó không làm mất PR khi mở lại tóm tắt', async () => {
    const id = await startFreestyleSession();
    const bench = await addSessionExercise(id, BENCH);
    await logSet(bench, { weight: 85, reps: 8 }, 0);
    await finishSession(id);
    // Một buổi sau đó tập nặng hơn.
    await seedPastWorkout('2999-01-01T10:00:00.000Z', BENCH.id, [
      { weight: 120, reps: 8 },
    ]);

    await openApp(summaryPath(id), signedInAn);

    const prs = await screen.findByRole('list', { name: 'New PRs' });
    expect(within(prs).getByText('85 × 8')).toBeInTheDocument();
  });

  it('đang online: hộp đồng bộ báo đang đẩy rồi tự đổi sang "Synced" khi outbox hết', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const id = await startFreestyleSession();
    const bench = await addSessionExercise(id, BENCH);
    await logSet(bench, { weight: 85, reps: 8 }, 0);
    await finishSession(id);
    let release = () => {};
    const pushed = new Promise<void>((resolve) => (release = resolve));

    await openApp(summaryPath(id), { ...signedInAn, pushEvents: () => pushed });

    expect(await screen.findByText('Syncing 1 set…')).toBeInTheDocument();
    release();
    expect(await screen.findByText('Synced')).toBeInTheDocument();
    expect(await db.outbox.count()).toBe(0);
  });

  it('buổi theo ngày tập: mở lại tóm tắt vẫn đủ; set bỏ qua tính theo target, bài chưa tập hiện "Skipped"', async () => {
    const day = 'd0000000-0000-4000-8000-000000000001';
    const routine: Routine = {
      id: 'a0000000-0000-4000-8000-000000000001',
      name: 'PPL',
      source: 'manual',
      programId: null,
      isActive: true,
      createdAt: '2026-11-01T00:00:00.000Z',
      days: [
        {
          id: day,
          name: 'Push',
          position: 0,
          exercises: [BENCH, DUMBBELL_BENCH].map((e, position) => ({
            id: `b000000${position}-0000-4000-8000-000000000001`,
            exerciseId: e.id,
            position,
            targetSets: 4,
            repMin: 6,
            repMax: 8,
            restSeconds: 90,
            supersetGroup: null,
            targetDurationMinS: null,
            targetDurationMaxS: null,
            initialWeightKg: null,
            warmupEnabled: null,
          })),
        },
      ],
    };
    await db.routines.put(routine);
    const id = await startRoutineDay(day);
    const [bench] = await db.sessionExercises
      .where('sessionId')
      .equals(id)
      .sortBy('position');
    await logSet(bench.id, { weight: 60, reps: 8 }, 3);
    await logSet(bench.id, { weight: 60, reps: 7 }, 2);
    await finishSession(id);

    // Mở app mới ở địa chỉ tóm tắt (như khôi phục tab sau khi đóng).
    await openApp(summaryPath(id), signedInAn);

    const summary = await screen.findByRole('region', {
      name: 'Workout summary',
    });
    expect(text(summary)).toContain('Push · done');
    const done = screen.getByRole('list', {
      name: 'Exercises in this session',
    });
    const rows = within(done).getAllByRole('listitem');
    expect(rows.map((r) => text(r))).toEqual([
      `${BENCH_NAME}60×8 · 60×7Skipped 2 sets`,
      `${DUMBBELL_BENCH_NAME}Skipped`,
    ]);
  });

  it('địa chỉ tóm tắt của buổi không có trên máy: về Today', async () => {
    await openApp(summaryPath(crypto.randomUUID()), signedInAn);
    expect(
      await screen.findByRole('button', { name: 'Start freestyle' }),
    ).toBeInTheDocument();
  });
});
