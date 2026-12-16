import React, { createContext, useContext, useEffect, useState } from 'react';
import { Flex, Typography, Tag, Tooltip, Button, Table, List } from 'antd';
import { S, flagColor, QT06, fmt } from './data.js';
import { TODAY, dmy, CFG } from './config.js';

// Quy ước màu cố định theo đề xuất P.ĐTTC, dùng chung mọi màn: tỷ giá tăng (nội tệ yếu đi) là đỏ kèm dấu +,
// tỷ giá giảm (nội tệ mạnh lên) là xanh kèm dấu −. Không còn tuỳ chọn kiểu bảng chứng khoán.
export const UP = '#eb6263', DN = '#0aac23', FLAT = '#d28e05'; // đỏ tăng, xanh giảm, vàng bằng tham chiếu (quy tắc P.ĐTTC)
export const MUTED = '#8c8c8c';
export const chCol = v => (v == null || isNaN(v) ? MUTED : v > 0 ? UP : v < 0 ? DN : FLAT); // chưa có số thì xám, không tô vàng
export const signed = (v, d = 0) => (v == null || isNaN(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d));
export const signedPct = (v, d = 2) => (v == null || isNaN(v) ? '–' : signed(v, d) + '%');

// Lệch nhiều: chữ đậm, nền tô nhạt cùng màu chiều, ở mọi màn. Ngưỡng theo loại số, lấy từ Quản trị › Ngưỡng (không viết cứng):
// day = biến động một ngày; long = kỳ dài (1 tuần, 1 tháng, đầu năm, cùng kỳ, so hôm nay của dự báo); plan = lệch kế hoạch (mức cần giải trình).
export const thrOf = k => { const t = S.thr, v = k === 'plan' ? t.planBad : k === 'day' ? t.day : t.long; return v == null || isNaN(v) ? Infinity : v; };
export const isBig = (p, k) => p != null && !isNaN(p) && Math.abs(p) >= thrOf(k);
const BG_UP = 'rgba(235,98,99,.16)', BG_DN = 'rgba(10,172,35,.16)';
export function chStyle(v, k, p) {
  const c = chCol(v);
  if (!k || !v || !isBig(p === undefined ? v : p, k)) return { color: c };
  return { color: c, fontWeight: 700, background: v > 0 ? BG_UP : BG_DN, borderRadius: 4, padding: '0 4px' };
}
/** Một con số tăng giảm có dấu, màu, tô đậm khi vượt ngưỡng; dùng ở mọi màn để cùng một quy ước. */
export const Chg = ({ v, k, p, d = 2, unit = '%' }) => <span className="num" style={chStyle(v, k, p)}>{v == null || isNaN(v) ? '–' : signed(v, d) + unit}</span>;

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
  // màu theo dấu như mọi số tăng giảm; từ mức cần theo dõi thì có viền, từ mức cần giải trình thì đậm và có nền
  const warn = v !== 0 && Math.abs(v) >= (S.thr.planWarn ?? Infinity) && !isBig(v, 'plan');
  return <span className="num" style={{ ...chStyle(v, 'plan'), padding: '0 5px', borderRadius: 4, border: '1px solid ' + (warn ? chCol(v) : 'transparent') }}>{signedPct(v)}</span>;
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

// Độ rộng màn hình theo điểm chuyển trong CFG.ui. Mọi màn dùng hook này, không tự đặt media query riêng.
export const MQ = {
  mobile: `(max-width: ${CFG.ui.mobileMax + 0.98}px)`,
  tablet: `(min-width: ${CFG.ui.mobileMax + 1}px) and (max-width: ${CFG.ui.tabletMax + 0.98}px)`,
  narrow: `(max-width: ${CFG.ui.menuCollapseMax + 0.98}px)`,
};
const mm = q => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches;
export function useMedia(q) {
  const [v, setV] = useState(() => mm(q));
  useEffect(() => {
    const l = window.matchMedia?.(q); if (!l) return;
    const f = e => setV(e.matches); setV(l.matches);
    l.addEventListener?.('change', f); return () => l.removeEventListener?.('change', f);
  }, [q]);
  return v;
}
export const useMobile = () => useMedia(MQ.mobile);

// Bảng dùng chung: máy tính và máy tính bảng là bảng antd như cũ; điện thoại hiện mỗi dòng thành một thẻ,
// cột đầu làm tiêu đề thẻ, các cột còn lại là cặp nhãn: giá trị. Bảng dạng ma trận (heatmap, đối chiếu) đặt mobile="scroll" để giữ bảng và cuộn ngang.
const leafCols = (cols, group) => cols.flatMap(c => (c.children ? leafCols(c.children, c.title) : [{ ...c, group }]));
const cellOf = (c, r, i) => { const v = Array.isArray(c.dataIndex) ? c.dataIndex.reduce((o, k) => o?.[k], r) : c.dataIndex != null ? r[c.dataIndex] : undefined; return c.render ? c.render(v, r, i) : v; };
const rkey = (rowKey, r, i) => (typeof rowKey === 'function' ? rowKey(r) : r[rowKey || 'key'] ?? i);
export function RTable({ mobile = 'cards', ...p }) {
  const isM = useMobile();
  if (!isM || mobile !== 'cards') return <Table {...p} scroll={isM && mobile === 'scroll' ? { x: 'max-content', ...p.scroll } : p.scroll} />;
  const cols = leafCols(p.columns || []).filter(c => !c.hidden);
  const [head, ...rest] = cols;
  const pg = p.pagination && typeof p.pagination === 'object' ? { pageSize: p.pagination.pageSize || 10, size: 'small', align: 'center', showSizeChanger: false } : false;
  return (
    <List className="mcards" dataSource={p.dataSource || []} pagination={pg} locale={p.locale} rowKey={(r) => rkey(p.rowKey, r, (p.dataSource || []).indexOf(r))}
      renderItem={(r, i) => {
        const ev = p.onRow ? p.onRow(r, i) : {};
        return (
          <div className={'mcard' + (ev.onClick ? ' clickable-row' : '')} onClick={ev.onClick}>
            {head && <div className="mhead">{cellOf(head, r, i)}</div>}
            <div className="mgrid">
              {rest.map((c, k) => (c.title ? (
                <React.Fragment key={c.key || c.dataIndex || k}>
                  <div className="mlab">{c.group ? <>{c.group} · </> : null}{c.title}</div>
                  <div className="mval">{cellOf(c, r, i)}</div>
                </React.Fragment>
              ) : (
                // cột không tiêu đề (thường là nút thao tác): chiếm cả dòng, xuống hàng khi chật
                <div key={c.key || c.dataIndex || k} className="mfull">{cellOf(c, r, i)}</div>
              )))}
            </div>
          </div>
        );
      }} />
  );
}

// Chiều cao biểu đồ: điện thoại dùng CFG.ui.chartHeightMobile nếu biểu đồ cao hơn mức đó.
export const useChartH = h => (useMobile() ? Math.min(h, CFG.ui.chartHeightMobile) : h);
