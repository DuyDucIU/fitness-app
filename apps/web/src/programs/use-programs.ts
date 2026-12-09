import type { ProgramDetail, ProgramsResponse } from '@fitness/contract';
import * as React from 'react';

import { type ProgramsApi, programsApi } from '@/lib/api';
import {
  type ServerResource,
  useServerResource,
} from '@/lib/use-server-resource';

/** REST program; test thay bằng bản giả qua context này. */
export const ProgramsApiContext = React.createContext<ProgramsApi>(programsApi);

/** Danh sách program từ server (UC24): cần mạng, xem `useServerResource`. */
export function usePrograms(): {
  state: ServerResource<ProgramsResponse>;
  retry: () => void;
} {
  const api = React.useContext(ProgramsApiContext);
  return useServerResource(React.useCallback(() => api.list(), [api]));
}

/** Chi tiết một program từ server: cần mạng, xem `useServerResource`. */
export function useProgram(id: string | undefined): {
  state: ServerResource<ProgramDetail>;
  retry: () => void;
} {
  const api = React.useContext(ProgramsApiContext);
  return useServerResource(
    React.useCallback(() => api.detail(id ?? ''), [api, id]),
  );
}
