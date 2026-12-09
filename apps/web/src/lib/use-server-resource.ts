import * as React from 'react';

import { useSyncStatus } from '@/hooks/use-sync-status';
import { ApiError } from '@/lib/errors';

export type ServerResource<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  /** Không tới được server: dữ liệu này cần mạng (không có bản trên máy). */
  | { status: 'offline' }
  | { status: 'error' };

/**
 * Dữ liệu tổng hợp trên server, không cache trên máy (UC19, UC20): offline thì báo cần mạng, có
 * mạng lại (sự kiện `online`) thì tự tải lại. Tải mỗi lần mở màn, và lại lần nữa khi outbox
 * vừa đẩy hết, để buổi vừa xong hiện ngay. `fetcher` phải ổn định giữa các lần render
 * (`useCallback` hay hằng số), vì đổi `fetcher` là tải lại.
 */
export function useServerResource<T>(fetcher: () => Promise<T>): {
  state: ServerResource<T>;
  retry: () => void;
} {
  const [state, setState] = React.useState<ServerResource<T>>({
    status: 'loading',
  });
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    fetcher().then(
      (data) => {
        if (!cancelled) setState({ status: 'ready', data });
      },
      (error: unknown) => {
        if (cancelled) return;
        const offline = error instanceof ApiError && error.code === 'network';
        setState({ status: offline ? 'offline' : 'error' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [fetcher, attempt]);

  // Buổi vừa xong có thể còn trong outbox lúc mở màn: đẩy hết lên server thì tải lại.
  const { pending } = useSyncStatus();
  const hadPending = React.useRef(pending > 0);
  React.useEffect(() => {
    if (pending > 0) hadPending.current = true;
    else if (hadPending.current) {
      hadPending.current = false;
      setAttempt((a) => a + 1);
    }
  }, [pending]);

  const ready = state.status === 'ready';
  React.useEffect(() => {
    if (ready) return;
    const onOnline = () => setAttempt((a) => a + 1);
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [ready]);

  return { state, retry: () => setAttempt((a) => a + 1) };
}
