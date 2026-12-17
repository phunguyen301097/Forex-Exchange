// Bảng điện đọc /api/rates/today (số bot đã lưu trong CSDL). Trang đang mở thì đọc lại theo chu kỳ trong tham số hệ thống.
// Dữ liệu giữ trong TanStack Query (khoá qk.ratesToday); mọi màn dùng chung một bản, một lần gọi.
import { useQuery } from '@tanstack/react-query';
import { CFG } from '../../core/config.ts';
import { get } from '../../core/api/client.ts';
import { queryClient, qk } from '../../core/api/query-client.ts';
import type { RatesToday } from '../../../shared/contracts/rates.ts';
import { ratesPath } from '../../core/store/data.ts';

export interface LiveState { data?: RatesToday; loading: boolean; refreshing: boolean; err: string | null; at?: Date }

// xem không đăng nhập thì đọc public/rates/today (đã lọc ở máy chủ)
const fetchToday = () => get<RatesToday>(ratesPath('rates/today'));

// Lúc mở ứng dụng: main.tsx gọi rates/today song song với bootstrap rồi đưa kết quả vào đây để Bảng điện vẽ ngay
export function primeLive(p: Promise<RatesToday>): void {
  if (queryClient.getQueryData(qk.ratesToday)) return;
  queryClient.fetchQuery({ queryKey: qk.ratesToday, queryFn: () => p }).catch(() => {});
}

export const loadLive = () => queryClient.refetchQueries({ queryKey: qk.ratesToday });

export function useLive(): LiveState {
  const q = useQuery({
    queryKey: qk.ratesToday,
    queryFn: fetchToday,
    staleTime: 30_000, // mở lại trang trong 30 giây thì dùng số vừa đọc
    refetchInterval: Math.max(1, CFG.liveRefreshMinutes || 5) * 60_000,
  });
  return {
    data: q.data,
    loading: q.isPending,
    refreshing: q.isFetching,
    err: q.error ? q.error.message : null,
    at: q.dataUpdatedAt ? new Date(q.dataUpdatedAt) : undefined,
  };
}
