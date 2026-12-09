import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { equipmentLabel, exerciseNames } from '@/catalog/display';
import { useCatalog } from '@/catalog/use-catalog';
import { AppShell, Foot, TopBar } from '@/components/app-shell';
import { Bib, BibBand } from '@/components/bib';
import { Block, Row, RowEnd, RowKey, RowValue } from '@/components/block';
import { Chip, ChipRow } from '@/components/chip';
import { Subtabs } from '@/components/controls';
import { EmptyState } from '@/components/empty-state';
import { NumberInput } from '@/components/field';
import {
  ChevronIcon,
  CloseIcon,
  EditIcon,
  MoreIcon,
  PlayIcon,
  SearchIcon,
  TrashIcon,
} from '@/components/icons';
import { Menu, MenuItem } from '@/components/menu';
import { SyncPill } from '@/components/sync-pill';
import { Note } from '@/components/text';
import { useToast } from '@/components/toast-context';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useSyncStatus } from '@/hooks/use-sync-status';
import {
  formatLongDate,
  formatNumber,
  formatShortDate,
  formatTime,
  formatWeekdayShort,
} from '@/lib/format';
import { getLocale } from '@/lib/i18n';
import { m } from '@/paraglide/messages.js';
import { ExerciseFilterSheet } from '@/routes/history-exercise-filter';
import { RootScreen } from '@/routes/root-screens';
import {
  draftFrom,
  exerciseName,
  loadLabel,
  logKind,
  recordTypeText,
  type SetDraft,
  setText,
  setValuesOf,
  workoutName,
} from '@/workout/display';
import {
  groupByWeek,
  type HistoryFilter,
  type HistoryWorkout,
  NO_FILTER,
  useFinishedWorkout,
  useHistory,
} from '@/workout/history';
import { HISTORY_PRS_PATH, historyExercisePath } from '@/workout/history-paths';
import type { RecordHit } from '@/workout/session-records';
import {
  deleteSession,
  restoreSession,
  saveSetEdits,
  type WorkoutExercise,
} from '@/workout/session';

/** Workouts | PRs (prototypes/history › subtabs). */
export function HistoryTabs() {
  return (
    <Subtabs
      aria-label={m.history_tabs_label()}
      items={[
        { to: '/history', label: m.history_tab_workouts() },
        { to: HISTORY_PRS_PATH, label: m.history_tab_prs() },
      ]}
    />
  );
}

type Range = '4w' | '3m' | 'all';

/** Mốc bắt đầu (0 giờ, giờ trên máy) của khoảng; theo ngày để bộ lọc không đổi trong ngày. */
function rangeStart(range: Range): string | null {
  if (range === 'all') return null;
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  if (range === '4w') day.setDate(day.getDate() - 28);
  else day.setMonth(day.getMonth() - 3);
  return day.toISOString();
}

/** Lọc theo bài và khoảng ngày (UC20 bước 1, prototypes/history › .filters). */
function HistoryFilters({
  exerciseId,
  range,
  onExercise,
  onRange,
}: {
  exerciseId: string | null;
  range: Range;
  onExercise: (exerciseId: string | null) => void;
  onRange: (range: Range) => void;
}) {
  const [picking, setPicking] = React.useState(false);
  const catalog = useCatalog();
  const picked = exerciseId
    ? catalog?.find((e) => e.id === exerciseId)
    : undefined;
  const ranges = [
    ['4w', m.history_filter_4w()],
    ['3m', m.history_filter_3m()],
    ['all', m.history_filter_all()],
  ] as const;
  return (
    <>
      <ChipRow
        role="group"
        aria-label={m.history_filters_label()}
        className="flex-none px-3 pb-2"
      >
        {exerciseId ? (
          <span className="flex h-10 flex-none items-center gap-1 rounded-sm border-[1.5px] border-ink bg-ink pr-1 pl-3 font-semibold whitespace-nowrap text-tyvek">
            {picked
              ? exerciseNames(picked, getLocale()).name
              : m.log_unknown_exercise()}
            <button
              type="button"
              aria-label={m.history_filter_clear()}
              className="grid size-8 place-items-center"
              onClick={() => onExercise(null)}
            >
              <CloseIcon className="size-4" aria-hidden />
            </button>
          </span>
        ) : (
          <Chip className="h-10" onClick={() => setPicking(true)}>
            <SearchIcon className="size-5" aria-hidden />
            {m.history_filter_exercise()}
          </Chip>
        )}
        {ranges.map(([value, label]) => (
          <Chip
            key={value}
            className="h-10"
            pressed={range === value}
            onClick={() => onRange(value)}
          >
            {label}
          </Chip>
        ))}
      </ChipRow>
      <ExerciseFilterSheet
        open={picking}
        onOpenChange={setPicking}
        onPick={(exercise) => {
          setPicking(false);
          onExercise(exercise.id);
        }}
      />
    </>
  );
}

/**
 * History › Workouts (prototypes/history, UC20 bước 1): các buổi đã kết thúc, mới nhất
 * trước, nhóm theo tuần (thứ Hai – Chủ nhật), gồm cả buổi kéo về từ server. Số buổi so với
 * mục tiêu tuần (#36, #37) và deload (#30) hiện khi có các tính năng đó. Lọc theo bài và
 * khoảng ngày; số PR trên mỗi buổi là PR tạm tính trên máy (UC17), nên có cả khi offline.
 */
export function HistoryPage() {
  const [exerciseId, setExerciseId] = React.useState<string | null>(null);
  const [range, setRange] = React.useState<Range>('all');
  const filter = React.useMemo<HistoryFilter>(
    () => ({ ...NO_FILTER, exerciseId, from: rangeStart(range) }),
    [exerciseId, range],
  );
  const history = useHistory(filter);
  const workouts = history?.workouts;
  const empty = history?.total === 0;
  const catalog = useCatalog();
  const filteredName = exerciseId
    ? (() => {
        const found = catalog?.find((e) => e.id === exerciseId);
        return found
          ? exerciseNames(found, getLocale()).name
          : m.log_unknown_exercise();
      })()
    : null;
  return (
    <RootScreen
      title={m.nav_history()}
      banner={
        <>
          <HistoryTabs />
          {!empty && (
            <HistoryFilters
              exerciseId={exerciseId}
              range={range}
              onExercise={setExerciseId}
              onRange={setRange}
            />
          )}
        </>
      }
    >
      {empty && (
        <section className="overflow-hidden rounded-md bg-tyvek">
          <div className="flex min-h-14 items-center px-4 py-1.5 label-caps shadow-[inset_0_0_0_2px_var(--color-ink)]">
            {m.history_empty_title()}
          </div>
          <EmptyState
            stat={0}
            action={
              <Button asChild variant="ink">
                <Link to="/">
                  <PlayIcon aria-hidden />
                  {m.history_go_today()}
                </Link>
              </Button>
            }
          >
            {m.history_empty_body()}
          </EmptyState>
        </section>
      )}
      {!empty && workouts?.length === 0 && (
        <Block>
          <EmptyState
            action={
              <Button variant="line" onClick={() => setRange('all')}>
                {m.history_show_all_time()}
              </Button>
            }
          >
            {filteredName
              ? m.history_filtered_empty_exercise({ name: filteredName })
              : m.history_filtered_empty()}
          </EmptyState>
        </Block>
      )}
      {!!workouts?.length && <WeekList workouts={workouts} />}
    </RootScreen>
  );
}

function WeekList({ workouts }: { workouts: HistoryWorkout[] }) {
  // Thanh dưới tên buổi: độ dài buổi so với buổi dài nhất.
  const longest = Math.max(1, ...workouts.map((w) => w.minutes));
  return groupByWeek(workouts).map((week) => {
    const start = formatShortDate(week.start);
    const end = formatShortDate(week.end);
    return (
      <section key={week.start.getTime()}>
        <h2 className="flex items-baseline gap-2 px-1 pt-1.5 pb-1.5 text-label font-bold tracking-[0.06em] uppercase">
          {start} – {end}
        </h2>
        <Block>
          <ul aria-label={m.history_week_label({ start, end })}>
            {week.workouts.map((workout) => (
              <li
                key={workout.session.id}
                className="border-t border-rule-soft first:border-t-0"
              >
                <WorkoutRow workout={workout} longest={longest} />
              </li>
            ))}
          </ul>
        </Block>
      </section>
    );
  });
}

function WorkoutRow({
  workout,
  longest,
}: {
  workout: HistoryWorkout;
  longest: number;
}) {
  const { session, workingSets, minutes, unsynced, records } = workout;
  const start = new Date(session.startedAt);
  const sub = [
    m.history_row_sub({
      sets: m.history_working_sets({ count: workingSets }),
      minutes: formatNumber(minutes),
    }),
    ...(unsynced ? [m.history_not_synced()] : []),
  ].join(' · ');
  return (
    <Row asChild>
      <Link to={`/history/${session.id}`}>
        <span className="w-11 flex-none text-center leading-none">
          <b className="block text-num numeral">{start.getDate()}</b>
          <span className="mt-0.5 block label-caps">
            {formatWeekdayShort(start)}
          </span>
        </span>
        <span className="min-w-0 flex-1 leading-[1.3] font-semibold">
          {workoutName(session)}
          <small className="block text-label leading-[1.35] font-normal">
            {sub}
          </small>
          <span
            aria-hidden
            className="mt-1.5 block h-1 max-w-full rounded-[2px] bg-ink"
            style={{ width: `${Math.round((minutes / longest) * 100)}%` }}
          />
        </span>
        <RowEnd chevron>
          {records.length > 0 && (
            <span className="rounded-full bg-ink px-2 py-1 text-label tracking-[0.06em] text-orange">
              {m.history_pr_count({ count: records.length })}
            </span>
          )}
        </RowEnd>
      </Link>
    </Row>
  );
}

/** History › một buổi (prototypes/history › session, UC20 bước 2): các bài và set đã ghi. */
export function HistorySessionPage() {
  const { sessionId = '' } = useParams();
  const workout = useFinishedWorkout(sessionId);
  if (workout === undefined) return null;
  if (workout === null) {
    return (
      <AppShell
        top={
          <TopBar
            title={m.nav_history()}
            backTo="/history"
            right={<SyncPill />}
          />
        }
      >
        <Block>
          <EmptyState
            action={
              <Button asChild variant="ink">
                <Link to="/history">{m.history_back_to_list()}</Link>
              </Button>
            }
          >
            {m.history_not_found()}
          </EmptyState>
        </Block>
      </AppShell>
    );
  }
  return <SessionDetail workout={workout} />;
}

/** Bản đang sửa của buổi (UC11): số đang gõ theo id set, các set đánh dấu xoá. */
interface EditState {
  drafts: Record<string, SetDraft>;
  removed: Set<string>;
}

function SessionDetail({ workout }: { workout: HistoryWorkout }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { online } = useSyncStatus();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [edit, setEdit] = React.useState<EditState | null>(null);
  const [saving, setSaving] = React.useState(false);
  const { session, exercises, workingSets, minutes, records } = workout;
  const start = new Date(session.startedAt);
  const name = workoutName(session);
  const date = formatShortDate(start);
  const stats = [
    [workingSets, m.history_stat_sets()],
    [minutes, m.history_stat_minutes()],
    [exercises.length, m.history_stat_exercises()],
  ] as const;

  // Số sẽ lưu của từng set còn giữ; một ô chưa hợp lệ thì khoá nút lưu. Bài ghi bằng thời
  // gian, quãng đường (#13) chưa sửa được nên không tính.
  const edits = edit
    ? exercises.flatMap((item) =>
        (logKind(item) === 'unsupported' ? [] : item.sets)
          .filter((set) => !edit.removed.has(set.id))
          .map((set) => ({
            setId: set.id,
            values: setValuesOf(logKind(item), edit.drafts[set.id]),
          })),
      )
    : [];
  const valid = edits.every((e) => e.values !== null);

  function startEdit() {
    setMenuOpen(false);
    setEdit({
      drafts: Object.fromEntries(
        exercises.flatMap((item) =>
          item.sets.map((set) => [set.id, draftFrom(set)]),
        ),
      ),
      removed: new Set(),
    });
  }

  async function save() {
    if (!edit || !valid) return;
    setSaving(true);
    try {
      await saveSetEdits(
        edits.flatMap(({ setId, values }) =>
          values ? [{ setId, values }] : [],
        ),
        [...edit.removed],
      );
    } finally {
      setSaving(false);
    }
    setEdit(null);
    toast.show(online ? m.history_saved() : m.history_saved_offline());
  }

  async function remove() {
    setConfirmDelete(false);
    // Rời màn trước khi buổi thành tombstone, để màn không kịp báo "không có buổi này".
    await navigate('/history', { replace: true });
    await deleteSession(session.id);
    toast.show(m.history_deleted({ name }), {
      durationMs: 5000,
      action: {
        label: m.common_undo(),
        onClick: () => {
          toast.hide();
          void restoreSession(session.id);
        },
      },
    });
  }

  return (
    <AppShell
      top={
        <TopBar
          title={name}
          sub={`${formatLongDate(start)} · ${formatTime(start)}`}
          backTo="/history"
          right={
            <>
              {!edit && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={m.history_options()}
                  onClick={() => setMenuOpen(true)}
                >
                  <MoreIcon aria-hidden />
                </Button>
              )}
              <SyncPill />
            </>
          }
        />
      }
      foot={
        edit && (
          <Foot
            dock={
              <>
                <Button
                  variant="line"
                  size="go"
                  className="flex-[0_0_33%]"
                  onClick={() => setEdit(null)}
                >
                  {m.common_cancel()}
                </Button>
                <Button
                  variant="ink"
                  size="go"
                  className="shrink"
                  disabled={!valid}
                  busy={saving}
                  onClick={save}
                >
                  {m.history_save_changes()}
                </Button>
              </>
            }
          />
        )
      }
    >
      <Bib>
        {edit ? (
          <BibBand edit>{m.history_editing_band({ name, date })}</BibBand>
        ) : (
          <div className="flex min-h-14 items-center gap-3 bg-ink px-4 py-1.5 text-tyvek">
            <span className="line-clamp-2 min-w-0 flex-1 label-caps">
              {name} · {date}
            </span>
            {records.length > 0 && (
              <b className="text-num leading-none text-orange numeral">
                {m.history_pr_count({ count: records.length })}
              </b>
            )}
          </div>
        )}
        <dl className="grid grid-cols-3 gap-3 px-4 pt-4 pb-2">
          {stats.map(([value, label]) => (
            <div key={label} className="flex flex-col">
              <dt className="order-last mt-1 label-caps">{label}</dt>
              <dd className="text-num leading-none numeral">
                {formatNumber(value)}
              </dd>
            </div>
          ))}
        </dl>
      </Bib>
      {exercises.map((item) => (
        <ExerciseBlock
          key={item.row.id}
          item={item}
          records={records}
          onOpenExercise={() =>
            void navigate(
              historyExercisePath(item.row.exerciseId, item.row.loadInput),
            )
          }
          edit={
            edit && {
              drafts: edit.drafts,
              removed: edit.removed,
              onDraftChange: (setId, draft) =>
                setEdit({
                  ...edit,
                  drafts: { ...edit.drafts, [setId]: draft },
                }),
              onRemove: (setId) =>
                setEdit({ ...edit, removed: new Set(edit.removed).add(setId) }),
            }
          }
        />
      ))}
      {edit && <Note>{m.history_edit_note()}</Note>}

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle>{m.history_menu_title()}</SheetTitle>
          </SheetHeader>
          <SheetBody>
            <Menu>
              <MenuItem
                icon={<EditIcon aria-hidden />}
                sub={m.history_edit_sets_hint()}
                onClick={startEdit}
              >
                {m.history_edit_sets()}
              </MenuItem>
              <MenuItem
                danger
                icon={<TrashIcon aria-hidden />}
                sub={m.history_delete_hint()}
                onClick={() => {
                  setMenuOpen(false);
                  setConfirmDelete(true);
                }}
              >
                {m.history_delete()}
              </MenuItem>
            </Menu>
          </SheetBody>
        </SheetContent>
      </Sheet>

      <Sheet open={confirmDelete} onOpenChange={setConfirmDelete}>
        <SheetContent aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle>{m.history_delete_title()}</SheetTitle>
          </SheetHeader>
          <SheetBody>
            <p>{m.history_delete_body({ name, date })}</p>
          </SheetBody>
          <SheetFooter className="flex-row flex-wrap">
            <Button variant="danger" onClick={remove}>
              {m.history_delete()}
            </Button>
            <Button variant="line" onClick={() => setConfirmDelete(false)}>
              {m.history_delete_keep()}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}

/** Dụng cụ · quy ước ghi tạ, như dòng phụ trong prototype. */
function exerciseSub(item: WorkoutExercise): string | undefined {
  const parts: string[] = [];
  if (item.exercise?.equipment) {
    parts.push(equipmentLabel(item.exercise.equipment));
  }
  if (logKind(item) === 'weight_reps')
    parts.push(loadLabel(item.row.loadInput));
  return parts.length ? parts.join(' · ') : undefined;
}

/** Chế độ sửa của một bài: số đang gõ và set đã đánh dấu xoá. */
interface ExerciseEdit extends EditState {
  onDraftChange: (setId: string, draft: SetDraft) => void;
  onRemove: (setId: string) => void;
}

function ExerciseBlock({
  item,
  records,
  onOpenExercise,
  edit,
}: {
  item: WorkoutExercise;
  /** PR tạm của cả buổi: set nào lập PR thì hàng đảo nền mực kèm loại PR. */
  records: RecordHit[];
  /** Mở lịch sử và PR của bài (UC20). */
  onOpenExercise: () => void;
  /** Có khi đang sửa buổi (UC11). */
  edit?: ExerciseEdit | null;
}) {
  const name = exerciseName(item);
  const kind = logKind(item);
  const sub = exerciseSub(item);
  return (
    <Bib>
      <h2>
        <button
          type="button"
          onClick={onOpenExercise}
          className="flex w-full items-center gap-2 py-3 pr-2 pl-4 text-left"
        >
          <span className="min-w-0 flex-1 leading-[1.3] font-bold">
            {name}
            {sub && (
              <small className="block text-label font-normal">{sub}</small>
            )}
          </span>
          {/* Đang sửa thì ẩn chevron, như prototype. */}
          {!edit && <ChevronIcon className="size-5 flex-none" aria-hidden />}
        </button>
      </h2>
      <ul aria-label={name}>
        {item.sets
          .filter((set) => !edit?.removed.has(set.id))
          .map((set, i) => {
            const n = i + 1;
            const key = (
              <RowKey>
                <span className="uppercase">{m.history_set_label({ n })}</span>
              </RowKey>
            );
            // Bài ghi bằng thời gian, quãng đường (#13) chưa sửa được: giữ hàng chỉ đọc.
            if (!edit || kind === 'unsupported') {
              const record = edit
                ? undefined
                : records.find((r) => r.setId === set.id);
              return (
                <li key={set.id}>
                  <Row
                    tone={record ? 'inverse' : undefined}
                    className="first:border-t"
                  >
                    {key}
                    <RowValue>
                      {setText(kind, set.weightValue, set.reps)}
                    </RowValue>
                    {record && (
                      <RowEnd>
                        {m.log_pr_row({ type: recordTypeText(record.record) })}
                      </RowEnd>
                    )}
                  </Row>
                </li>
              );
            }
            const draft = edit.drafts[set.id];
            // Ô nào làm set không hợp lệ: thử luật chung với ô kia đã hợp lệ.
            const badReps =
              setValuesOf(kind, { weight: 0, reps: draft.reps }) === null;
            const badWeight =
              setValuesOf(kind, { weight: draft.weight, reps: 1 }) === null;
            const repsInput = (
              <NumberInput
                aria-label={m.history_set_reps({ name, n })}
                aria-invalid={badReps}
                maxFractionDigits={0}
                value={draft.reps}
                onValueChange={(reps) =>
                  edit.onDraftChange(set.id, { ...draft, reps })
                }
                className="h-11"
              />
            );
            return (
              <li key={set.id}>
                <Row className="first:border-t">
                  {key}
                  <span className="flex items-center gap-1.5">
                    {kind === 'reps' ? (
                      <>
                        {repsInput}
                        <span className="label-caps">{m.log_unit_reps()}</span>
                      </>
                    ) : (
                      <>
                        <NumberInput
                          aria-label={m.history_set_weight({ name, n })}
                          aria-invalid={badWeight}
                          value={draft.weight}
                          onValueChange={(weight) =>
                            edit.onDraftChange(set.id, { ...draft, weight })
                          }
                          className="h-11"
                        />
                        <span
                          aria-hidden
                          className="font-numeral text-num font-extrabold"
                        >
                          ×
                        </span>
                        {repsInput}
                      </>
                    )}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ml-auto"
                    aria-label={m.history_delete_set({ n })}
                    onClick={() => edit.onRemove(set.id)}
                  >
                    <TrashIcon aria-hidden />
                  </Button>
                </Row>
              </li>
            );
          })}
      </ul>
    </Bib>
  );
}
