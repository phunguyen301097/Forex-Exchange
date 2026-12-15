import React, { createContext, useContext } from 'react';
import { Flex, Typography, Tag, Tooltip, Button } from 'antd';
import { S, flagColor, QT06, fmt } from './data.js';
import { TODAY, dmy } from './config.js';

// Quy ước màu cố định theo đề xuất P.ĐTTC, dùng chung mọi màn: tỷ giá tăng (nội tệ yếu đi) là đỏ kèm dấu +,
// tỷ giá giảm (nội tệ mạnh lên) là xanh kèm dấu −. Không còn tuỳ chọn kiểu bảng chứng khoán.
export const UP = '#eb6263', DN = '#0aac23', FLAT = '#d28e05'; // đỏ tăng, xanh giảm, vàng bằng tham chiếu (quy tắc P.ĐTTC)
export const MUTED = '#8c8c8c';
export const chCol = v => (v == null || isNaN(v) ? MUTED : v > 0 ? UP : v < 0 ? DN : FLAT); // chưa có số thì xám, không tô vàng
export const signed = (v, d = 0) => (v == null || isNaN(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d));
export const signedPct = (v, d = 2) => (v == null || isNaN(v) ? '–' : signed(v, d) + '%');

export const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);
export const go = k => { window.location.hash = k; };

// Màu chuỗi theo bảng màu tham chiếu (thứ tự cố định, không xoay vòng)
export const SER = {
  light: { buy: '#257de0', sell: '#f47230', mid: '#00b894', free: '#f2a600', plan: '#666666', grid: '#e8e8e8', axis: '#8c8c8c' },
  dark: { buy: '#338ced', sell: '#e76624', mid: '#00a888', free: '#d28e05', plan: '#9c9c9c', grid: '#303030', axis: '#8c8c8c' },
};
export const useSer = () => SER[useStore().dark ? 'dark' : 'light'];

export function PageHead({ title, tn, desc, extra }) {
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

export function DevTag({ v }) {
  if (v == null || isNaN(v)) return <span>–</span>;
  const a = Math.abs(v), t = S.thr;
  const c = a >= t.planBad ? 'error' : a >= t.planWarn ? 'warning' : 'success';
  return <Tag color={c} className="num">{(v > 0 ? '+' : '') + v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%</Tag>;
}
// Nhãn hiển thị cho người dùng nghiệp vụ; lý do kỹ thuật chỉ ở khu Quản trị.
const FLAG_LBL = { 'Lỗi nguồn': 'Chưa có số' };
export const FlagTag = ({ f }) => f === 'Không niêm yết' || f === 'Lỗi nguồn'
  ? <Tooltip title={f === 'Lỗi nguồn' ? 'Nguồn chưa có số hôm nay; giữ số ngày gần nhất theo QT06 cho tới khi chuyên viên nhập bù' : QT06}><Tag color={f === 'Lỗi nguồn' ? 'warning' : flagColor(f)}>{FLAG_LBL[f] || f}</Tag></Tooltip>
  : <Tag color={flagColor(f)}>{f}</Tag>;

export const canEdit = role => role === 'cv';
export function EditBtn({ role, children, ...p }) {
  const ok = canEdit(role);
  const b = <Button {...p} disabled={!ok || p.disabled}>{children}</Button>;
  return ok ? b : <Tooltip title={role === 'admin' ? 'Quản trị xem được nhưng không sửa số liệu nghiệp vụ' : 'Chỉ Chuyên viên P.ĐTTC thao tác được'}>{b}</Tooltip>;
}

export function logAct(user, type, a) {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  S.act.unshift({ t: `${dmy(TODAY)} ${p(d.getHours())}:${p(d.getMinutes())}`, u: user, type, a });
}

export function ItemList({ items, empty }) {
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
