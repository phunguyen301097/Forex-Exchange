// Thao tác ghi (command) qua TanStack Query: mỗi lần lưu là một mutation; lưu xong thì làm mới song song
// dữ liệu ban đầu (bootstrap, nếu cần), các màn Quản trị đang mở (khoá qk.admin) và bảng điện (qk.ratesToday).
// TanStack chỉ đọc lại truy vấn đang hiện trên màn; truy vấn khác đánh dấu cũ, mở màn thì tự đọc lại.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { App as AntApp } from 'antd';
import { qk } from './query-client.ts';

export interface ActionOptions { refresh?: boolean }
export type Action = <T>(fn: () => Promise<T>, ok?: string | ((r: T) => string) | null, opts?: ActionOptions) => Promise<T>;

/** reload: tải lại dữ liệu ban đầu và vẽ lại (do App cung cấp). */
export function useActionWith(reload: () => Promise<void>): Action {
  const { message } = AntApp.useApp();
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn() });
  return async <T,>(fn: () => Promise<T>, ok?: string | ((r: T) => string) | null, { refresh = true }: ActionOptions = {}): Promise<T> => {
    try {
      const r = (await m.mutateAsync(fn)) as T;
      await Promise.all([
        refresh ? reload() : null,
        qc.invalidateQueries({ queryKey: qk.adminAll }),
        qc.invalidateQueries({ queryKey: qk.ratesToday }),
      ]);
      if (ok) message.success(typeof ok === 'function' ? ok(r) : ok);
      return r;
    } catch (e) { message.error((e as Error).message); throw e; }
  };
}
