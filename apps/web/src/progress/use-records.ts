import type { RecordsQuery, RecordsResponse } from '@fitness/contract';
import * as React from 'react';

import { api } from '@/lib/api';
import { useServerResource } from '@/lib/use-server-resource';

/** GET /v1/records; test thay bằng hàm giả qua context này. */
export const RecordsFetchContext = React.createContext<
  (query?: RecordsQuery) => Promise<RecordsResponse>
>(api.records);

/**
 * PR chuẩn của user từ server (UC17 bước 4, UC20 bước 3), mới nhất trước; cần mạng. Một bài thì
 * truyền `exerciseId`.
 */
export function useRecords(exerciseId?: string) {
  const fetchRecords = React.useContext(RecordsFetchContext);
  const fetcher = React.useCallback(
    () => fetchRecords(exerciseId ? { exerciseId } : {}),
    [fetchRecords, exerciseId],
  );
  return useServerResource(fetcher);
}
