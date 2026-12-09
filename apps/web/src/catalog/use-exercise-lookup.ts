import * as React from 'react';

import { exerciseNames } from '@/catalog/display';
import { useCatalog } from '@/catalog/use-catalog';
import { getLocale } from '@/lib/i18n';

/** Tên bài theo ngôn ngữ UI; bài không còn trong catalog trên máy thì để trống. */
export function useExerciseLookup() {
  const catalog = useCatalog();
  return React.useMemo(() => {
    const byId = new Map((catalog ?? []).map((e) => [e.id, e]));
    const locale = getLocale();
    return {
      get: (id: string) => byId.get(id),
      name: (id: string) => {
        const exercise = byId.get(id);
        return exercise ? exerciseNames(exercise, locale).name : '…';
      },
    };
  }, [catalog]);
}
