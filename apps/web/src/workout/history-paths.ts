import type { LoadInput } from '@fitness/contract';

/** History › PRs: kỷ lục mới nhất của từng bài (UC20 bước 3). */
export const HISTORY_PRS_PATH = '/history/prs';

/**
 * History › một bài (prototypes/history › exerciseView): biểu đồ e1RM, kỷ lục và các buổi của
 * bài. `loadInput` chọn sẵn cách ghi tạ khi bài có nhiều cách ghi (không có thì lấy cách mới nhất).
 */
export function historyExercisePath(
  exerciseId: string,
  loadInput?: LoadInput,
): string {
  return `/history/exercises/${exerciseId}${loadInput ? `?load=${loadInput}` : ''}`;
}
