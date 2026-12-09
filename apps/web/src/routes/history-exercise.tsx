import {
  type E1rmSeries,
  type LoadInput,
  LoadInputSchema,
  type PersonalRecord,
  PR_TYPES,
} from '@fitness/contract';
import { useLiveQuery } from 'dexie-react-hooks';
import * as React from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { equipmentLabel, exerciseNames } from '@/catalog/display';
import { exercisePath } from '@/catalog/paths';
import { AppShell, SectionHeading, TopBar } from '@/components/app-shell';
import { Block, Row, RowTitle, RowValue } from '@/components/block';
import { Chart } from '@/components/chart';
import { Segmented } from '@/components/controls';
import { Alert, EmptyState } from '@/components/empty-state';
import { AlertIcon, SettingsIcon } from '@/components/icons';
import { SyncPill } from '@/components/sync-pill';
import { Note } from '@/components/text';
import { Button } from '@/components/ui/button';
import { db } from '@/db/db';
import { formatNumber, formatShortDate, fromLocalDate } from '@/lib/format';
import { getLocale } from '@/lib/i18n';
import { m } from '@/paraglide/messages.js';
import { NoticeBib } from '@/progress/progress-parts';
import { useProgress } from '@/progress/use-progress';
import { useRecords } from '@/progress/use-records';
import {
  loadLabel,
  metricKind,
  pastSetTexts,
  personalRecordText,
  recordTypeLabel,
  workoutName,
} from '@/workout/display';
import { HISTORY_PRS_PATH } from '@/workout/history-paths';
import { useExerciseSessions } from '@/workout/history';

/** Số buổi liệt kê ở "Every session" (prototype); đủ hơn thì lọc History theo bài. */
const SESSION_LIMIT = 12;

/** Kỷ lục mới nhất của mỗi loại PR ở một cách ghi tạ; `records` đã xếp mới nhất trước. */
function latestPerType(
  records: PersonalRecord[],
  loadInput: LoadInput,
): PersonalRecord[] {
  return PR_TYPES.flatMap((type) => {
    const found = records.find(
      (r) => r.type === type && r.loadInput === loadInput,
    );
    return found ? [found] : [];
  });
}

/**
 * History › một bài (prototypes/history › exerciseView, UC17 bước 3, UC20): biểu đồ e1RM, kỷ lục
 * và các buổi của bài. Biểu đồ và kỷ lục là số chuẩn trên server nên cần mạng; danh sách buổi đọc
 * từ máy nên có cả khi offline. Bài ghi theo nhiều cách thì mỗi cách một biểu đồ và bộ kỷ lục (D15).
 */
export function HistoryExercisePage() {
  const { exerciseId = '' } = useParams();
  const [search] = useSearchParams();
  const exercise = useLiveQuery(
    async () => (await db.exercises.get(exerciseId)) ?? null,
    [exerciseId],
  );
  const sessions = useExerciseSessions(exerciseId);
  const progress = useProgress();
  const records = useRecords(exerciseId);

  const metric = exercise?.metricType ?? 'weight_reps';
  const series =
    progress.state.status === 'ready'
      ? progress.state.data.e1rm.filter(
          (s) => s.exerciseId === exerciseId && s.points.length > 0,
        )
      : [];
  const recordList =
    records.state.status === 'ready' ? records.state.data.records : [];

  // Các cách ghi tạ của bài: từ buổi trên máy, kỷ lục và đường e1RM trên server.
  const loadInputs = [
    ...new Set<LoadInput>([
      ...(sessions?.map((s) => s.loadInput) ?? []),
      ...recordList.map((r) => r.loadInput),
      ...series.map((s) => s.loadInput),
    ]),
  ];
  const fromUrl = LoadInputSchema.safeParse(search.get('load'));
  const [picked, setPicked] = React.useState<LoadInput | null>(
    fromUrl.success ? fromUrl.data : null,
  );
  const load: LoadInput =
    (picked && loadInputs.includes(picked) ? picked : undefined) ??
    sessions?.[0]?.loadInput ??
    loadInputs[0] ??
    'total';

  if (exercise === undefined || sessions === undefined) return null;
  if (exercise === null && sessions.length === 0) {
    return (
      <AppShell
        top={
          <TopBar
            title={m.nav_history()}
            backTo={HISTORY_PRS_PATH}
            right={<SyncPill />}
          />
        }
      >
        <EmptyState>{m.exercise_not_found()}</EmptyState>
      </AppShell>
    );
  }

  const locale = getLocale();
  const name = exercise
    ? exerciseNames(exercise, locale).name
    : m.log_unknown_exercise();
  const kind = metricKind(metric);
  const latestRecords = latestPerType(recordList, load);
  const sub = [
    exercise?.equipment && equipmentLabel(exercise.equipment),
    metric === 'weight_reps' || metric === 'reps' ? loadLabel(load) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const chartSeries = series.find((s) => s.loadInput === load);
  const showChart = metric === 'weight_reps';

  const offline =
    records.state.status === 'offline' ||
    (showChart && progress.state.status === 'offline');
  const failed =
    records.state.status === 'error' ||
    (showChart && progress.state.status === 'error');
  const retry = () => {
    records.retry();
    progress.retry();
  };

  return (
    <AppShell
      top={
        <TopBar
          title={name}
          sub={sub || undefined}
          backTo={HISTORY_PRS_PATH}
          right={<SyncPill />}
        />
      }
    >
      {offline && (
        <NoticeBib
          title={m.exhist_offline_title()}
          action={
            <Button variant="ink" onClick={retry}>
              {m.common_retry()}
            </Button>
          }
        >
          {m.exhist_offline_body()}
        </NoticeBib>
      )}
      {failed && !offline && (
        <>
          <Alert
            icon={<AlertIcon className="size-5" aria-hidden />}
            title={m.prs_error_title()}
          >
            {m.error_unknown()}
          </Alert>
          <Button variant="ink" className="w-full" onClick={retry}>
            {m.common_retry()}
          </Button>
        </>
      )}

      {!offline &&
        !failed &&
        showChart &&
        progress.state.status === 'ready' && (
          <E1rmChart
            name={name}
            series={chartSeries}
            picker={
              loadInputs.length > 1 && (
                <>
                  <Segmented
                    aria-label={m.exhist_load_label()}
                    value={load}
                    onValueChange={setPicked}
                    options={loadInputs.map((value) => ({
                      value,
                      label: loadLabel(value),
                    }))}
                  />
                  <Note className="pt-1">{m.exhist_load_note()}</Note>
                </>
              )
            }
          />
        )}
      {!offline && !failed && records.state.status === 'ready' && (
        <>
          <SectionHeading>{m.exhist_records()}</SectionHeading>
          <Block>
            {latestRecords.length === 0 ? (
              <Row>
                <RowTitle sub={m.exhist_no_records_body()}>
                  {m.exhist_no_records_title()}
                </RowTitle>
              </Row>
            ) : (
              <ul aria-label={m.exhist_records()}>
                {latestRecords.map((record) => (
                  <li
                    key={record.id}
                    className="border-t border-rule-soft first:border-t-0"
                  >
                    <Row asChild>
                      <Link to={`/history/${record.sessionId}`}>
                        <RowTitle
                          sub={formatShortDate(new Date(record.achievedAt))}
                        >
                          {recordTypeLabel(record.type)}
                        </RowTitle>
                        <RowValue>{personalRecordText(kind, record)}</RowValue>
                      </Link>
                    </Row>
                  </li>
                ))}
              </ul>
            )}
          </Block>
        </>
      )}

      <SectionHeading>{m.exhist_sessions()}</SectionHeading>
      <Block>
        {sessions.length === 0 ? (
          <Row>
            <RowTitle>{m.exhist_sessions_empty()}</RowTitle>
          </Row>
        ) : (
          <ul aria-label={m.exhist_sessions()}>
            {sessions.slice(0, SESSION_LIMIT).map((entry) => (
              <li
                key={entry.row.id}
                className="border-t border-rule-soft first:border-t-0"
              >
                <Row asChild>
                  <Link to={`/history/${entry.session.id}`}>
                    <RowTitle sub={workoutName(entry.session)}>
                      {formatShortDate(new Date(entry.session.startedAt))}
                    </RowTitle>
                    <b className="text-read whitespace-nowrap numeral">
                      {pastSetTexts(
                        kind,
                        entry.sets.map((s) => ({
                          weight: s.weightValue,
                          reps: s.reps,
                          durationS: s.durationS,
                        })),
                      ).join(' · ')}
                    </b>
                  </Link>
                </Row>
              </li>
            ))}
          </ul>
        )}
      </Block>

      <Button asChild variant="line" className="w-full">
        <Link to={exercisePath(exerciseId)}>
          <SettingsIcon aria-hidden />
          {m.exhist_settings()}
        </Link>
      </Button>
    </AppShell>
  );
}

/**
 * e1RM theo thời gian của một bài ở một cách ghi tạ (UC19), toàn bộ lịch sử (prototypes/history
 * › .bigline): số e1RM lớn bên trái, tiêu đề và công thức bên phải; bài có nhiều cách ghi thì ô
 * chọn cách ghi nằm ngay dưới, trong cùng khối.
 */
function E1rmChart({
  name,
  series,
  picker,
}: {
  name: string;
  series: E1rmSeries | undefined;
  picker: React.ReactNode;
}) {
  const points = (series?.points ?? []).map((p) => ({
    x: formatShortDate(fromLocalDate(p.date)),
    y: p.e1rmKg,
    label: `${formatNumber(p.e1rmKg, { maxFractionDigits: 1 })} ${m.unit_kg()}`,
  }));
  const latest = points.at(-1)?.y;
  return (
    <section className="overflow-hidden rounded-md bg-tyvek">
      <div className="flex items-end gap-3 px-4 pt-4 pb-1">
        <b className="text-bib-lg leading-[0.9] numeral">
          {formatNumber(latest ?? 0, { maxFractionDigits: 0 })}
        </b>
        <h2 className="pb-2.5 leading-[1.35]">
          <b>{m.exhist_e1rm_title({ unit: m.unit_kg() })}</b>
          <small className="block text-label">{m.exhist_e1rm_sub()}</small>
        </h2>
      </div>
      {picker && <div className="flex flex-col gap-1 px-4 pb-1">{picker}</div>}
      <Chart
        kind="line"
        points={points}
        title={m.exhist_chart_title({ name })}
        xHead={m.progress_axis_date()}
        yHead={m.progress_axis_e1rm({ unit: m.unit_kg() })}
        yFormat={(v) => formatNumber(v, { maxFractionDigits: 0 })}
        empty={m.progress_chart_empty()}
      />
    </section>
  );
}
