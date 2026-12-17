// Tin tức do bot thu thập và lưu trong CSDL; trang đọc /api/news. Số giờ nhìn lại và chu kỳ đọc lại lấy từ tham số hệ thống.
// Dữ liệu giữ trong TanStack Query (khoá qk.news); mở trang là đọc lại, trang mở thì đọc lại theo chu kỳ.
import { GUEST } from '../../core/store/data.ts';
import { useQuery } from '@tanstack/react-query';
import { CFG } from '../../core/config.ts';
import { get } from '../../core/api/client.ts';
import { queryClient, qk } from '../../core/api/query-client.ts';
import type { NewsItem, NewsList } from '../../../shared/contracts/news.ts';

export interface NewsState { data?: NewsList; loading: boolean; err: string | null }

export const loadNews = () => queryClient.refetchQueries({ queryKey: qk.news(CFG.news.lookbackHours) });

export function useNews(): NewsState {
  const hours = CFG.news.lookbackHours;
  const q = useQuery({
    queryKey: qk.news(hours),
    queryFn: () => get<NewsList>((GUEST ? 'public/news' : 'news') + '?hours=' + hours), // xem không đăng nhập: API công khai
    refetchOnMount: 'always',
    refetchInterval: Math.max(5, CFG.news.refreshMinutes || 30) * 60_000,
  });
  return { data: q.data, loading: q.isPending, err: q.error ? q.error.message : null };
}

export const newsItems = (s: NewsState | undefined): NewsItem[] => s?.data?.items || [];
const p2 = (n: number | string) => String(n).padStart(2, '0');
const VN = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hour12: false });
export const whenVN = (i: { at?: string | null } | null | undefined): string => {
  if (!i?.at) return '–';
  const p = Object.fromEntries(VN.formatToParts(new Date(i.at)).map(x => [x.type, x.value]));
  return `${p.hour}:${p.minute} ${p.day}/${p.month}`;
};
export { p2 };
