import React, { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useActionWith, type Action } from '../api/mutations.ts';
import type { ButtonProps, TableProps } from 'antd';
import { Flex, Typography, Tag, Tooltip, Button, Table, List, App as AntApp } from 'antd';
import { S, flagColor, QT06, fmt } from '../store/data.ts';
import { post } from '../api/client.ts';
import { CFG } from '../config.ts';
import type { Me, Role } from '../../../shared/contracts/auth.ts';

// Quy ước màu cố định theo đề xuất P.ĐTTC, dùng chung mọi màn: tỷ giá tăng (nội tệ yếu đi) là đỏ kèm dấu +,
// tỷ giá giảm (nội tệ mạnh lên) là xanh kèm dấu −. Không còn tuỳ chọn kiểu bảng chứng khoán.

export const UP = '#eb6263', DN = '#0aac23', FLAT = '#d28e05'; // đỏ tăng, xanh giảm, vàng bằng tham chiếu (quy tắc P.ĐTTC)
export const MUTED = '#8c8c8c';
export const chCol = (v: number | null | undefined) => (v == null || isNaN(v) ? MUTED : v > 0 ? UP : v < 0 ? DN : FLAT); // chưa có số thì xám, không tô vàng
export const signed = (v: number | null | undefined, d = 0) => (v == null || isNaN(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d));
export const signedPct = (v: number | null | undefined, d = 2) => (v == null || isNaN(v) ? '–' : signed(v, d) + '%');

// Lệch nhiều: chữ đậm, nền tô nhạt cùng màu chiều. Ngưỡng theo loại số, lấy từ Quản trị › Ngưỡng (không viết cứng):
// day = biến động một ngày (so hôm trước, so tham chiếu); long = kỳ dài (đầu tháng, đầu năm, cùng kỳ, 1 tuần...); plan = lệch kế hoạch (mức cần giải trình).
export type ThrKind = 'day' | 'long' | 'plan';
export const thrOf = (k: ThrKind): number => {
  const t = S.thr, v = k === 'plan' ? t.planBad : k === 'day' ? t.day : t.long;
  return v == null || isNaN(v) ? Infinity : v;
};
export const isBig = (pct: number | null | undefined, k: ThrKind) => pct != null && !isNaN(pct) && Math.abs(pct) >= thrOf(k);
const BG_UP = 'rgba(235,98,99,.16)', BG_DN = 'rgba(10,172,35,.16)';
/** Kiểu chữ cho một con số tăng giảm: màu theo dấu; vượt ngưỡng thì đậm và có nền. pct: % dùng để so ngưỡng (mặc định chính v). */
export function chStyle(v: number | null | undefined, k?: ThrKind, pct?: number | null): React.CSSProperties {
  const c = chCol(v);
  if (!k || !isBig(pct === undefined ? v : pct, k) || !v) return { color: c };
  return { color: c, fontWeight: 700, background: v > 0 ? BG_UP : BG_DN, borderRadius: 4, padding: '0 4px' };
}
/** Một con số tăng giảm có dấu, màu, tô đậm khi vượt ngưỡng. Dùng ở mọi màn để cùng một quy ước. */
export function Chg({ v, k, pct, d = 2, unit = '%', className }: { v: number | null | undefined; k?: ThrKind; pct?: number | null; d?: number; unit?: string; className?: string }) {
  return <span className={'num' + (className ? ' ' + className : '')} style={chStyle(v, k, pct)}>{v == null || isNaN(v) ? '–' : signed(v, d) + unit}</span>;
}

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
  /** đang xem không đăng nhập: chỉ Bảng điện và Biểu đồ, ẩn phần nội bộ (cờ nhập tay, nguồn, cảnh báo, kế hoạch, dự báo) */
  guest: boolean;
  /** mở màn đăng nhập (khi đang xem không đăng nhập) */
  onLogin: () => void;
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

/** Lệch so với kế hoạch (%): màu theo dấu như mọi số tăng giảm; từ mức cần theo dõi thì có viền, từ mức cần giải trình thì đậm và có nền. */
export function DevTag({ v }: { v: number | null | undefined }) {
  if (v == null || isNaN(v)) return <span>–</span>;
  const warn = v !== 0 && Math.abs(v) >= (S.thr.planWarn ?? Infinity) && !isBig(v, 'plan');
  const st = chStyle(v, 'plan');
  return <span className="num" style={{ ...st, padding: '0 5px', borderRadius: 4, border: '1px solid ' + (warn ? chCol(v) : 'transparent') }}>{signedPct(v)}</span>;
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

// Chạy một thao tác gọi API (mutation TanStack Query): báo thành công hoặc lỗi bằng thông báo của máy chủ, rồi làm mới dữ liệu.
export const useAction = (): Action => useActionWith(useStore().reload);

export interface ListItem { key: string | number; icon?: ReactNode; title: ReactNode; desc?: ReactNode; actions?: ReactNode }
export function ItemList({ items, empty }: { items: ListItem[]; empty: ReactNode }) {
  const mobile = useMobile();
  if (!items.length) return <Typography.Text type="secondary">{empty}</Typography.Text>;
  return (
    <div>
      {items.map((it, k) => (
        <Flex key={it.key} gap={12} align="flex-start" style={{ padding: '12px 0', borderTop: k ? '1px solid rgba(128,128,128,.18)' : 'none' }}>
          <div style={{ paddingTop: 2 }}>{it.icon}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600 }}>{it.title}</div>
            <Typography.Text type="secondary">{it.desc}</Typography.Text>
            {mobile && it.actions && <Flex gap={6} wrap style={{ marginTop: 8 }}>{it.actions}</Flex>}
          </div>
          {!mobile && <Flex gap={6} wrap justify="flex-end">{it.actions}</Flex>}
        </Flex>
      ))}
    </div>
  );
}

// Độ rộng màn hình theo điểm chuyển trong CFG.ui. Mọi màn dùng các hook này, không tự đặt media query riêng.
export const MQ = {
  mobile: `(max-width: ${CFG.ui.mobileMax + 0.98}px)`,
  tablet: `(min-width: ${CFG.ui.mobileMax + 1}px) and (max-width: ${CFG.ui.tabletMax + 0.98}px)`,
  narrow: `(max-width: ${CFG.ui.menuCollapseMax + 0.98}px)`,
};
const mm = (q: string) => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches;
export function useMedia(q: string): boolean {
  const [v, setV] = useState(() => mm(q));
  useEffect(() => {
    const l = window.matchMedia?.(q); if (!l) return;
    const f = (e: MediaQueryListEvent) => setV(e.matches); setV(l.matches);
    l.addEventListener?.('change', f); return () => l.removeEventListener?.('change', f);
  }, [q]);
  return v;
}
export const useMobile = () => useMedia(MQ.mobile);
// Chiều cao biểu đồ: điện thoại dùng CFG.ui.chartHeightMobile nếu biểu đồ cao hơn mức đó.
export const useChartH = (h: number) => (useMobile() ? Math.min(h, CFG.ui.chartHeightMobile) : h);

// Bảng dùng chung: máy tính và máy tính bảng là bảng antd như cũ; điện thoại hiện mỗi dòng thành một thẻ,
// cột đầu làm tiêu đề thẻ, các cột còn lại là cặp nhãn: giá trị; cột không tiêu đề (nút thao tác) chiếm cả dòng.
// Bảng dạng ma trận (heatmap, đối chiếu, tổng hợp tháng) đặt mobile="scroll" để giữ bảng và cuộn ngang.
interface LeafCol { key?: React.Key; title?: ReactNode; dataIndex?: string | number | readonly (string | number)[]; render?: (v: unknown, r: unknown, i: number) => ReactNode; hidden?: boolean; children?: LeafCol[]; group?: ReactNode }
const leafCols = (cols: LeafCol[], group?: ReactNode): LeafCol[] => cols.flatMap(c => (c.children ? leafCols(c.children, c.title) : [{ ...c, group }]));
const cellOf = (c: LeafCol, r: Record<string, unknown>, i: number): ReactNode => {
  const di = c.dataIndex;
  const v = Array.isArray(di) ? di.reduce<unknown>((o, k) => (o as Record<string | number, unknown> | undefined)?.[k], r) : di != null ? r[di as string] : undefined;
  return c.render ? c.render(v, r, i) : (v as ReactNode);
};
export function RTable<T extends object>({ mobile = 'cards', ...p }: TableProps<T> & { mobile?: 'cards' | 'scroll' }) {
  const isM = useMobile();
  if (!isM || mobile !== 'cards') return <Table<T> {...p} scroll={isM && mobile === 'scroll' ? { x: 'max-content', ...p.scroll } : p.scroll} />;
  const data = (p.dataSource || []) as readonly T[];
  const cols = leafCols((p.columns || []) as LeafCol[]).filter(c => !c.hidden);
  const [head, ...rest] = cols;
  const pg = p.pagination && typeof p.pagination === 'object' ? { pageSize: p.pagination.pageSize || 10, size: 'small' as const, align: 'center' as const, showSizeChanger: false } : false;
  const rk = (r: T, i: number): React.Key => {
    const k = p.rowKey;
    return typeof k === 'function' ? k(r, i) : ((r as Record<string, unknown>)[(k as string) || 'key'] as React.Key) ?? i;
  };
  return (
    <List<T> className="mcards" dataSource={data as T[]} pagination={pg} loading={!!p.loading} locale={p.locale?.emptyText != null ? { emptyText: p.locale.emptyText as ReactNode } : undefined} rowKey={r => rk(r, data.indexOf(r))}
      renderItem={(r, i) => {
        const ev = (p.onRow ? p.onRow(r, i) : {}) as { onClick?: React.MouseEventHandler<HTMLElement> };
        const row = r as Record<string, unknown>;
        return (
          <div className={'mcard' + (ev.onClick ? ' clickable-row' : '')} onClick={ev.onClick}>
            {head && <div className="mhead">{cellOf(head, row, i)}</div>}
            <div className="mgrid">
              {rest.map((c, k) => (c.title ? (
                <React.Fragment key={String(c.key ?? c.dataIndex ?? k)}>
                  <div className="mlab">{c.group ? <>{c.group} · </> : null}{c.title}</div>
                  <div className="mval">{cellOf(c, row, i)}</div>
                </React.Fragment>
              ) : (
                <div key={String(c.key ?? c.dataIndex ?? k)} className="mfull">{cellOf(c, row, i)}</div>
              )))}
            </div>
          </div>
        );
      }} />
  );
}
