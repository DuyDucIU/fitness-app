import type { SetLog } from '@fitness/contract';
import { Link } from 'react-router';

import { Block, Row, RowEnd, RowTitle } from '@/components/block';
import { formatNumber, formatShortDate } from '@/lib/format';
import { m } from '@/paraglide/messages.js';
import { BlockHeading } from '@/progress/progress-parts';
import { exerciseName, setText } from '@/workout/display';
import type { HistoryWorkout } from '@/workout/history';

function recordedSet(set: SetLog): string {
  if (set.durationS !== null) return `${formatNumber(set.durationS)} s`;
  if (set.distanceM !== null) return `${formatNumber(set.distanceM)} m`;
  if (set.weightValue === null) return setText('reps', null, set.reps);
  return set.inputUnit
    ? `${formatNumber(set.weightValue)} ${set.inputUnit} × ${set.reps ?? '–'}`
    : setText('weight_reps', set.weightValue, set.reps);
}

const completedAt = ({ session }: HistoryWorkout) =>
  new Date(session.endedAt ?? session.startedAt);

/** Dữ liệu gốc đã lưu trên máy, gồm cả buổi chưa đồng bộ. */
export function SavedWorkouts({ workouts }: { workouts: HistoryWorkout[] }) {
  const sorted = workouts.toSorted(
    (a, b) => completedAt(b).getTime() - completedAt(a).getTime(),
  );
  return (
    <section
      aria-label={m.progress_saved_workouts()}
      className="rounded-md bg-tyvek"
    >
      <BlockHeading title={m.progress_saved_workouts()} />
      <Block>
        <ul>
          {sorted.map((workout) => (
            <li key={workout.session.id} className="border-t border-rule-soft">
              <Row asChild>
                <Link to={`/history/${workout.session.id}`}>
                  <RowTitle
                    sub={[
                      m.history_working_sets({ count: workout.workingSets }),
                      workout.unsynced && m.history_not_synced(),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  >
                    {formatShortDate(completedAt(workout))}
                  </RowTitle>
                  <RowEnd chevron />
                </Link>
              </Row>
              <dl className="grid gap-2 px-4 pb-3 text-label">
                {workout.exercises
                  .filter((item) => item.sets.length > 0)
                  .map((item) => (
                    <div key={item.row.id}>
                      <dt className="font-semibold">{exerciseName(item)}</dt>
                      <dd>{item.sets.map(recordedSet).join(' · ')}</dd>
                    </div>
                  ))}
              </dl>
            </li>
          ))}
        </ul>
      </Block>
    </section>
  );
}
