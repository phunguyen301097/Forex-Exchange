import React, { createContext, useContext, type ReactNode } from 'react';
import type { ButtonProps } from 'antd';
import { Flex, Typography, Tag, Tooltip, Button, App as AntApp } from 'antd';
import { S, flagColor, QT06, fmt } from '../store/data.ts';
import { post } from '../api/client.ts';
import type { Me, Role } from '../../../shared/contracts/auth.ts';

// Quy ước màu cố định theo đề xuất P.ĐTTC, dùng chung mọi màn: tỷ giá tăng (nội tệ yếu đi) là đỏ kèm dấu +,
// tỷ giá giảm (nội tệ mạnh lên) là xanh kèm dấu −. Không còn tuỳ chọn kiểu bảng chứng khoán.

export const UP = '#eb6263', DN = '#0aac23', FLAT = '#d28e05'; // đỏ tăng, xanh giảm, vàng bằng tham chiếu (quy tắc P.ĐTTC)
export const MUTED = '#8c8c8c';
export const chCol = (v: number | null | undefined) => (v == null || isNaN(v) ? MUTED : v > 0 ? UP : v < 0 ? DN : FLAT); // chưa có số thì xám, không tô vàng
export const signed = (v: number | null | undefined, d = 0) => (v == null || isNaN(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d));
export const signedPct = (v: number | null | undefined, d = 2) => (v == null || isNaN(v) ? '–' : signed(v, d) + '%');

/** Ngữ cảnh chung của khung ứng dụng: người dùng, chế độ tối, trang đang mở, hàm tải lại dữ liệu. */
export interface AppCtx {
  role: Role;
  me: Me;
  dark: boolean;
  setDark: (v: boolean | ((x: boolean) => boolean)) => void;
  bump: () => void;
  reload: () => Promise<void>;
  route: string;
  param: string | null;
  onLogout: () => void;
}
export const Ctx = createContext<AppCtx | null>(null);
export const useStore = (): AppCtx => useContext(Ctx) as AppCtx;
export const go = (k: string) => { window.location.hash = k; };

// Màu chuỗi theo bảng màu tham chiếu (thứ tự cố định, không xoay vòng)
export const SER = {
  light: { buy: '#257de0', sell: '#f47230', mid: '#00b894', free: '#f2a600', plan: '#666666', grid: '#e8e8e8', axis: '#8c8c8c' },
  dark: { buy: '#338ced', sell: '#e76624', mid: '#00a888', free: '#d28e05', plan: '#9c9c9c', grid: '#303030', axis: '#8c8c8c' },
};
export const useSer = () => SER[useStore().dark ? 'dark' : 'light'];

export function PageHead({ title, tn, desc, extra }: { title: ReactNode; tn?: ReactNode; desc?: ReactNode; extra?: ReactNode }) {
  return (
    <Flex justify="space-between" align="flex-start" wrap gap={12} style={{ marginBottom: 16 }}>
      <div>
        <Flex align="center" gap={8} wrap>
          <Typography.Title level={3} style={{ margin: 0 }}>{title}</Typography.Title>
          {tn && <Tag color="blue" variant="filled">{tn}</Tag>}
        </Flex>
        {desc && <Typography.Text type="secondary">{desc}</Typography.Text>}
      </div>
      {extra && <Flex gap={8} wrap>{extra}</Flex>}
    </Flex>
  );
}

export function DevTag({ v }: { v: number | null | undefined }) {
  if (v == null || isNaN(v)) return <span>–</span>;
  const a = Math.abs(v), t = S.thr;
  const c = a >= (t.planBad ?? Infinity) ? 'error' : a >= (t.planWarn ?? Infinity) ? 'warning' : 'success';
  return <Tag color={c} className="num">{(v > 0 ? '+' : '') + v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%</Tag>;
}
// Nhãn hiển thị cho người dùng nghiệp vụ; lý do kỹ thuật chỉ ở khu Quản trị.
const FLAG_LBL: Record<string, string> = { 'Lỗi nguồn': 'Chưa có số' };
const FLAG_TIP: Record<string, string> = { 'Lỗi nguồn': 'Ngày này chưa có số; giữ số ngày gần nhất theo QT06 cho tới khi chuyên viên nhập bù', 'Không niêm yết': QT06, 'Chờ công bố': 'Nguồn chưa công bố số hôm nay; đang giữ số ngày gần nhất theo QT06' };
export const FlagTag = ({ f }: { f: string }) => FLAG_TIP[f]
  ? <Tooltip title={FLAG_TIP[f]}><Tag color={f === 'Lỗi nguồn' ? 'warning' : flagColor(f)}>{FLAG_LBL[f] || f}</Tag></Tooltip>
  : <Tag color={flagColor(f)}>{f}</Tag>;

export const canEdit = (role: Role | null | undefined) => role === 'cv';
export function EditBtn({ role, children, ...p }: ButtonProps & { role: Role | null | undefined }) {
  const ok = canEdit(role);
  const b = <Button {...p} disabled={!ok || p.disabled}>{children}</Button>;
  return ok ? b : <Tooltip title={role === 'admin' ? 'Quản trị xem được nhưng không sửa số liệu nghiệp vụ' : 'Chỉ Chuyên viên P.ĐTTC thao tác được'}>{b}</Tooltip>;
}

// Ghi nhật ký "Xuất file" (máy chủ ghi các thao tác khác ngay trong API tương ứng)
export const logExport = (what: string) => post('log/export', { what }).catch(() => {});

// Chạy một thao tác gọi API: báo thành công hoặc lỗi bằng thông báo của máy chủ, rồi tải lại dữ liệu nếu cần.
export function useAction() {
  const { message } = AntApp.useApp();
  const { reload } = useStore();
  return async <T,>(fn: () => Promise<T>, ok?: string | ((r: T) => string) | null, { refresh = true }: { refresh?: boolean } = {}): Promise<T> => {
    try {
      const r = await fn();
      if (refresh) await reload();
      if (ok) message.success(typeof ok === 'function' ? ok(r) : ok);
      return r;
    } catch (e) { message.error((e as Error).message); throw e; }
  };
}

export interface ListItem { key: string | number; icon?: ReactNode; title: ReactNode; desc?: ReactNode; actions?: ReactNode }
export function ItemList({ items, empty }: { items: ListItem[]; empty: ReactNode }) {
  if (!items.length) return <Typography.Text type="secondary">{empty}</Typography.Text>;
  return (
    <div>
      {items.map((it, k) => (
        <Flex key={it.key} gap={12} align="flex-start" style={{ padding: '12px 0', borderTop: k ? '1px solid rgba(128,128,128,.18)' : 'none' }}>
          <div style={{ paddingTop: 2 }}>{it.icon}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600 }}>{it.title}</div>
            <Typography.Text type="secondary">{it.desc}</Typography.Text>
          </div>
          <Flex gap={6} wrap justify="flex-end">{it.actions}</Flex>
        </Flex>
      ))}
    </div>
  );
}
