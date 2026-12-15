import React, { useCallback } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Alert } from 'antd';
import dayjs from 'dayjs';
import { TODAY, ymd } from '../../core/config.ts';
import { fmt } from '../../core/store/data.ts';
import { get } from '../../core/api/client.ts';
import { qk } from '../../core/api/query-client.ts';
import type { BotStatus } from '../../../shared/contracts/admin.ts';

export const LVL: Record<string, string> = { API: 'green', 'Đọc trang web': 'blue', 'Nhập tay': 'orange' };
export const TYPE: Record<string, string> = { 'Cấu hình': 'purple', 'Sửa số liệu': 'orange', 'Xuất file': 'blue', 'Đăng nhập': 'default', 'Dữ liệu': 'cyan', 'Kế hoạch': 'geekblue', 'Dự báo': 'green', 'Cảnh báo': 'gold', 'Người dùng': 'magenta' };
export const BST: Record<BotStatus, [string, string]> = { ok: ['success', 'Đọc được'], stale: ['warning', 'Chưa có số hôm nay'], blocked: ['error', 'Bị chặn'], format: ['orange', 'Lỗi định dạng'], browser: ['purple', 'Cần trình duyệt'], error: ['default', 'Lỗi kết nối'] };
export const KIND: Record<string, string> = { listed: 'Niêm yết', free: 'Giá tự do' };
export const dmyS = (s: string | null | undefined) => (s ? s.split('-').reverse().join('/') : '–');
export const bytes = (b: number | null | undefined) => (b == null ? '–' : b > 1e9 ? fmt(b / 1e9, 2) + ' GB' : fmt(b / 1e6, 1) + ' MB');
export const hmT = (v: string | null | undefined) => (v ? dayjs(ymd(TODAY) + ' ' + v) : null);

// Đọc một API của khu Quản trị qua TanStack Query (khoá qk.admin(path)); trả về [data, reload, err].
// Mở màn là đọc lại; đổi bộ lọc thì giữ số cũ trên màn cho tới khi số mới về.
export function useGet<T>(path: string): [T | null, () => Promise<unknown>, string | null] {
  const q = useQuery({ queryKey: qk.admin(path), queryFn: () => get<T>(path), refetchOnMount: 'always', placeholderData: keepPreviousData });
  const { refetch } = q;
  const reload = useCallback(() => refetch(), [refetch]);
  return [q.data ?? null, reload, q.error ? q.error.message : null];
}
export const ErrBox = ({ err }: { err: string | null }) => (err ? <Alert type="error" showIcon style={{ marginBottom: 16 }} title={err} /> : null);
