import type {
  ProgramDetail,
  ProgramExercise,
  ProgramSummary,
} from '@fitness/contract';
import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { useExerciseLookup } from '@/catalog/use-exercise-lookup';
import { AppShell, Foot, TopBar } from '@/components/app-shell';
import { Bib, BibBand, BibPerf, BibStub } from '@/components/bib';
import { Block, Row, RowEnd, RowTitle } from '@/components/block';
import { Alert } from '@/components/empty-state';
import { AlertIcon, RefreshIcon } from '@/components/icons';
import { SyncPill } from '@/components/sync-pill';
import { Note, Skeleton } from '@/components/text';
import { useToast } from '@/components/toast-context';
import { Button } from '@/components/ui/button';
import { formatNumber } from '@/lib/format';
import { getLocale } from '@/lib/i18n';
import { m } from '@/paraglide/messages.js';
import { useProgram, usePrograms } from '@/programs/use-programs';
import { targetText } from '@/routines/display';
import { useRoutineWrite } from '@/routines/use-routines';
import { WorkoutResumeBar } from '@/workout/workout-resume-bar';

const LIST_PATH = '/plans/programs';

const levelLabel = (level: ProgramSummary['experienceLevel']) =>
  level === 'beginner'
    ? m.programs_level_beginner()
    : m.programs_level_experienced();
const equipmentName = (equipment: ProgramSummary['equipmentAccess']) =>
  equipment === 'gym'
    ? m.programs_equipment_gym()
    : m.programs_equipment_home();

/** "Beginner · Gym" (nhãn cuối hàng số liệu của tấm program). */
const levelEquipment = (p: ProgramSummary) =>
  m.programs_level_equipment({
    level: levelLabel(p.experienceLevel),
    equipment: equipmentName(p.equipmentAccess),
  });

/** Thanh trên của màn Programs: có chip đồng bộ như mọi màn Plans. */
function ProgramsTop({
  title,
  sub,
  backTo,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  backTo: string;
}) {
  return (
    <TopBar title={title} sub={sub} backTo={backTo} right={<SyncPill />} />
  );
}

/** Dải đầu của tấm program: tên và số buổi mỗi tuần. */
function ProgramBand({ program }: { program: ProgramSummary }) {
  return (
    <BibBand
      open
      action={
        <b className="pr-3 text-num leading-none numeral">
          {m.programs_per_week({ count: program.daysPerWeek })}
        </b>
      }
    >
      {program.name[getLocale()]}
    </BibBand>
  );
}

function Fact({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-16">
      <span className="block text-num leading-none numeral">
        {formatNumber(value)}
      </span>
      <span className="label-caps">{label}</span>
    </div>
  );
}

/**
 * Lỗi tải program (mất mạng hay server lỗi): program lấy từ server, không có bản trên máy
 * (ADR 0002), nên chỉ có thử lại hoặc tự soạn routine.
 */
function ProgramsError({ retry }: { retry: () => void }) {
  return (
    <>
      <Alert
        icon={<AlertIcon className="size-5" aria-hidden />}
        title={m.programs_error_title()}
      >
        {m.programs_error_body()}
      </Alert>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="ink" onClick={retry}>
          <RefreshIcon aria-hidden />
          {m.common_retry()}
        </Button>
        <Button asChild variant="line">
          <Link to="/plans/new">{m.programs_write_own()}</Link>
        </Button>
      </div>
    </>
  );
}

/** Plans › Programs (prototypes/plans › templatesView), UC24: danh sách program. */
export function ProgramsPage() {
  const { state, retry } = usePrograms();
  return (
    <AppShell
      banner={<WorkoutResumeBar />}
      top={<ProgramsTop title={m.programs_title()} backTo="/plans" />}
    >
      {state.status === 'loading' && (
        <Block aria-busy>
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-4">
              <Skeleton className="h-3.5 w-3/5" />
              <Skeleton className="ml-auto h-6 w-10" />
            </div>
          ))}
        </Block>
      )}
      {(state.status === 'offline' || state.status === 'error') && (
        <ProgramsError retry={retry} />
      )}
      {state.status === 'ready' && (
        <>
          <Note className="pt-1">{m.programs_intro()}</Note>
          {state.data.programs.map((program) => (
            <ProgramCard key={program.id} program={program} />
          ))}
        </>
      )}
    </AppShell>
  );
}

function ProgramCard({ program }: { program: ProgramSummary }) {
  // Ngày ít hơn số buổi mỗi tuần: các ngày xen kẽ nhau (A/B).
  const alternating =
    program.dayCount > 1 && program.dayCount < program.daysPerWeek;
  return (
    <Bib aria-label={program.name[getLocale()]} className="mt-3">
      <ProgramBand program={program} />
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 px-4 pt-3.5 pb-3.5">
        <Fact
          value={program.dayCount}
          label={
            alternating
              ? m.programs_workouts_ab()
              : m.programs_workouts({ count: program.dayCount })
          }
        />
        <Fact
          value={program.exerciseCount}
          label={m.programs_exercises({ count: program.exerciseCount })}
        />
        <span className="ml-auto self-center label-caps">
          {levelEquipment(program)}
        </span>
      </div>
      <Block className="rounded-none border-t border-rule-soft">
        <Row asChild>
          <Link to={`${LIST_PATH}/${encodeURIComponent(program.id)}`}>
            <RowTitle>{m.programs_see_days()}</RowTitle>
            <RowEnd chevron />
          </Link>
        </Row>
      </Block>
    </Bib>
  );
}

/** Dòng "3 × 5–8", kèm tạ khởi điểm của program nếu có. */
function exerciseSpec(e: ProgramExercise): string {
  const sets = targetText({
    exerciseId: e.exerciseId,
    targetSets: e.sets,
    repMin: e.repMin,
    repMax: e.repMax,
    targetDurationMinS: null,
    targetDurationMaxS: null,
    initialWeightKg: e.initialWeightKg,
    warmupEnabled: null,
    restSeconds: e.restSeconds ?? 90,
  });
  return e.initialWeightKg === null
    ? sets
    : `${sets} · ${m.programs_weight_suffix({ weight: formatNumber(e.initialWeightKg) })}`;
}

/** Plans › Programs › một program (prototypes/plans › templateView): các ngày và bài. */
export function ProgramPage() {
  const { programId } = useParams();
  const { state, retry } = useProgram(programId);
  const program = state.status === 'ready' ? state.data : null;
  return (
    <AppShell
      banner={<WorkoutResumeBar />}
      top={
        <ProgramsTop
          title={program ? program.name[getLocale()] : m.programs_title()}
          sub={
            program &&
            m.programs_detail_sub({
              level: levelLabel(program.experienceLevel),
              perWeek: program.daysPerWeek,
              equipment: equipmentName(program.equipmentAccess),
            })
          }
          backTo={LIST_PATH}
        />
      }
      foot={program && <UseProgramFoot program={program} />}
    >
      {state.status === 'loading' && (
        <Block aria-busy>
          <div className="flex flex-col gap-3 px-4 py-4">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3.5 w-4/5" />
            <Skeleton className="h-3.5 w-3/5" />
          </div>
        </Block>
      )}
      {(state.status === 'offline' || state.status === 'error') && (
        <ProgramsError retry={retry} />
      )}
      {program && <ProgramDays program={program} />}
    </AppShell>
  );
}

function ProgramDays({ program }: { program: ProgramDetail }) {
  const exercises = useExerciseLookup();
  const hasWeights = program.days.some((d) =>
    d.exercises.some((e) => e.initialWeightKg !== null),
  );
  return (
    <>
      <Bib aria-label={program.name[getLocale()]}>
        <ProgramBand program={program} />
        {program.days.map((day, i) => (
          <div key={i} className="px-4 pt-1 pb-3">
            <h3 className="mt-2 mb-1 text-read font-bold">
              {day.name[getLocale()]}
            </h3>
            <ul>
              {day.exercises.map((e, j) => (
                <li
                  key={j}
                  className="flex justify-between gap-3 border-t border-rule-soft py-1.5"
                >
                  <span>{exercises.name(e.exerciseId)}</span>
                  <span className="text-label font-bold tracking-[0.06em] whitespace-nowrap">
                    {exerciseSpec(e)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <BibPerf />
        <BibStub label={m.programs_starting_weights()} value="–">
          {hasWeights ? m.programs_some_weights() : m.programs_no_weights()}
        </BibStub>
      </Bib>
      {program.draft && <Note className="mt-3">{m.programs_draft_note()}</Note>}
    </>
  );
}

/**
 * Nút "Use this program": chép program thành routine mới của user và đặt làm routine đang
 * dùng (cần mạng, ADR 0002), rồi mở routine đó để sửa (UC24 bước 4).
 */
function UseProgramFoot({ program }: { program: ProgramDetail }) {
  const navigate = useNavigate();
  const write = useRoutineWrite();
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);

  async function use() {
    setBusy(true);
    const routine = await write((api) =>
      api.createFromProgram(program.id, { locale: getLocale() }),
    );
    setBusy(false);
    if (!routine) return;
    toast.show(m.programs_copied());
    await navigate(`/plans/${routine.id}`, { replace: true });
  }

  return (
    <Foot
      dock={
        <Button variant="orange" size="go" busy={busy} onClick={use}>
          {m.programs_use()}
        </Button>
      }
    />
  );
}
