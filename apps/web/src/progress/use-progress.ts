import type { ProgressResponse } from '@fitness/contract';
import * as React from 'react';

import { api } from '@/lib/api';
import {
  type ServerResource,
  useServerResource,
} from '@/lib/use-server-resource';

/** GET /v1/progress; test thay bằng hàm giả qua context này. */
export const ProgressFetchContext = React.createContext<
  () => Promise<ProgressResponse>
>(api.progress);

export type ProgressState = ServerResource<ProgressResponse>;

/** Số liệu biểu đồ tiến độ (UC19) từ server: cần mạng, xem `useServerResource`. */
export function useProgress(): {
  state: ProgressState;
  retry: () => void;
} {
  return useServerResource(React.useContext(ProgressFetchContext));
}
