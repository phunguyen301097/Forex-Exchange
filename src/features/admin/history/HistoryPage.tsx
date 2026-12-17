import React, { useRef, useState } from 'react';
import { Card, Statistic, Row, Col, Tag, Button, Modal, Select, DatePicker, Typography, Alert, Tabs, Radio, App as AntApp } from 'antd';
import type { Dayjs } from 'dayjs';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { TODAY, ymd } from '../../../core/config.ts';
import { M, MP, fmt } from '../../../core/store/data.ts';
import { PageHead, go, useAction, useStore, RTable } from '../../../core/ui/kit.tsx';
import { post, ApiError } from '../../../core/api/client.ts';
import { makeXlsx, download } from '../../../core/lib/xlsx.ts';
import { readCsv, readXlsxAll, toYmd, type SheetValue } from '../../../core/lib/xlsx-read.ts';
import { isLongTemplate, matchMarket, sheetRows, type InputMarket, type SheetPlan } from './input-file.ts';

import { ErrBox, KIND, dmyS, useGet } from '../shared.tsx';
import type { HistoryOverview } from '../../../../shared/contracts/admin.ts';
import type { Market } from '../../../../shared/contracts/catalog.ts';
import { DataTab } from './DataTab.tsx';
import { BatchesTab, TrashTab } from './BatchTrashTabs.tsx';

const CHUNK = 15000;

/* ---------------- Dữ liệu tỷ giá (TN04): nạp lịch sử, xem và sửa dữ liệu, lần nạp, thùng rác ---------------- */
type Mode = 'overwrite' | 'fill';
const MODE_HELP: Record<Mode, string> = { overwrite: 'Ghi đè số lịch sử cùng ngày (số bot, nhập tay, giữ số không bị đụng)', fill: 'Chỉ điền ngày còn trống, không đụng số đang có' };
const TABS = { '': 'Nạp và độ phủ', 'du-lieu': 'Dữ liệu', 'lan-nap': 'Lần nạp', 'thung-rac': 'Thùng rác' } as const;
const TPL_HEAD = ['Mã thị trường', 'Loại (niêm yết / tự do)', 'Ngày (YYYY-MM-DD)', 'Mua', 'Bán', 'Trung bình (nếu không có mua, bán)'];
export function History() {
  const act = useAction();
  const { modal, message } = AntApp.useApp();
  const [d, reload, err] = useGet<HistoryOverview>('admin/history');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<Mode>('overwrite');
  const { param } = useStore();
  const tab = param && param in TABS ? param : '';
  const [batchView, setBatchView] = useState<number | undefined>(undefined);
  const [mkList] = useGet<(Market & { active?: boolean })[]>('admin/markets');
  const mks: InputMarket[] = (mkList || []).filter(m => m.active !== false);
  // File Input nhiều sheet: xem trước, chọn thị trường cho sheet chưa khớp, chọn mốc ngày rồi mới nạp
  const [pv, setPv] = useState<{ file: File; sheets: { name: string; rows: SheetValue[][] }[]; map: Record<string, string | null>; from: string | null } | null>(null);
  const plans: SheetPlan[] = pv ? pv.sheets.map(sh => sheetRows(sh.name, sh.rows, pv.map[sh.name] ?? null, !!mks.find(m => m.id === pv.map[sh.name])?.has_free, { from: pv.from, today: ymd(TODAY) })) : [];
  const total = plans.reduce((a, p) => a + p.rows.length, 0);
  const sendInput = async () => {
    if (!pv) return;
    const rows = plans.flatMap(p => p.rows);
    let ok = 0, bad = 0, batchId: number | undefined;
    setBusy(true);
    try {
      // File lớn chia phần; các phần sau gửi mã lần nạp của phần đầu để cả file là một lần nạp (hoàn tác được một lần)
      for (let i = 0; i < rows.length; i += CHUNK) {
        const part = rows.slice(i, i + CHUNK);
        const r = await post<{ ok: number; total: number; errors?: unknown[]; batchId: number }>('admin/history/import', { file: pv.file.name + (rows.length > CHUNK ? ` (phần ${i / CHUNK + 1})` : ''), rows: part, skipErrors: true, mode, batchId });
        ok += r.ok; bad += r.errors?.length || 0; batchId = r.batchId;
      }
      message.success(`Đã nạp ${fmt(ok)}/${fmt(rows.length)} dòng${bad ? `, bỏ qua ${bad} dòng lỗi` : ''} (lần nạp #${batchId})`);
      setPv(null); reload();
    } catch (x) { message.error((x as Error).message); }
    finally { setBusy(false); }
  };
  const fileRef = useRef<HTMLInputElement>(null);
  const tpl = () => download(makeXlsx([
    { name: 'Dữ liệu', rows: [TPL_HEAD.map(v => ({ v, s: 'b' as const })), ['vn', 'niêm yết', ymd(TODAY), 25000, 25300, ''], ['la', 'tự do', ymd(TODAY), '', '', 22000]], widths: [14, 22, 18, 12, 12, 30] },
    { name: 'Mã thị trường', rows: [['Mã', 'Thị trường', 'Có giá tự do'].map(v => ({ v, s: 'b' as const })), ...M.map(m => [m.id, m.name, m.fr ? 'Có' : 'Không'])], widths: [8, 20, 14] },
  ]), 'mau-nap-du-lieu-lich-su.xlsx');
  type Invalid = { error: string; okRows: number; errors: { line: number; error: string }[] };
  type ImportResult = { ok: number; total: number; batchId: number; invalid?: undefined } | { invalid: Invalid };
  const send = async (file: File, rows: unknown[][], skipErrors: boolean): Promise<ImportResult | null> => {
    const r = await post<ImportResult>('admin/history/import', { file: file.name, rows, skipErrors, mode }).catch((e: ApiError): ImportResult => { if (e.status === 422) return { invalid: e.body as Invalid }; throw e; });
    if (r.invalid) {
      const b = r.invalid;
      modal.confirm({ width: 620, title: b.error, okText: b.okRows ? `Bỏ qua dòng lỗi, nạp ${b.okRows} dòng` : 'Đóng', cancelText: 'Huỷ', okButtonProps: { disabled: !b.okRows },
        content: <RTable size="small" rowKey="line" pagination={{ pageSize: 8 }} dataSource={b.errors} columns={[{ title: 'Dòng', dataIndex: 'line', width: 70 }, { title: 'Lỗi', dataIndex: 'error' }]} />,
        onOk: () => b.okRows && act(() => send(file, rows, true), null) });
      return null;
    }
    message.success(`Đã nạp ${r.ok}/${r.total} dòng (lần nạp #${r.batchId})`);
    return r;
  };
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      let all: SheetValue[][];
      if (/\.csv$/i.test(file.name)) all = await readCsv(file);
      else {
        const book = await readXlsxAll(file);
        if (!isLongTemplate(book)) {
          setPv({ file, sheets: book, from: null, map: Object.fromEntries(book.map(sh => [sh.name, matchMarket(sh.name, mks)])) });
          return;
        }
        all = book[0].rows;
      }
      const body = all.slice(1).map(r => [String(r[0] ?? '').trim().toLowerCase(), /t[ựu]\s*do|free/i.test(String(r[1] ?? '')) ? 'free' : 'listed', toYmd(r[2]), r[3] === '' ? null : Number(r[3]), r[4] === '' ? null : Number(r[4]), r[5] === '' || r[5] == null ? null : Number(r[5])]);
      await act(() => send(file, body, false), null);
    } catch (x) { if (!(x as ApiError).status) message.error('Không đọc được file: ' + (x as Error).message); }
    finally { setBusy(false); }
  };
  const sample = () => modal.confirm({ title: 'Nạp dữ liệu mẫu?', content: 'Chỉ dùng cho môi trường thử (dev, UAT). Dữ liệu mẫu ghi nguồn "Dữ liệu mẫu" và không ghi đè số bot hoặc chuyên viên đã nhập.', okText: 'Nạp', cancelText: 'Huỷ',
    onOk: () => act(() => post<{ rates: number }>('admin/history/sample'), r => `Đã nạp ${fmt(r.rates)} dòng tỷ giá mẫu`) });
  const cov = d?.coverage || [];
  const tot = cov.reduce((a, r) => a + r.n, 0), miss = cov.reduce((a, r) => a + (r.miss365 || 0), 0);
  const d0 = cov.map(r => r.d0).filter(Boolean).sort()[0], d1 = cov.map(r => r.d1).filter(Boolean).sort().pop();
  return (
    <>
      <PageHead title="Dữ liệu tỷ giá" tn="TN04" desc="Nạp file Input tỷ giá của P.ĐTTC (mỗi sheet một thị trường) hoặc file mẫu của hệ thống; sau đó bot bổ sung hằng ngày. Xem, sửa, xoá từng dòng; mỗi lần nạp hoàn tác được; dòng xoá nằm trong thùng rác."
        extra={tab ? [] : [
          d?.sampleAllowed && <Button key="s" onClick={sample}>Nạp dữ liệu mẫu</Button>,
          <Button key="t" icon={<DownloadOutlined />} onClick={tpl}>Tải file mẫu</Button>,
          <Button key="u" type="primary" icon={<UploadOutlined />} loading={busy} onClick={() => fileRef.current?.click()}>Nạp file Excel/CSV</Button>,
        ].filter(Boolean)} />
      <input ref={fileRef} type="file" accept=".xlsx,.csv" style={{ display: 'none' }} onChange={onFile} />
      <Modal open={!!pv} width={860} title={`Nạp file ${pv?.file.name || ''}`} onCancel={() => setPv(null)} cancelText="Huỷ"
        okText={`Nạp ${fmt(total)} dòng`} okButtonProps={{ disabled: !total, loading: busy }} onOk={sendInput}>
        <Typography.Paragraph type="secondary">Mỗi sheet là một thị trường. Hệ thống lưu theo thị trường và ngày, nên thứ tự dòng không quan trọng; nạp lại file đã bổ sung thì chỉ cập nhật ngày có trong file. Số bot hoặc chuyên viên đã nhập không bị ghi đè. Thứ Bảy, Chủ nhật chỉ lưu khi số khác ngày liền trước.</Typography.Paragraph>
        <div style={{ marginBottom: 12 }}><ModePick mode={mode} setMode={setMode} /></div>
        <div style={{ marginBottom: 12 }}>Chỉ nạp từ ngày <DatePicker format="DD/MM/YYYY" allowClear placeholder="Toàn bộ" onChange={(v: Dayjs | null) => pv && setPv({ ...pv, from: v ? v.format('YYYY-MM-DD') : null })} /></div>
        {plans.some(p => !p.market) && <Alert type="warning" showIcon style={{ marginBottom: 12 }} title="Có sheet chưa khớp thị trường. Chọn thị trường cho sheet đó, hoặc thêm thị trường mới ở Quản trị › Thị trường rồi nạp lại." />}
        <RTable size="small" rowKey="sheet" pagination={false} dataSource={plans} columns={[
          { title: 'Sheet', dataIndex: 'sheet', render: v => <b>{v}</b> },
          { title: 'Thị trường', key: 'm', width: 200, render: (_, p) => <Select size="small" style={{ width: 180 }} value={p.market ?? ''} onChange={v => pv && setPv({ ...pv, map: { ...pv.map, [p.sheet]: v || null } })}
              options={[{ value: '', label: 'Bỏ qua sheet này' }, ...mks.map(m => ({ value: m.id, label: m.name }))]} /> },
          { title: 'Số dòng', key: 'n', align: 'right' as const, render: (_, p) => (p.market ? fmt(p.rows.length) : '–') },
          { title: 'Từ ngày đến ngày', key: 'r', render: (_, p) => (p.from ? `${dmyS(p.from)} đến ${dmyS(p.to)}` : '–') },
          { title: 'Ghi chú', key: 'x', render: (_, p) => [p.note, p.free ? `${fmt(p.free)} ngày giá tự do` : '', p.weekendSkipped ? `bỏ ${fmt(p.weekendSkipped)} ngày cuối tuần trùng số` : '', p.bad ? `${p.bad} dòng thiếu số` : ''].filter(Boolean).join('; ') },
        ]} />
      </Modal>
      <Tabs activeKey={tab} onChange={k => go(k ? 'qt-du-lieu/' + k : 'qt-du-lieu')} items={[
        { key: '', label: TABS[''], children: <>
      <Card size="small" style={{ marginBottom: 16 }}><ModePick mode={mode} setMode={setMode} /></Card>
      <ErrBox err={err} />
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card><Statistic title="Số bản ghi" value={d ? fmt(tot) : '–'} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Từ ngày" value={dmyS(d0)} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Đến ngày" value={dmyS(d1)} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Ngày làm việc còn thiếu (365 ngày)" value={d ? miss : '–'} styles={{ content: { color: miss ? '#cf1322' : undefined } }} /></Card></Col>
      </Row>
      <Card title="Độ phủ theo thị trường" style={{ marginBottom: 16 }}>
        <RTable size="small" pagination={false} loading={!d} rowKey={r => r.market_id + r.kind} dataSource={cov} scroll={{ x: 760 }} columns={[
          { title: 'Thị trường', dataIndex: 'market_id', render: (v, r) => <span><b>{MP[v]?.name || v}</b> · {KIND[r.kind].toLowerCase()}</span> },
          { title: 'Từ ngày', dataIndex: 'd0', render: dmyS }, { title: 'Đến ngày', dataIndex: 'd1', render: dmyS },
          { title: 'Số ngày', dataIndex: 'n', align: 'right' as const, render: v => fmt(v) },
          { title: 'Lịch sử / tự động / nhập tay', key: 'f', render: (_, r) => `${fmt(r.hist)} / ${fmt(r.auto)} / ${fmt(r.manual)}` },
          { title: 'Thiếu (365 ngày)', dataIndex: 'miss365', render: v => (v == null ? <Tag>Chưa có số</Tag> : v ? <Tag color="error">{v} ngày</Tag> : <Tag color="success">Đủ</Tag>) },
        ]} />
      </Card>
        </> },
        { key: 'du-lieu', label: TABS['du-lieu'], children: <DataTab key={batchView ?? 0} batch={batchView} /> },
        { key: 'lan-nap', label: TABS['lan-nap'], children: <BatchesTab imports={d?.imports} onFilter={id => { setBatchView(id); go('qt-du-lieu/du-lieu'); }} /> },
        { key: 'thung-rac', label: TABS['thung-rac'], children: <TrashTab /> },
      ]} />
    </>
  );
}

function ModePick({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  return <span>Khi ngày trong file đã có số lịch sử:{' '}
    <Radio.Group size="small" value={mode} onChange={e => setMode(e.target.value)} options={(Object.keys(MODE_HELP) as Mode[]).map(v => ({ value: v, label: MODE_HELP[v] }))} /></span>;
}
