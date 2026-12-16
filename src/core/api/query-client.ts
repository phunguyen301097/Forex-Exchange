// Bộ nhớ đệm dữ liệu máy chủ phía trình duyệt (TanStack Query). Một QueryClient cho cả ứng dụng.
// Mặc định: không tự thử lại (lỗi hiện ngay như trước), không đọc lại khi chuyển tab trình duyệt.
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: 0 } },
});

// Khoá truy vấn dùng chung, để chỗ làm mới và chỗ đọc gọi cùng một tên.
export const qk = {
  bootstrap: ['bootstrap'] as const,
  ratesToday: ['rates', 'today'] as const,
  adminAll: ['admin'] as const,
  history: ['rates', 'history'] as const,
  news: (hours: number) => ['news', hours] as const,
  admin: (path: string) => ['admin', path] as const,
};
