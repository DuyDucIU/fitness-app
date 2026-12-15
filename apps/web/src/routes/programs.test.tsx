import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { AN, clearDb } from '@/auth/testing';
import { BENCH, CATALOG, SQUAT } from '@/catalog/testing';
import { fakeProgramsServer, FULL_BODY } from '@/programs/testing';
import { fakeRoutinesServer } from '@/routines/testing';
import { openApp } from '@/test/open-app';

afterEach(clearDb);

const signedInAn = {
  stored: { kind: 'session', user: AN },
  owner: AN,
} as const;

/** Mở app với server program/routine giả; `net.online = false` như mất mạng. */
function open(url: string) {
  const net = { online: true };
  const programs = fakeProgramsServer([FULL_BODY]);
  const routines = fakeRoutinesServer([], [FULL_BODY]);
  return {
    net,
    programs,
    routines,
    app: openApp(url, {
      ...signedInAn,
      fetchCatalog: async () => CATALOG,
      routinesApi: routines.api,
      programsApi: programs.api,
      online: () => net.online,
    }),
  };
}

describe('chọn program (UC24)', () => {
  it('Plans chưa có routine → Browse programs → danh sách hiện tên, số buổi/tuần, số ngày, số bài, cấp độ và dụng cụ', async () => {
    const user = userEvent.setup();
    const { app } = open('/plans');
    await app;

    await user.click(
      await screen.findByRole('link', { name: 'Browse programs' }),
    );

    const card = await screen.findByRole('region', {
      name: 'Full body, 3 days a week',
    });
    expect(within(card).getByText('3×/WK')).toBeVisible();
    expect(within(card).getByText('2')).toBeVisible(); // ngày
    expect(within(card).getByText('workouts, A/B')).toBeVisible();
    expect(within(card).getByText('Beginner · Gym')).toBeVisible();
  });

  it('xem chi tiết: từng ngày kèm bài (tên theo catalog) và số set × rep range', async () => {
    const user = userEvent.setup();
    const { app } = open('/plans/programs');
    await app;

    await user.click(await screen.findByRole('link', { name: /See the days/ }));

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Full body, 3 days a week',
      }),
    ).toBeVisible();
    const dayA = screen.getByRole('heading', { name: 'Full body A' })
      .parentElement as HTMLElement;
    // Catalog trên máy nạp bất đồng bộ: tên hiện sau "…".
    expect(await within(dayA).findByText(SQUAT.nameEn)).toBeVisible();
    expect(within(dayA).getByText('3 × 5–8')).toBeVisible();
    expect(within(dayA).getByText(BENCH.nameEn)).toBeVisible();
    expect(within(dayA).getByText('4 × 6–10')).toBeVisible();
    expect(screen.queryByText(/Starting weights/)).not.toBeInTheDocument();
  });

  it('Use this program: tạo routine từ program (đang dùng), sang routine đó và báo đã chép; Plans hiện nó là routine đang dùng', async () => {
    const user = userEvent.setup();
    const { app, routines } = open('/plans/programs/full-body-3day');
    await app;

    await user.click(
      await screen.findByRole('button', { name: 'Use this program' }),
    );

    expect(routines.api.createFromProgram).toHaveBeenCalledWith(
      'full-body-3day',
      { locale: 'en' },
    );
    expect(await screen.findByText(/Copied\. It’s yours now/)).toBeVisible();
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Full body, 3 days a week',
      }),
    ).toBeVisible();
    await waitFor(() =>
      expect(routines.routines[0]).toMatchObject({
        source: 'program',
        programId: 'full-body-3day',
        isActive: true,
      }),
    );

    await user.click(await screen.findByRole('link', { name: 'Back' }));
    const active = await screen.findByRole('region', {
      name: 'Active routine',
    });
    expect(
      within(active).getByText('Full body, 3 days a week · active'),
    ).toBeVisible();
    expect(
      within(active).getByRole('link', { name: /^Full body A/ }),
    ).toBeVisible();
    expect(
      within(active).getByRole('link', { name: /^Full body B/ }),
    ).toBeVisible();
  });

  it('chọn lần nữa khi đã có routine: routine cũ thôi dùng, vẫn còn trong Plans', async () => {
    const user = userEvent.setup();
    const { app, routines } = open('/plans/programs/full-body-3day');
    await routines.api.create({
      name: 'Mine',
      isActive: true,
      days: [{ name: 'Day 1' }],
    });
    await app;

    await user.click(
      await screen.findByRole('button', { name: 'Use this program' }),
    );
    await screen.findByText(/Copied\. It’s yours now/);
    await user.click(await screen.findByRole('link', { name: 'Back' }));

    expect(
      await screen.findByText('Full body, 3 days a week · active'),
    ).toBeVisible();
    const others = screen.getByRole('heading', { name: 'Other routines' })
      .nextElementSibling as HTMLElement;
    expect(within(others).getByText('Mine')).toBeVisible();
  });
});

describe('routine chép từ program', () => {
  it('khi chọn program khác, routine từ program cũ nằm ở Other routines và ghi rõ chép từ program', async () => {
    const user = userEvent.setup();
    const { app } = open('/plans/programs/full-body-3day');
    await app;
    await user.click(
      await screen.findByRole('button', { name: 'Use this program' }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Use this program' }),
      ).not.toBeInTheDocument(),
    );
    await user.click(await screen.findByRole('link', { name: 'Back' }));
    await user.click(
      await screen.findByRole('link', { name: 'Browse programs' }),
    );
    await user.click(await screen.findByRole('link', { name: /See the days/ }));
    await user.click(
      await screen.findByRole('button', { name: 'Use this program' }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Use this program' }),
      ).not.toBeInTheDocument(),
    );
    await user.click(await screen.findByRole('link', { name: 'Back' }));

    const others = (
      await screen.findByRole('heading', { name: 'Other routines' })
    ).nextElementSibling as HTMLElement;
    expect(within(others).getByText('2 days · from a program')).toBeVisible();
  });
});

describe('program cần mạng (ADR 0002)', () => {
  it('offline: danh sách báo không tải được, có Try again; có mạng lại thì tải được', async () => {
    const user = userEvent.setup();
    const { app, programs } = open('/plans/programs');
    programs.online = false;
    await app;

    expect(await screen.findByText('Programs didn’t load')).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Write my own instead' }),
    ).toBeVisible();

    programs.online = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('region', { name: 'Full body, 3 days a week' }),
    ).toBeVisible();
  });

  it('chọn khi mất mạng: báo cần có mạng, không tạo routine, ở lại màn chi tiết', async () => {
    const user = userEvent.setup();
    const { app, net, routines } = open('/plans/programs/full-body-3day');
    await app;
    net.online = false;

    await user.click(
      await screen.findByRole('button', { name: 'Use this program' }),
    );

    expect(await screen.findByText(/needs a connection/)).toBeVisible();
    expect(routines.api.createFromProgram).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: 'Use this program' }),
    ).toBeEnabled();
  });
});
