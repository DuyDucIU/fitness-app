import type { PersonalRecord } from '@fitness/contract';
import * as React from 'react';
import { Link } from 'react-router';

import { exerciseNames } from '@/catalog/display';
import { useCatalog } from '@/catalog/use-catalog';
import { Block, Row, RowEnd, RowTitle, RowValue } from '@/components/block';
import { Alert } from '@/components/empty-state';
import { AlertIcon, PlayIcon } from '@/components/icons';
import { Note } from '@/components/text';
import { Button } from '@/components/ui/button';
import { formatShortDate } from '@/lib/format';
import { getLocale } from '@/lib/i18n';
import { m } from '@/paraglide/messages.js';
import { NoticeBib } from '@/progress/progress-parts';
import { useRecords } from '@/progress/use-records';
import { HistoryTabs } from '@/routes/history';
import { RootScreen } from '@/routes/root-screens';
import {
  metricKind,
  personalRecordText,
  recordTypeLabel,
} from '@/workout/display';
import { historyExercisePath } from '@/workout/history-paths';

/** Kỷ lục mới nhất của mỗi bài; `records` đã xếp mới nhất trước. */
function latestPerExercise(records: PersonalRecord[]): PersonalRecord[] {
  const seen = new Set<string>();
  return records.filter((r) => {
    if (seen.has(r.exerciseId)) return false;
    seen.add(r.exerciseId);
    return true;
  });
}

/**
 * History › PRs (prototypes/history › prsView, UC20 bước 3): kỷ lục mới nhất của từng bài, theo
 * PR chuẩn trên server nên cần mạng (UC17 bước 4). PR tạm chưa đồng bộ chưa có ở đây.
 */
export function HistoryPrsPage() {
  const { state, retry } = useRecords();
  const catalog = useCatalog();
  const locale = getLocale();
  const latest = React.useMemo(
    () =>
      state.status === 'ready' ? latestPerExercise(state.data.records) : [],
    [state],
  );

  // Tên bài lấy từ catalog trên máy: chờ đọc xong để không hiện tên tạm.
  if (catalog === undefined) return null;
  const byId = new Map(catalog.map((e) => [e.id, e]));
  return (
    <RootScreen title={m.nav_history()} banner={<HistoryTabs />}>
      {state.status === 'offline' && (
        <NoticeBib
          title={m.prs_offline_title()}
          action={
            <Button variant="ink" onClick={retry}>
              {m.common_retry()}
            </Button>
          }
        >
          {m.prs_offline_body()}
        </NoticeBib>
      )}
      {state.status === 'error' && (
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
      {state.status === 'ready' &&
        (latest.length === 0 ? (
          <NoticeBib
            title={m.prs_empty_title()}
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
            {m.prs_empty_body()}
          </NoticeBib>
        ) : (
          <>
            <Note>{m.prs_note()}</Note>
            <Block>
              <ul aria-label={m.prs_list_label()}>
                {latest.map((record) => {
                  const exercise = byId.get(record.exerciseId);
                  return (
                    <li
                      key={record.id}
                      className="border-t border-rule-soft first:border-t-0"
                    >
                      <Row asChild>
                        <Link
                          to={historyExercisePath(
                            record.exerciseId,
                            record.loadInput,
                          )}
                        >
                          <RowTitle
                            sub={`${recordTypeLabel(record.type)} · ${formatShortDate(new Date(record.achievedAt))}`}
                          >
                            {exercise
                              ? exerciseNames(exercise, locale).name
                              : m.log_unknown_exercise()}
                          </RowTitle>
                          <RowValue>
                            {personalRecordText(
                              metricKind(exercise?.metricType),
                              record,
                            )}
                          </RowValue>
                          <RowEnd chevron />
                        </Link>
                      </Row>
                    </li>
                  );
                })}
              </ul>
            </Block>
          </>
        ))}
    </RootScreen>
  );
}
