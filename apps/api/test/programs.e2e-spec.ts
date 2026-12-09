import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  ProgramDetailSchema,
  ProgramsResponseSchema,
  RoutineSchema,
  RoutinesResponseSchema,
} from '@fitness/contract';
import type { Program } from '@fitness/programs';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import type { AuthContext } from '../src/auth/auth.types';
import { JOSE, JwtVerifierService } from '../src/auth/jwt-verifier.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { PROGRAMS } from '../src/programs/programs.tokens';

/**
 * REST program (UC24) qua HTTP với PostgreSQL thật. Program giả (không đọc YAML thật) có
 * `source_ref` riêng mỗi lần chạy để không đụng catalog đã seed.
 */
describe('/v1/programs (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const run = `e2e-programs-${Date.now()}`;
  let n = 0;
  const newUser = () => `${run}-${n++}`;
  const ref = (name: string) => `${run}-${name}`;

  const fixture: Program = {
    id: `${run}-split`,
    name: { en: 'Two day split', vi: 'Chia hai buổi' },
    experienceLevel: 'beginner',
    daysPerWeek: 2,
    equipmentAccess: 'gym',
    goal: 'general',
    draft: false,
    days: [
      {
        name: { en: 'Day A', vi: 'Buổi A' },
        exercises: [
          {
            exercise: ref('squat'),
            sets: 3,
            repMin: 5,
            repMax: 8,
            restSeconds: 150,
            initialWeightKg: 40,
          },
          { exercise: ref('bench'), sets: 4, repMin: 6, repMax: 10 },
        ],
      },
      {
        name: { en: 'Day B', vi: 'Buổi B' },
        exercises: [{ exercise: ref('squat'), sets: 2, repMin: 8, repMax: 12 }],
      },
    ],
  };
  const orphan: Program = {
    ...fixture,
    id: `${run}-orphan`,
    days: [
      {
        name: { en: 'A', vi: 'A' },
        exercises: [
          { exercise: ref('not-in-catalog'), sets: 3, repMin: 5, repMax: 8 },
        ],
      },
    ],
  };

  const http = () => request(app.getHttpServer() as App);
  const as = (sub: string) => ({
    get: (path: string) =>
      http().get(`/v1${path}`).set('Authorization', `Bearer ${sub}`),
    post: (path: string, body: object) =>
      http()
        .post(`/v1${path}`)
        .set('Authorization', `Bearer ${sub}`)
        .send(body),
    patch: (path: string, body: object) =>
      http()
        .patch(`/v1${path}`)
        .set('Authorization', `Bearer ${sub}`)
        .send(body),
  });
  const routinesOf = async (sub: string) =>
    RoutinesResponseSchema.parse(
      (await as(sub).get('/routines').expect(200)).body,
    ).routines;

  let squatId: string;
  let benchId: string;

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
      .overrideProvider(PROGRAMS)
      .useValue([fixture, orphan])
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app, { swagger: false, corsOrigins: [] });
    await app.init();
    prisma = app.get(PrismaService);

    const make = (name: string) =>
      prisma.exercise
        .create({
          data: {
            nameEn: name,
            source: 'free_exercise_db',
            sourceRef: ref(name),
          },
        })
        .then((e) => e.id);
    squatId = await make('squat');
    benchId = await make('bench');
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { authSubject: { startsWith: run } },
    });
    await prisma.exercise.deleteMany({
      where: { sourceRef: { startsWith: run } },
    });
    await app.close();
  });

  it('danh sách: tên song ngữ, cấp độ, số buổi/tuần, dụng cụ, số ngày và số bài', async () => {
    const res = await as(newUser()).get('/programs').expect(200);
    const { programs } = ProgramsResponseSchema.parse(res.body);
    expect(programs.find((p) => p.id === fixture.id)).toEqual({
      id: fixture.id,
      name: { en: 'Two day split', vi: 'Chia hai buổi' },
      experienceLevel: 'beginner',
      daysPerWeek: 2,
      equipmentAccess: 'gym',
      draft: false,
      dayCount: 2,
      exerciseCount: 3,
    });
  });

  it('cần đăng nhập', async () => {
    await http().get('/v1/programs').expect(401);
  });

  it('chi tiết: bài ánh xạ sang id catalog qua source_ref, thiếu thì để null', async () => {
    const res = await as(newUser()).get(`/programs/${fixture.id}`).expect(200);
    const detail = ProgramDetailSchema.parse(res.body);
    expect(detail.days[0]?.exercises).toEqual([
      {
        exerciseId: squatId,
        sets: 3,
        repMin: 5,
        repMax: 8,
        restSeconds: 150,
        initialWeightKg: 40,
      },
      {
        exerciseId: benchId,
        sets: 4,
        repMin: 6,
        repMax: 10,
        restSeconds: null,
        initialWeightKg: null,
      },
    ]);
  });

  it('chi tiết: id không có là 404', async () => {
    await as(newUser()).get('/programs/khong-co').expect(404);
  });

  it('chi tiết: program có bài không có trong catalog thất bại rõ ràng (500)', async () => {
    const res = await as(newUser()).get(`/programs/${orphan.id}`).expect(500);
    expect((res.body as { message: string }).message).toContain(
      ref('not-in-catalog'),
    );
  });

  it('chọn program: tạo routine source=program, đang dùng, tên theo ngôn ngữ', async () => {
    const sub = newUser();
    const res = await as(sub)
      .post(`/programs/${fixture.id}/routines`, { locale: 'vi' })
      .expect(201);
    const routine = RoutineSchema.parse(res.body);
    expect(routine).toMatchObject({
      name: 'Chia hai buổi',
      source: 'program',
      programId: fixture.id,
      isActive: true,
    });
    expect(routine.days.map((d) => d.name)).toEqual(['Buổi A', 'Buổi B']);
    expect(routine.days[0]?.exercises.map((e) => e.exerciseId)).toEqual([
      squatId,
      benchId,
    ]);
    expect(routine.days[0]?.exercises[0]).toMatchObject({
      targetSets: 3,
      repMin: 5,
      repMax: 8,
      restSeconds: 150,
      initialWeightKg: 40,
      warmupEnabled: null,
    });
    // Program không ghi rest/tạ khởi điểm thì routine dùng mặc định của app.
    expect(routine.days[0]?.exercises[1]).toMatchObject({
      restSeconds: 90,
      initialWeightKg: null,
    });
    expect(await routinesOf(sub)).toHaveLength(1);
  });

  it('chọn program bằng tiếng Anh dùng tên en', async () => {
    const res = await as(newUser())
      .post(`/programs/${fixture.id}/routines`, { locale: 'en' })
      .expect(201);
    const routine = RoutineSchema.parse(res.body);
    expect(routine.name).toBe('Two day split');
    expect(routine.days.map((d) => d.name)).toEqual(['Day A', 'Day B']);
  });

  it('routine đang dùng cũ thôi dùng; chọn lần nữa ra routine mới, độc lập với program', async () => {
    const sub = newUser();
    const first = RoutineSchema.parse(
      (
        await as(sub)
          .post(`/programs/${fixture.id}/routines`, { locale: 'en' })
          .expect(201)
      ).body,
    );
    const second = RoutineSchema.parse(
      (
        await as(sub)
          .post(`/programs/${fixture.id}/routines`, { locale: 'en' })
          .expect(201)
      ).body,
    );
    expect(second.id).not.toBe(first.id);
    const routines = await routinesOf(sub);
    expect(routines.find((r) => r.id === first.id)?.isActive).toBe(false);
    expect(routines.find((r) => r.id === second.id)?.isActive).toBe(true);

    // Sửa routine không đổi program gốc.
    await as(sub)
      .patch(`/routines/${second.id}`, { name: 'Của tôi' })
      .expect(200);
    const detail = ProgramDetailSchema.parse(
      (await as(sub).get(`/programs/${fixture.id}`).expect(200)).body,
    );
    expect(detail.name.en).toBe('Two day split');
  });

  it('chọn program không có: 404; ngôn ngữ sai: 400', async () => {
    const sub = newUser();
    await as(sub)
      .post('/programs/khong-co/routines', { locale: 'en' })
      .expect(404);
    await as(sub)
      .post(`/programs/${fixture.id}/routines`, { locale: 'fr' })
      .expect(400);
  });

  it('chọn program có bài không có trong catalog: 500 và không tạo routine nào', async () => {
    const sub = newUser();
    await as(sub)
      .post(`/programs/${orphan.id}/routines`, { locale: 'en' })
      .expect(500);
    expect(await routinesOf(sub)).toHaveLength(0);
  });
});
