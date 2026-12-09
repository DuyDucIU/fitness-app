import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  type PersonalRecord,
  type RecordsQuery,
  RecordsResponseSchema,
  type SyncEvent,
} from '@fitness/contract';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import type { AuthContext } from '../src/auth/auth.types';
import { JOSE, JwtVerifierService } from '../src/auth/jwt-verifier.service';
import { PrismaService } from '../src/prisma/prisma.service';

const DAY = 24 * 3_600_000;
const BASE = Date.parse('2026-01-05T10:00:00.000Z');
const at = (days: number, minutes = 0) =>
  new Date(BASE + days * DAY + minutes * 60_000).toISOString();

type Event<E extends SyncEvent['entity']> = Extract<SyncEvent, { entity: E }>;

/** Bản sao của sự kiện với vài trường của bản ghi bị sửa (như user sửa rồi outbox đẩy lại). */
function patch<E extends SyncEvent>(
  event: E,
  change: Partial<E['payload']>,
): E {
  return { ...event, payload: { ...event.payload, ...change } };
}

/**
 * Records (UC17 bước 4, UC20 bước 3) qua HTTP với PostgreSQL thật. Dữ liệu ghi qua
 * POST /v1/sync/push như app thật. Token giả: chuỗi token chính là `sub`.
 */
describe('/v1/records (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const run = `e2e-records-${Date.now()}`;
  let n = 0;
  const newUser = () => `${run}-${n++}`;
  let benchId: string;
  let squatId: string;
  let plankId: string;

  const http = () => request(app.getHttpServer() as App);
  const push = (sub: string, events: SyncEvent[]) =>
    http()
      .post('/v1/sync/push')
      .set('Authorization', `Bearer ${sub}`)
      .send({ events })
      .expect(200);
  const records = async (
    sub: string,
    query: RecordsQuery = {},
  ): Promise<PersonalRecord[]> =>
    RecordsResponseSchema.parse(
      (
        await http()
          .get('/v1/records')
          .query(query)
          .set('Authorization', `Bearer ${sub}`)
          .expect(200)
      ).body,
    ).records;
  const summary = (list: PersonalRecord[]) =>
    list.map((r) => [r.type, r.reps, Math.round(r.value * 100) / 100]);

  interface Built {
    session: Event<'workout_sessions'>;
    row: Event<'session_exercises'>;
    sets: Event<'set_logs'>[];
    events: SyncEvent[];
  }

  /** Buổi bắt đầu ngày `day`, kết thúc một giờ sau (`ended: false` thì còn mở). */
  function workout(
    day: number,
    sets: [number | null, number][],
    over: {
      exerciseId?: string;
      loadInput?: 'total' | 'per_dumbbell';
      ended?: boolean;
      unit?: 'kg' | 'lb';
    } = {},
  ): Built {
    const sessionId = randomUUID();
    const rowId = randomUUID();
    const session: Event<'workout_sessions'> = {
      entity: 'workout_sessions',
      op: 'upsert',
      payload: {
        id: sessionId,
        routineDayId: null,
        startedAt: at(day),
        endedAt: over.ended === false ? null : at(day, 60),
        notes: null,
        deletedAt: null,
      },
    };
    const row: Event<'session_exercises'> = {
      entity: 'session_exercises',
      op: 'upsert',
      payload: {
        id: rowId,
        sessionId,
        exerciseId: over.exerciseId ?? benchId,
        routineExerciseId: null,
        loadInput: over.loadInput ?? 'total',
        position: 0,
        supersetGroup: null,
        deletedAt: null,
      },
    };
    const setEvents = sets.map(
      ([weightValue, reps], setIndex): Event<'set_logs'> => ({
        entity: 'set_logs',
        op: 'upsert',
        payload: {
          id: randomUUID(),
          sessionExerciseId: rowId,
          setIndex,
          setType: 'working',
          weightValue,
          inputUnit: weightValue === null ? null : (over.unit ?? 'kg'),
          reps,
          durationS: null,
          distanceM: null,
          rpe: null,
          completedAt: at(day, 5 + setIndex),
          deletedAt: null,
        },
      }),
    );
    return {
      session,
      row,
      sets: setEvents,
      events: [session, row, ...setEvents],
    };
  }

  const e1rm = (w: number, r: number) => w * (1 + r / 30);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(JOSE)
      .useValue({})
      .overrideProvider(JwtVerifierService)
      .useValue({
        verify: (token: string): Promise<AuthContext> =>
          Promise.resolve({
            sub: token,
            email: `${token}@example.com`,
            provider: 'email',
          }),
      })
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app, { swagger: false, corsOrigins: [] });
    await app.init();
    prisma = app.get(PrismaService);

    const make = async (
      nameEn: string,
      metricType: 'weight_reps' | 'duration',
    ) =>
      (
        await prisma.exercise.create({
          data: {
            nameEn,
            metricType,
            source: 'curated',
            sourceRef: `${run}-${nameEn}`,
          },
        })
      ).id;
    benchId = await make('E2E Records Bench', 'weight_reps');
    squatId = await make('E2E Records Squat', 'weight_reps');
    plankId = await make('E2E Records Plank', 'duration');
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { authSubject: { startsWith: run } },
    });
    await prisma.exercise.deleteMany({
      where: { id: { in: [benchId, squatId, plankId] } },
    });
    await app.close();
  });

  it('không có token: 401', async () => {
    await http().get('/v1/records').expect(401);
  });

  it('chưa có buổi nào: danh sách rỗng', async () => {
    expect(await records(newUser())).toEqual([]);
  });

  it('buổi đầu tiên chưa có gì để vượt: không có PR', async () => {
    const sub = newUser();
    await push(sub, workout(0, [[80, 8]]).events);
    expect(await records(sub)).toEqual([]);
  });

  it('buổi sau vượt buổi trước: PR e1RM gắn với đúng set và buổi, giá trị bằng kg', async () => {
    const sub = newUser();
    const first = workout(0, [[80, 8]]);
    const second = workout(7, [[85, 8]]);
    await push(sub, [...first.events, ...second.events]);
    const list = await records(sub, { type: 'e1rm' });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      exerciseId: benchId,
      loadInput: 'total',
      type: 'e1rm',
      reps: 8,
      setLogId: second.sets[0].payload.id,
      sessionId: second.session.payload.id,
      achievedAt: second.sets[0].payload.completedAt,
    });
    expect(list[0].value).toBeCloseTo(e1rm(85, 8), 6);
  });

  it('sửa set xuống thấp sau khi đã đồng bộ: PR bị gỡ', async () => {
    const sub = newUser();
    const first = workout(0, [[80, 8]]);
    const second = workout(7, [[85, 8]]);
    await push(sub, [...first.events, ...second.events]);
    expect(await records(sub)).not.toHaveLength(0);

    await push(sub, [patch(second.sets[0], { weightValue: 75 })]);
    expect(await records(sub)).toEqual([]);
  });

  it('xoá set (tombstone) lập PR: PR bị gỡ', async () => {
    const sub = newUser();
    const first = workout(0, [[80, 8]]);
    const second = workout(7, [[85, 8]]);
    await push(sub, [...first.events, ...second.events]);

    await push(sub, [patch(second.sets[0], { deletedAt: at(8) })]);
    expect(await records(sub)).toEqual([]);
  });

  it('xoá cả buổi lập PR gỡ PR; hoàn tác thì PR trở lại', async () => {
    const sub = newUser();
    const first = workout(0, [[80, 8]]);
    const second = workout(7, [[85, 8]]);
    await push(sub, [...first.events, ...second.events]);

    await push(sub, [patch(second.session, { deletedAt: at(8) })]);
    expect(await records(sub)).toEqual([]);

    await push(sub, [patch(second.session, { deletedAt: null })]);
    expect(summary(await records(sub, { type: 'e1rm' }))).toEqual([
      ['e1rm', 8, Math.round(e1rm(85, 8) * 100) / 100],
    ]);
  });

  it('xoá bài (tombstone) khỏi buổi gỡ PR của bài đó', async () => {
    const sub = newUser();
    const first = workout(0, [[80, 8]]);
    const second = workout(7, [[85, 8]]);
    await push(sub, [...first.events, ...second.events]);

    await push(sub, [patch(second.row, { deletedAt: at(8) })]);
    expect(await records(sub)).toEqual([]);
  });

  it('sửa set của buổi trước xuống thấp: set bằng nó ở buổi sau trở thành PR (tính lại, không cộng dồn)', async () => {
    const sub = newUser();
    const first = workout(0, [[80, 8]]);
    const second = workout(7, [[80, 8]]);
    await push(sub, [...first.events, ...second.events]);
    expect(await records(sub)).toEqual([]);

    await push(sub, [patch(first.sets[0], { weightValue: 70 })]);
    const list = await records(sub);
    expect(new Set(list.map((r) => r.setLogId))).toEqual(
      new Set([second.sets[0].payload.id]),
    );
    expect(list.map((r) => r.type).sort()).toEqual(['e1rm', 'session_volume']);
  });

  it('đẩy lại cùng một batch: kết quả không đổi, không trùng dòng', async () => {
    const sub = newUser();
    const first = workout(0, [[80, 8]]);
    const second = workout(7, [[85, 8]]);
    const events = [...first.events, ...second.events];
    await push(sub, events);
    // Dòng được ghi lại mỗi lần tính lại nên id đổi; nội dung thì không.
    const content = async () =>
      (await records(sub)).map((r) => ({ ...r, id: undefined }));
    const before = await content();
    expect(before).not.toHaveLength(0);
    await push(sub, events);
    await push(sub, events);
    expect(await content()).toEqual(before);
  });

  it('set đẩy sau buổi, ở lần push khác: PR vẫn được tính lại', async () => {
    const sub = newUser();
    const first = workout(0, [[80, 8]]);
    const second = workout(7, []);
    const late = workout(7, [[90, 5]]);
    // Set trễ gắn vào bài của buổi 2 qua cùng session_exercise.
    const lateSet = patch(late.sets[0], {
      sessionExerciseId: second.row.payload.id,
    });
    await push(sub, [...first.events, ...second.events]);
    expect(await records(sub)).toEqual([]);
    await push(sub, [lateSet]);
    expect(summary(await records(sub))).toEqual([
      ['e1rm', 5, Math.round(e1rm(90, 5) * 100) / 100],
    ]);
  });

  it('buổi chưa kết thúc không tính; kết thúc thì PR xuất hiện', async () => {
    const sub = newUser();
    const first = workout(0, [[80, 8]]);
    const second = workout(7, [[85, 8]], { ended: false });
    await push(sub, [...first.events, ...second.events]);
    expect(await records(sub)).toEqual([]);

    await push(sub, [patch(second.session, { endedAt: at(7, 60) })]);
    expect(await records(sub, { type: 'e1rm' })).toHaveLength(1);
  });

  it('session_volume báo ở set đẩy tổng qua buổi cao nhất; PR theo set đứng trước', async () => {
    const sub = newUser();
    const first = workout(0, [
      [80, 8],
      [80, 8],
    ]);
    const second = workout(7, [
      [80, 8],
      [80, 8],
      [85, 8],
    ]);
    await push(sub, [...first.events, ...second.events]);
    const list = await records(sub);
    expect(summary(list).map(([type]) => type)).toEqual(
      expect.arrayContaining(['e1rm', 'session_volume']),
    );
    const volume = list.find((r) => r.type === 'session_volume');
    expect(volume).toMatchObject({
      reps: null,
      setLogId: second.sets[2].payload.id,
    });
    expect(volume?.value).toBeCloseTo(80 * 8 * 2 + 85 * 8, 6);
  });

  it('cách ghi tạ khác nhau không so với nhau (D15)', async () => {
    const sub = newUser();
    const first = workout(0, [[80, 8]]);
    const second = workout(7, [[100, 8]], { loadInput: 'per_dumbbell' });
    await push(sub, [...first.events, ...second.events]);
    expect(await records(sub)).toEqual([]);
  });

  it('set ghi bằng lb được quy về kg', async () => {
    const sub = newUser();
    const first = workout(0, [[80, 8]]);
    const second = workout(7, [[200, 8]], { unit: 'lb' });
    await push(sub, [...first.events, ...second.events]);
    const [record] = await records(sub, { type: 'e1rm' });
    expect(record.value).toBeCloseTo(200 * 0.45359237 * (1 + 8 / 30), 6);
  });

  it('bài đo thời gian chưa có loại PR', async () => {
    const sub = newUser();
    const a = workout(0, [[null, 60]], { exerciseId: plankId });
    const b = workout(7, [[null, 90]], { exerciseId: plankId });
    await push(sub, [...a.events, ...b.events]);
    expect(await records(sub)).toEqual([]);
  });

  it('lọc theo bài và theo loại; mới nhất trước', async () => {
    const sub = newUser();
    const events = [
      workout(0, [[80, 8]]),
      workout(7, [[85, 8]]),
      workout(14, [[90, 8]]),
      workout(0, [[100, 5]], { exerciseId: squatId }),
      workout(7, [[110, 5]], { exerciseId: squatId }),
    ].flatMap((w) => w.events);
    await push(sub, events);

    const bench = await records(sub, { exerciseId: benchId, type: 'e1rm' });
    expect(bench).toHaveLength(2);
    expect(bench[0].value).toBeGreaterThan(bench[1].value);
    expect(bench.every((r) => r.exerciseId === benchId)).toBe(true);
    expect(await records(sub, { type: 'e1rm' })).toHaveLength(3);
    expect(await records(sub, { exerciseId: benchId })).toHaveLength(4);
    expect(
      await records(sub, { exerciseId: squatId, type: 'max_reps' }),
    ).toEqual([]);
    expect(
      (await records(sub, { exerciseId: squatId, type: 'e1rm' })).length,
    ).toBe(1);
  });

  it('chỉ thấy PR của chính mình', async () => {
    const a = newUser();
    const b = newUser();
    await push(a, [
      ...workout(0, [[80, 8]]).events,
      ...workout(7, [[85, 8]]).events,
    ]);
    expect(await records(a, { type: 'e1rm' })).toHaveLength(1);
    expect(await records(b)).toEqual([]);
  });

  it('bộ lọc sai: 400', async () => {
    const sub = newUser();
    await http()
      .get('/v1/records')
      .query({ exerciseId: 'bench' })
      .set('Authorization', `Bearer ${sub}`)
      .expect(400);
    await http()
      .get('/v1/records')
      .query({ type: 'most_sets' })
      .set('Authorization', `Bearer ${sub}`)
      .expect(400);
  });

  it('xoá user thì xoá theo cascade bảng personal_records', async () => {
    const sub = newUser();
    await push(sub, [
      ...workout(0, [[80, 8]]).events,
      ...workout(7, [[85, 8]]).events,
    ]);
    const user = await prisma.user.findUniqueOrThrow({
      where: { authSubject: sub },
    });
    expect(
      await prisma.personalRecord.count({ where: { userId: user.id } }),
    ).toBe(2);
    await prisma.user.delete({ where: { id: user.id } });
    expect(
      await prisma.personalRecord.count({ where: { userId: user.id } }),
    ).toBe(0);
  });
});
