import type { CatalogExercise } from '@fitness/contract';
import { searchExercises } from '@fitness/engine';
import * as React from 'react';

import { exerciseNames } from '@/catalog/display';
import { useCatalog } from '@/catalog/use-catalog';
import { Block, Row, RowTitle } from '@/components/block';
import { EmptyState } from '@/components/empty-state';
import { SearchInput } from '@/components/field';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { getLocale } from '@/lib/i18n';
import { m } from '@/paraglide/messages.js';
import { useLoggedExercises } from '@/workout/history';

/**
 * Sheet "Workouts with…" (prototypes/history › pick-ex, UC20 bước 1): chọn một bài đã tập để lọc
 * danh sách buổi. Chỉ liệt kê bài có trong buổi đã kết thúc; tìm khớp không dấu trên catalog
 * trên máy nên chạy được khi offline.
 */
export function ExerciseFilterSheet({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (exercise: CatalogExercise) => void;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [query, setQuery] = React.useState('');
  const catalog = useCatalog();
  const logged = useLoggedExercises();

  const counts = React.useMemo(
    () => new Map(logged?.map((l) => [l.exerciseId, l.workouts])),
    [logged],
  );
  const matches = React.useMemo(
    () =>
      catalog
        ? searchExercises(
            query,
            catalog.filter((e) => counts.has(e.id)),
          )
        : undefined,
    [catalog, counts, query],
  );
  const locale = getLocale();

  let body: React.ReactNode = null;
  if (matches && counts.size === 0) {
    body = <EmptyState>{m.history_filter_picker_none()}</EmptyState>;
  } else if (matches && matches.length === 0) {
    body = (
      <EmptyState>
        {m.history_filter_picker_empty({ query: query.trim() })}
      </EmptyState>
    );
  } else if (matches) {
    body = (
      <ul aria-label={m.plans_library_results()}>
        {matches.map(({ exercise }) => (
          <li
            key={exercise.id}
            className="border-t border-rule-soft first:border-t-0"
          >
            <Row asChild className="border-t-0">
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  onPick(exercise);
                }}
              >
                <RowTitle>
                  <span data-slot="exercise-name">
                    {exerciseNames(exercise, locale).name}
                  </span>
                </RowTitle>
                <span className="ml-auto flex-none text-label">
                  {m.history_filter_workouts({
                    count: counts.get(exercise.id) ?? 0,
                  })}
                </span>
              </button>
            </Row>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        aria-describedby={undefined}
        className="h-[88dvh]"
        onOpenAutoFocus={(event) => {
          // Mở sheet là để gõ tìm: focus ô tìm thay vì nút đóng.
          event.preventDefault();
          inputRef.current?.focus();
        }}
      >
        <SheetHeader>
          <SheetTitle>{m.history_filter_picker_title()}</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-4 [&>*]:flex-none">
          <SearchInput
            ref={inputRef}
            aria-label={m.history_filter_picker_search()}
            placeholder={m.history_filter_picker_placeholder()}
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Block className="mt-3">{body}</Block>
        </div>
      </SheetContent>
    </Sheet>
  );
}
