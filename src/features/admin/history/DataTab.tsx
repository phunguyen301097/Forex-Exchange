// Quản trị › Dữ liệu tỷ giá › Dữ liệu: xem từng dòng số theo bộ lọc, cờ đáng ngờ, sửa, thêm, xoá vào thùng rác,
// nhân hệ số hàng loạt, xem lịch sử một dòng, xuất Excel theo bộ lọc. Chỉ Quản trị (quyền manageData).
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { qk } from '../../../core/api/query-client.ts';
import { Card, Flex, Tag, Button, Select, DatePicker, InputNumber, Switch, Modal, Form, Input, Drawer, Timeline, Typography, Tooltip, Descriptions, App as AntApp } from 'antd';
import type { TableColumnsType } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { DeleteOutlined, DownloadOutlined, EditOutlined, HistoryOutlined, PlusOutlined, PercentageOutlined } from '@ant-design/icons';
import { TODAY, ymd, vnTime } from '../../../core/config.ts';
import { MP, FLAG, fmt, flagColor } from '../../../core/store/data.ts';
import { useAction, RTable } from '../../../core/ui/kit.tsx';
import { get, post, ApiError } from '../../../core/api/client.ts';
import { makeXlsx, download } from '../../../core/lib/xlsx.ts';
import { ErrBox, KIND, dmyS, useGet } from '../shared.tsx';
import type { DataRatePage, DataRateRow, RateChange, RowHistory, RateRowFlag } from '../../../../shared/contracts/admin.ts';
import type { Market } from '../../../../shared/contracts/catalog.ts';

export const RFLAG: Record<RateRowFlag, [string, string]> = { jump: ['error', 'Nhảy giá'], buySell: ['warning', 'Mua > bán'], weekend: ['default', 'Cuối tuần'], holiday: ['default', 'Ngày nghỉ'] };
const ACT: Record<RateChange['action'], string> = { edit: 'Sửa số', add: 'Thêm số', delete: 'Xoá vào thùng rác', restore: 'Khôi phục', scale: 'Nhân hệ số', undo: 'Hoàn tác lần nạp', manual: 'Nhập tay' };
const dec = (m: string) => MP[m]?.dec ?? 2;
const nv = (v: number | null | undefined, m: string) => (v == null ? '–' : fmt(Number(v), dec(m)));
const pct = (a: number | null, b: number | null) => (a == null || !b ? null : (a / b - 1) * 100);

interface Filter { market?: string; kind?: string; from?: string; to?: string; origin?: string; batch?: number; flagged?: boolean }
const qs = (f: Filter, extra: Record<string, string | number> = {}) =>
  new URLSearchParams(Object.entries({ ...f, ...extra }).filter(([, v]) => v !== undefined && v !== '' && v !== false).map(([k, v]) => [k, String(v === true ? 1 : v)])).toString();
const key = (r: { market_id: string; kind: string; d: string }) => `${r.market_id}|${r.kind}|${r.d}`;

type Edit = { mode: 'edit' | 'add'; row?: DataRateRow };
type Bulk = { mode: 'delete' | 'scale'; keys?: DataRateRow[] };

/** batch: mở sẵn bộ lọc theo một lần nạp (từ tab Lần nạp). */
export function DataTab({ batch }: { batch?: number }) {
  const act = useAction();
  const { modal, message } = AntApp.useApp();
  const [f, setF] = useState<Filter>(() => (batch ? { batch } : { from: ymd(dayjs(TODAY).subtract(1, 'month').toDate()) }));
  const [page, setPage] = useState(1), [size, setSize] = useState(50);
  const [d, , err] = useGet<DataRatePage>('admin/data/rates?' + qs(f, { page, size }));
  const [mkList] = useGet<(Market & { active?: boolean })[]>('admin/markets');
  const mks = mkList || [];
  const [sel, setSel] = useState<string[]>([]);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [bulk, setBulk] = useState<Bulk | null>(null);
  const [hist, setHist] = useState<DataRateRow | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Filter>) => { setF(x => ({ ...x, ...p })); setPage(1); setSel([]); };
  const rows = d?.rows || [];
  const selected = rows.filter(r => sel.includes(key(r)));

  const exportXlsx = async () => {
    setBusy(true);
    try {
      const r = await get<{ rows: DataRateRow[]; total: number; capped: boolean }>('admin/data/rates/export?' + qs(f));
      const head = ['Ngày', 'Mã thị trường', 'Thị trường', 'Loại', 'Mua', 'Bán', 'Trung bình', 'Lệch so với ngày trước (%)', 'Nguồn gốc', 'Nguồn', 'Lần nạp', 'Cập nhật lúc', 'Người cập nhật', 'Cờ'];
      download(makeXlsx([{ name: 'Dữ liệu', widths: [12, 10, 16, 12, 12, 12, 12, 14, 14, 22, 10, 18, 18, 22], rows: [head.map(v => ({ v, s: 'b' as const })), ...r.rows.map(x => [
        x.d, x.market_id, MP[x.market_id]?.name || x.market_id, KIND[x.kind], x.buy, x.sell, x.mid, pct(x.mid, x.prev_mid) == null ? null : { v: +pct(x.mid, x.prev_mid)!.toFixed(4), s: 'n2' as const },
        FLAG[x.flag] || x.flag, x.source, x.batch_id, vnTime(x.updated_at), x.updated_by_name, x.flags.map(k => RFLAG[k][1]).join(', ')])] }]),
      `du-lieu-ty-gia-${ymd(TODAY)}.xlsx`);
      message.success(`Đã xuất ${fmt(r.rows.length)} dòng${r.capped ? ` (giới hạn mỗi lần; bộ lọc có ${fmt(r.total)} dòng, hãy thu hẹp khoảng ngày)` : ''}`);
    } catch (e) { message.error((e as Error).message); } finally { setBusy(false); }
  };

  const cols: TableColumnsType<DataRateRow> = [
    { title: 'Ngày', dataIndex: 'd', width: 100, render: v => <span className="num">{dmyS(v)}</span> },
    { title: 'Thị trường', key: 'm', width: 150, render: (_, r) => <span><b>{MP[r.market_id]?.name || r.market_id}</b> · {KIND[r.kind].toLowerCase()}</span> },
    { title: 'Mua', dataIndex: 'buy', align: 'right', render: (v, r) => <span className="num">{nv(v, r.market_id)}</span> },
    { title: 'Bán', dataIndex: 'sell', align: 'right', render: (v, r) => <span className="num">{nv(v, r.market_id)}</span> },
    { title: 'Trung bình', dataIndex: 'mid', align: 'right', render: (v, r) => <b className="num">{nv(v, r.market_id)}</b> },
    { title: 'So với ngày trước', key: 'p', align: 'right', render: (_, r) => { const p = pct(r.mid, r.prev_mid); return p == null ? '–' : <span className="num" style={{ color: r.flags.includes('jump') ? '#cf1322' : undefined }}>{(p > 0 ? '+' : '') + fmt(p, 2)}%</span>; } },
    { title: 'Nguồn gốc', dataIndex: 'flag', render: v => <Tag color={flagColor(FLAG[v])}>{FLAG[v] || v}</Tag> },
    { title: 'Nguồn', dataIndex: 'source', render: (v, r) => <span>{v || '–'}{r.batch_id ? <div style={{ fontSize: 12 }}><a onClick={() => set({ batch: r.batch_id! })}>Lần nạp #{r.batch_id}</a></div> : null}</span> },
    { title: 'Cập nhật', dataIndex: 'updated_at', render: (v, r) => <span style={{ fontSize: 12 }}>{vnTime(v)}{r.updated_by_name ? <div style={{ opacity: .65 }}>{r.updated_by_name}</div> : null}</span> },
    { title: 'Cờ', dataIndex: 'flags', render: (v: RateRowFlag[]) => v.map(k => <Tag key={k} color={RFLAG[k][0]}>{RFLAG[k][1]}</Tag>) },
    { title: '', key: 'a', fixed: 'right', width: 90, render: (_, r) => <Flex gap={4}>
      <Tooltip title="Sửa"><Button size="small" icon={<EditOutlined />} aria-label="Sửa" onClick={() => setEdit({ mode: 'edit', row: r })} /></Tooltip>
      <Tooltip title="Lịch sử dòng"><Button size="small" icon={<HistoryOutlined />} aria-label="Lịch sử dòng" onClick={() => setHist(r)} /></Tooltip>
    </Flex> },
  ];

  const mkOpts = mks.filter(m => m.active !== false).map(m => ({ value: m.id, label: m.name }));
  return (
    <>
      <ErrBox err={err} />
      <Card style={{ marginBottom: 16 }}>
        <Flex gap={8} wrap align="center">
          <Select allowClear placeholder="Mọi thị trường" style={{ width: 170 }} value={f.market} onChange={v => set({ market: v })} options={mkOpts} showSearch optionFilterProp="label" />
          <Select allowClear placeholder="Mọi loại" style={{ width: 130 }} value={f.kind} onChange={v => set({ kind: v })} options={[{ value: 'listed', label: 'Niêm yết' }, { value: 'free', label: 'Giá tự do' }]} />
          <DatePicker.RangePicker format="DD/MM/YYYY" allowEmpty={[true, true]} value={[f.from ? dayjs(f.from) : null, f.to ? dayjs(f.to) : null]}
            onChange={(v: [Dayjs | null, Dayjs | null] | null) => set({ from: v?.[0]?.format('YYYY-MM-DD'), to: v?.[1]?.format('YYYY-MM-DD') })} />
          <Select allowClear placeholder="Mọi nguồn gốc" style={{ width: 160 }} value={f.origin} onChange={v => set({ origin: v })} options={Object.entries(FLAG).map(([value, label]) => ({ value, label }))} />
          <InputNumber placeholder="Lần nạp #" min={1} style={{ width: 120 }} value={f.batch} onChange={v => set({ batch: v ?? undefined })} />
          <span><Switch size="small" checked={!!f.flagged} onChange={v => set({ flagged: v })} /> Chỉ dòng đáng ngờ</span>
        </Flex>
      </Card>
      <Card title={d ? `${fmt(d.total)} dòng` : 'Dữ liệu'} extra={<Flex gap={8} wrap>
        <Button icon={<PlusOutlined />} onClick={() => setEdit({ mode: 'add' })}>Thêm dòng</Button>
        <Button danger icon={<DeleteOutlined />} disabled={!selected.length} onClick={() => setBulk({ mode: 'delete', keys: selected })}>Xoá {selected.length || ''} dòng đã chọn</Button>
        <Button danger onClick={() => setBulk({ mode: 'delete' })}>Xoá theo khoảng</Button>
        <Button icon={<PercentageOutlined />} onClick={() => setBulk({ mode: 'scale' })}>Nhân hệ số</Button>
        <Button icon={<DownloadOutlined />} loading={busy} onClick={exportXlsx}>Xuất Excel</Button>
      </Flex>}>
        {d && <Typography.Paragraph type="secondary" style={{ marginTop: -8 }}>Cờ "Nhảy giá": số trung bình lệch quá {fmt(d.jumpPct, 1)}% so với ngày có số liền trước (Ngưỡng cảnh báo › biến động ngày).</Typography.Paragraph>}
        <RTable mobile="scroll" size="small" rowKey={key} loading={!d} dataSource={rows} columns={cols} scroll={{ x: 1250 }}
          rowSelection={{ selectedRowKeys: sel, onChange: k => setSel(k as string[]) }}
          pagination={{ current: page, pageSize: size, total: d?.total || 0, showSizeChanger: true, pageSizeOptions: [20, 50, 100, 200, 500], onChange: (p, s) => { setPage(p); setSize(s); setSel([]); } }} />
      </Card>
      <EditModal edit={edit} mks={mks} onClose={() => setEdit(null)} act={act} modal={modal} />
      <BulkModal bulk={bulk} f={f} mks={mks} onClose={() => setBulk(null)} onDone={() => { setBulk(null); setSel([]); }} act={act} />
      <HistDrawer row={hist} onClose={() => setHist(null)} />
    </>
  );
}

type Act = ReturnType<typeof useAction>;
type ModalApi = ReturnType<typeof AntApp.useApp>['modal'];

function EditModal({ edit, mks, onClose, act, modal }: { edit: Edit | null; mks: Market[]; onClose: () => void; act: Act; modal: ModalApi }) {
  const [form] = Form.useForm();
  const r = edit?.row;
  const market = Form.useWatch('market', form) as string | undefined;
  const hasFree = !!mks.find(m => m.id === (r?.market_id || market))?.has_free;
  const send = (body: Record<string, unknown>, confirm: boolean) => post<{ action: string }>('admin/data/rates', { ...body, confirm });
  // Điền form ngay khi mở (không đợi hiệu ứng mở xong, tránh xoá chữ người dùng vừa gõ)
  useEffect(() => { if (edit) form.setFieldsValue(r ? { buy: r.buy ?? r.mid, sell: r.sell ?? r.mid, reason: '' } : { market: undefined, kind: 'listed', d: null, buy: null, sell: null, reason: '' }); }, [edit, r, form]);
  const ok = (x: { action: string }) => (x.action === 'add' ? 'Đã thêm dòng số' : 'Đã sửa số');
  const save = () => form.validateFields().then(async v => {
    const body = { market: r?.market_id || v.market, kind: r?.kind || v.kind, d: r?.d || (v.d as Dayjs).format('YYYY-MM-DD'), buy: v.buy, sell: v.sell, reason: v.reason };
    try { await act(() => send(body, false), ok); onClose(); }
    catch (e) {
      if (e instanceof ApiError && (e.body as { confirm?: boolean } | null)?.confirm) modal.confirm({ title: 'Xác nhận số lệch lớn', content: e.message, okText: 'Đúng, lưu số này', cancelText: 'Xem lại',
        onOk: async () => { await act(() => send(body, true), ok); onClose(); } });
    }
  }).catch(() => {});
  return (
    <Modal open={!!edit} forceRender title={r ? `Sửa số ${MP[r.market_id]?.name || r.market_id} · ${KIND[r.kind].toLowerCase()} · ${dmyS(r.d)}` : 'Thêm dòng số'}
      okText="Lưu" cancelText="Huỷ" onCancel={onClose} onOk={save}>
      <Typography.Paragraph type="secondary">Số lưu thành số nhập tay: bot chỉ thay khi nguồn công bố số mới sau lúc lưu. Mọi lần sửa ghi vết và nhật ký.</Typography.Paragraph>
      <Form form={form} name="sua-so" layout="vertical">
        {!r && <Flex gap={8}>
          <Form.Item name="market" label="Thị trường" style={{ flex: 1 }} rules={[{ required: true, message: 'Chọn thị trường' }]}><Select showSearch optionFilterProp="label" options={mks.filter(m => m.active !== false).map(m => ({ value: m.id, label: m.name }))} /></Form.Item>
          <Form.Item name="kind" label="Loại" style={{ width: 130 }}><Select options={[{ value: 'listed', label: 'Niêm yết' }, ...(hasFree ? [{ value: 'free', label: 'Giá tự do' }] : [])]} /></Form.Item>
          <Form.Item name="d" label="Ngày" style={{ width: 150 }} rules={[{ required: true, message: 'Chọn ngày' }]}><DatePicker format="DD/MM/YYYY" disabledDate={x => x.isAfter(dayjs(TODAY), 'day')} /></Form.Item>
        </Flex>}
        <Flex gap={8}>
          <Form.Item name="buy" label="Mua" style={{ flex: 1 }} rules={[{ required: true, message: 'Nhập giá mua' }]}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="sell" label="Bán" style={{ flex: 1 }} dependencies={['buy']} rules={[{ required: true, message: 'Nhập giá bán' },
            ({ getFieldValue }) => ({ validator: (_, v) => (v == null || getFieldValue('buy') == null || v >= getFieldValue('buy') ? Promise.resolve() : Promise.reject(new Error('Giá bán không thấp hơn giá mua'))) })]}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
        </Flex>
        <Form.Item name="reason" label="Lý do" rules={[{ required: true, min: 3, message: 'Ghi lý do (ít nhất 3 ký tự)' }]}><Input.TextArea rows={2} placeholder="Ví dụ: sửa theo công văn, nạp nhầm số" /></Form.Item>
      </Form>
    </Modal>
  );
}

function BulkModal({ bulk, f, mks, onClose, onDone, act }: { bulk: Bulk | null; f: Filter; mks: Market[]; onClose: () => void; onDone: () => void; act: Act }) {
  const [form] = Form.useForm();
  const keys = bulk?.keys;
  const del = bulk?.mode === 'delete';
  useEffect(() => { if (bulk) form.setFieldsValue({ market: f.market, kind: f.kind || 'listed', r: f.from && f.to ? [dayjs(f.from), dayjs(f.to)] : null, factor: null, reason: '' }); }, [bulk, f, form]);
  const title = del ? (keys ? `Xoá ${keys.length} dòng đã chọn` : 'Xoá theo khoảng ngày') : 'Nhân hệ số cho một khoảng ngày';
  const save = () => form.validateFields().then(async v => {
    const range = keys ? undefined : { market: v.market, kind: v.kind, from: (v.r[0] as Dayjs).format('YYYY-MM-DD'), to: (v.r[1] as Dayjs).format('YYYY-MM-DD') };
    if (del) await act(() => post<{ deleted: number }>('admin/data/rates/delete', keys ? { keys: keys.map(k => ({ market: k.market_id, kind: k.kind, d: k.d })), reason: v.reason } : { range, reason: v.reason }),
      x => (x.deleted ? `Đã chuyển ${fmt(x.deleted)} dòng vào thùng rác` : 'Không có dòng nào trong khoảng này'));
    else await act(() => post<{ updated: number }>('admin/data/rates/scale', { ...range, factor: v.factor, reason: v.reason }), x => `Đã nhân hệ số cho ${fmt(x.updated)} dòng`);
    onDone();
  }).catch(() => {});
  return (
    <Modal open={!!bulk} forceRender title={title} okText={del ? 'Xoá' : 'Áp dụng'} okButtonProps={{ danger: del }} cancelText="Huỷ" onCancel={onClose} onOk={save}>
      <Typography.Paragraph type="secondary">{del ? 'Dòng xoá nằm trong Thùng rác và khôi phục được trong thời hạn ở Tham số hệ thống; quá hạn thì xoá hẳn.' : 'Nhân mua, bán và trung bình của mọi dòng trong khoảng với hệ số, ví dụ 1000 khi file nạp nhầm đơn vị nghìn, 0,001 khi ngược lại.'}</Typography.Paragraph>
      <Form form={form} name="xoa-nhan" layout="vertical">
        {!keys && <>
          <Flex gap={8}>
            <Form.Item name="market" label="Thị trường" style={{ flex: 1 }} rules={[{ required: true, message: 'Chọn thị trường' }]}><Select showSearch optionFilterProp="label" options={mks.map(m => ({ value: m.id, label: m.name }))} /></Form.Item>
            <Form.Item name="kind" label="Loại" style={{ width: 130 }}><Select options={[{ value: 'listed', label: 'Niêm yết' }, { value: 'free', label: 'Giá tự do' }]} /></Form.Item>
          </Flex>
          <Form.Item name="r" label="Từ ngày đến ngày" rules={[{ required: true, message: 'Chọn khoảng ngày' }]}><DatePicker.RangePicker format="DD/MM/YYYY" style={{ width: '100%' }} /></Form.Item>
        </>}
        {keys && <Typography.Paragraph>{keys.slice(0, 5).map(k => `${MP[k.market_id]?.name || k.market_id} ${dmyS(k.d)}`).join(', ')}{keys.length > 5 ? ` và ${keys.length - 5} dòng khác` : ''}</Typography.Paragraph>}
        {!del && <Form.Item name="factor" label="Hệ số" rules={[{ required: true, message: 'Nhập hệ số' }, { validator: (_, v) => (v == null || (v > 0 && v !== 1) ? Promise.resolve() : Promise.reject(new Error('Hệ số phải là số dương khác 1'))) }]}><InputNumber style={{ width: '100%' }} min={0} /></Form.Item>}
        <Form.Item name="reason" label="Lý do" rules={[{ required: true, min: 3, message: 'Ghi lý do (ít nhất 3 ký tự)' }]}><Input.TextArea rows={2} /></Form.Item>
      </Form>
    </Modal>
  );
}

function HistDrawer({ row, onClose }: { row: DataRateRow | null; onClose: () => void }) {
  const path = row ? `admin/data/rates/history?market=${row.market_id}&kind=${row.kind}&d=${row.d}` : '';
  const h = useQuery({ queryKey: qk.admin(path), queryFn: () => get<RowHistory>(path), enabled: !!row, refetchOnMount: 'always' }).data ?? null;
  const m = row?.market_id || '';
  const q = (o: RateChange['old']) => (!o ? '' : o.buy != null && o.sell != null ? `${nv(Number(o.buy), m)} / ${nv(Number(o.sell), m)}` : o.mid != null ? nv(Number(o.mid), m) : o.factor != null ? `× ${o.factor}` : '');
  const items = useMemo(() => (row && h ? h.changes : []).map(c => ({
    title: `${vnTime(c.at)} · ${c.who}`,
    content: <div><b>{ACT[c.action]}</b>{c.d_from ? ` (${dmyS(c.d_from)} đến ${dmyS(c.d_to)}${c.count ? `, ${fmt(c.count)} dòng` : ''})` : ''}
      {c.old || c.new ? <div className="num">{q(c.old) || '–'} → {q(c.new) || '–'}</div> : null}<div style={{ opacity: .65 }}>{c.reason}</div></div>,
  })), [h, row]);
  return (
    <Drawer open={!!row} onClose={onClose} size={480} title={row ? `Lịch sử ${MP[m]?.name || m} · ${KIND[row.kind].toLowerCase()} · ${dmyS(row.d)}` : ''}>
      {h?.row && <Descriptions size="small" column={1} bordered style={{ marginBottom: 16 }} items={[
        { label: 'Số đang dùng', children: `${nv(h.row.buy, m)} / ${nv(h.row.sell, m)} (trung bình ${nv(h.row.mid, m)})` },
        { label: 'Nguồn gốc', children: `${FLAG[h.row.flag] || h.row.flag} · ${h.row.source || '–'}` },
        ...(h.row.batch_id ? [{ label: 'Lần nạp', children: `#${h.row.batch_id} ${h.row.batch_file || ''}` }] : []),
        ...(h.row.bot_mid != null ? [{ label: 'Số bot đọc gần nhất', children: nv(h.row.bot_mid, m) }] : []),
      ]} />}
      {items.length ? <Timeline items={items} /> : <Typography.Text type="secondary">{h ? 'Chưa có thay đổi nào ngoài lần ghi đầu.' : 'Đang tải…'}</Typography.Text>}
    </Drawer>
  );
}
