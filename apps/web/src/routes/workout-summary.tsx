import { Navigate, useNavigate, useParams } from 'react-router';

import { AppShell, Foot } from '@/components/app-shell';
import { Bib } from '@/components/bib';
import { Row } from '@/components/block';
import { OfflineIcon, SyncedIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useSyncStatus } from '@/hooks/use-sync-status';
import { formatNumber, formatShortDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { m } from '@/paraglide/messages.js';
import {
  compactSetText,
  exerciseName,
  logKind,
  recordValueText,
} from '@/workout/display';
import type { WorkoutExercise } from '@/workout/session';
import { useWorkoutSummary, type WorkoutSummary } from '@/workout/summary';

/**
 * Trang tóm tắt ngay sau khi kết thúc buổi (UC10 bước 1; prototypes/workout-log ›
 * `showSummary`). Địa chỉ riêng theo id buổi và dựng lại từ dữ liệu đã lưu, nên reload hay
 * khôi phục tab vẫn thấy tóm tắt; mở app mới thì vào Today như thường. Chạy được offline.
 */
export function WorkoutSummaryPage() {
  const { sessionId = '' } = useParams();
  const summary = useWorkoutSummary(sessionId);
  if (summary === undefined) return null;
  // Không có buổi này, đã xoá hay chưa kết thúc: về Today (buổi đang mở có thanh tiếp tục).
  if (summary === null) return <Navigate to="/" replace />;
  return <Summary summary={summary} />;
}

/** Số lớn của dải tóm tắt: 132px, thu nhỏ theo số chữ số (DESIGN.md › Bib). */
function bibSize(value: number): string {
  const length = formatNumber(value).length;
  if (length <= 2) return 'text-bib';
  return length === 3 ? 'text-bib-lg' : 'text-bib-md';
}

function Summary({ summary }: { summary: WorkoutSummary }) {
  const navigate = useNavigate();
  const { session, day, exercises, workingSets, minutes, records } = summary;
  const name = day?.name ?? m.log_freestyle();
  const stats = [
    [workingSets, m.history_stat_sets()],
    [minutes, m.history_stat_minutes()],
  ] as const;

  return (
    <AppShell
      className="pt-[calc(var(--safe-top)+8px)]"
      foot={
        <Foot
          dock={
            <Button
              variant="ink"
              size="go"
              onClick={() => void navigate('/', { replace: true })}
            >
              {m.summary_home()}
            </Button>
          }
        />
      }
    >
      <Bib aria-label={m.summary_label()}>
        <div className="flex min-h-14 items-center gap-2.5 bg-ink py-1.5 pr-4 pl-4 text-tyvek">
          <span className="line-clamp-2 min-w-0 flex-1 label-caps">
            {m.log_done_name({ name })}
          </span>
          <b className="text-num leading-none numeral">
            {formatShortDate(new Date(session.endedAt ?? session.startedAt))}
          </b>
        </div>
        <dl className="grid grid-cols-2 items-start gap-2 p-4">
          {stats.map(([value, label]) => (
            <div key={label} className="flex flex-col">
              <dd className={cn('leading-[0.9] numeral', bibSize(value))}>
                {formatNumber(value)}
              </dd>
              <dt className="order-last mt-1.5 label-caps">{label}</dt>
            </div>
          ))}
        </dl>
      </Bib>

      {records.length > 0 && (
        <ul
          aria-label={m.summary_prs_label()}
          className="overflow-hidden rounded-md bg-ink px-4 py-1 text-tyvek"
        >
          {records.map(({ key, exercise, set, record }) => (
            <li
              key={key}
              className="flex min-h-14 items-center gap-3 border-t border-[#2a2a2a] first:border-t-0"
            >
              <b>{m.summary_pr_row({ name: exerciseName(exercise) })}</b>
              <span className="ml-auto text-num leading-none whitespace-nowrap text-orange numeral">
                {recordValueText(
                  logKind(exercise),
                  record,
                  set.weightValue,
                  set.reps,
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      <SyncBox summary={summary} />

      <ul
        aria-label={m.summary_exercises_label()}
        className="overflow-hidden rounded-md bg-tyvek"
      >
        {exercises.map((item) => (
          <ExerciseRow key={item.row.id} item={item} />
        ))}
      </ul>
    </AppShell>
  );
}

/**
 * Hộp đồng bộ theo outbox thật: còn sự kiện chưa đẩy thì offline là "Saved on this device",
 * online là "Syncing"; đẩy hết thì "Synced".
 */
function SyncBox({ summary }: { summary: WorkoutSummary }) {
  const { online } = useSyncStatus();
  const { pending, pendingSets } = summary;
  let title: string;
  let body: string;
  let icon = <SyncedIcon aria-hidden />;
  let tone = 'bg-green text-on-signal';
  if (pending === 0) {
    title = m.sync_synced();
    body = m.summary_sync_done_body();
  } else if (!online) {
    title = m.summary_sync_saved();
    body =
      pendingSets > 0
        ? m.summary_sync_saved_body({ count: pendingSets })
        : m.summary_sync_saved_body_plain();
    icon = <OfflineIcon aria-hidden />;
    tone = 'bg-ink text-tyvek';
  } else {
    title =
      pendingSets > 0
        ? m.summary_sync_syncing({ count: pendingSets })
        : m.sync_syncing();
    body = m.summary_sync_syncing_body();
    tone = 'border-2 border-ink bg-tyvek text-ink';
  }
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-md bg-tyvek p-4"
    >
      <span
        className={cn(
          'grid size-9 flex-none place-items-center rounded-full [&_svg]:size-5',
          tone,
        )}
      >
        {icon}
      </span>
      <p>
        <b className="block">{title}</b>
        {body}
      </p>
    </div>
  );
}

/**
 * Một bài đã tập: các set đã ghi ("80×8 · 80×8") và số set bỏ qua. Số set dự định chỉ có ở
 * target của ngày tập (màn ghi buổi giữ số set thêm tay trong trạng thái giao diện), nên bài
 * ad hoc chỉ báo "Skipped" khi chưa ghi set nào.
 */
function ExerciseRow({ item }: { item: WorkoutExercise }) {
  const kind = logKind(item);
  const done = item.sets.filter((s) => s.setType === 'working');
  const left = item.target
    ? Math.max(0, item.target.targetSets - done.length)
    : 0;
  let skipped: string | null = null;
  if (kind !== 'unsupported') {
    if (done.length === 0) skipped = m.summary_skipped_all();
    else if (left > 0) skipped = m.summary_skipped({ count: left });
  }
  return (
    <Row asChild className="flex-wrap gap-y-1 py-2.5">
      <li>
        <span className="min-w-0 flex-1 font-semibold">
          {exerciseName(item)}
        </span>
        {done.length > 0 && (
          <span className="text-num leading-none numeral">
            {done
              .map((s) => compactSetText(kind, s.weightValue, s.reps))
              .join(' · ')}
          </span>
        )}
        {skipped && (
          <span className="w-full text-label font-bold tracking-[0.06em] uppercase">
            {skipped}
          </span>
        )}
      </li>
    </Row>
  );
}
