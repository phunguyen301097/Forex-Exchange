import React, { useRef, useState } from 'react';
import { Card, Table, Statistic, Row, Col, Tag, Button, Timeline, Empty, App as AntApp } from 'antd';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { TODAY, ymd, vnTime } from '../../../core/config.ts';
import { M, MP, fmt } from '../../../core/store/data.ts';
import { PageHead, go, useAction } from '../../../core/ui/kit.tsx';
import { post, ApiError } from '../../../core/api/client.ts';
import { makeXlsx, download } from '../../../core/lib/xlsx.ts';
import { readSheet, toYmd } from '../../../core/lib/xlsx-read.ts';

import { ErrBox, KIND, dmyS, useGet } from '../shared.tsx';
import type { HistoryOverview } from '../../../../shared/contracts/admin.ts';

/* ---------------- Dữ liệu lịch sử (TN04) ---------------- */
const TPL_HEAD = ['Mã thị trường', 'Loại (niêm yết / tự do)', 'Ngày (YYYY-MM-DD)', 'Mua', 'Bán', 'Trung bình (nếu không có mua, bán)'];
export function History() {
  const act = useAction();
  const { modal, message } = AntApp.useApp();
  const [d, reload, err] = useGet<HistoryOverview>('admin/history');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const tpl = () => download(makeXlsx([
    { name: 'Dữ liệu', rows: [TPL_HEAD.map(v => ({ v, s: 'b' as const })), ['vn', 'niêm yết', ymd(TODAY), 25000, 25300, ''], ['la', 'tự do', ymd(TODAY), '', '', 22000]], widths: [14, 22, 18, 12, 12, 30] },
    { name: 'Mã thị trường', rows: [['Mã', 'Thị trường', 'Có giá tự do'].map(v => ({ v, s: 'b' as const })), ...M.map(m => [m.id, m.name, m.fr ? 'Có' : 'Không'])], widths: [8, 20, 14] },
  ]), 'mau-nap-du-lieu-lich-su.xlsx');
  type Invalid = { error: string; okRows: number; errors: { line: number; error: string }[] };
  type ImportResult = { ok: number; total: number; invalid?: undefined } | { invalid: Invalid };
  const send = async (file: File, rows: unknown[][], skipErrors: boolean): Promise<ImportResult | null> => {
    const r = await post<ImportResult>('admin/history/import', { file: file.name, rows, skipErrors }).catch((e: ApiError): ImportResult => { if (e.status === 422) return { invalid: e.body as Invalid }; throw e; });
    if (r.invalid) {
      const b = r.invalid;
      modal.confirm({ width: 620, title: b.error, okText: b.okRows ? `Bỏ qua dòng lỗi, nạp ${b.okRows} dòng` : 'Đóng', cancelText: 'Huỷ', okButtonProps: { disabled: !b.okRows },
        content: <Table size="small" rowKey="line" pagination={{ pageSize: 8 }} dataSource={b.errors} columns={[{ title: 'Dòng', dataIndex: 'line', width: 70 }, { title: 'Lỗi', dataIndex: 'error' }]} />,
        onOk: () => b.okRows && act(() => send(file, rows, true), null) });
      return null;
    }
    message.success(`Đã nạp ${r.ok}/${r.total} dòng`);
    reload();
    return r;
  };
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const all = await readSheet(file);
      const body = all.slice(1).map(r => [String(r[0] ?? '').trim().toLowerCase(), /t[ựu]\s*do|free/i.test(String(r[1] ?? '')) ? 'free' : 'listed', toYmd(r[2]), r[3] === '' ? null : Number(r[3]), r[4] === '' ? null : Number(r[4]), r[5] === '' || r[5] == null ? null : Number(r[5])]);
      await act(() => send(file, body, false), null);
    } catch (x) { if (!(x as ApiError).status) message.error('Không đọc được file: ' + (x as Error).message); }
    finally { setBusy(false); }
  };
  const sample = () => modal.confirm({ title: 'Nạp dữ liệu mẫu?', content: 'Chỉ dùng cho môi trường thử (dev, UAT). Dữ liệu mẫu ghi nguồn "Dữ liệu mẫu" và không ghi đè số bot hoặc chuyên viên đã nhập.', okText: 'Nạp', cancelText: 'Huỷ',
    onOk: () => act(() => post<{ rates: number }>('admin/history/sample'), r => `Đã nạp ${fmt(r.rates)} dòng tỷ giá mẫu`).then(reload) });
  const cov = d?.coverage || [];
  const tot = cov.reduce((a, r) => a + r.n, 0), miss = cov.reduce((a, r) => a + (r.miss365 || 0), 0);
  const d0 = cov.map(r => r.d0).filter(Boolean).sort()[0], d1 = cov.map(r => r.d1).filter(Boolean).sort().pop();
  return (
    <>
      <PageHead title="Dữ liệu lịch sử" tn="TN04" desc="Nạp dữ liệu lịch sử từ file Excel hoặc CSV một lần trước go-live; sau đó bot bổ sung hằng ngày. Hệ thống kiểm tra từng dòng, báo dòng lỗi rồi mới nạp."
        extra={[
          d?.sampleAllowed && <Button key="s" onClick={sample}>Nạp dữ liệu mẫu</Button>,
          <Button key="t" icon={<DownloadOutlined />} onClick={tpl}>Tải file mẫu</Button>,
          <Button key="u" type="primary" icon={<UploadOutlined />} loading={busy} onClick={() => fileRef.current?.click()}>Nạp file Excel/CSV</Button>,
        ].filter(Boolean)} />
      <input ref={fileRef} type="file" accept=".xlsx,.csv" style={{ display: 'none' }} onChange={onFile} />
      <ErrBox err={err} />
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card><Statistic title="Số bản ghi" value={d ? fmt(tot) : '–'} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Từ ngày" value={dmyS(d0)} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Đến ngày" value={dmyS(d1)} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Ngày làm việc còn thiếu (365 ngày)" value={d ? miss : '–'} styles={{ content: { color: miss ? '#cf1322' : undefined } }} /></Card></Col>
      </Row>
      <Card title="Độ phủ theo thị trường" style={{ marginBottom: 16 }}>
        <Table size="small" pagination={false} loading={!d} rowKey={r => r.market_id + r.kind} dataSource={cov} scroll={{ x: 760 }} columns={[
          { title: 'Thị trường', dataIndex: 'market_id', render: (v, r) => <span><b>{MP[v]?.name || v}</b> · {KIND[r.kind].toLowerCase()}</span> },
          { title: 'Từ ngày', dataIndex: 'd0', render: dmyS }, { title: 'Đến ngày', dataIndex: 'd1', render: dmyS },
          { title: 'Số ngày', dataIndex: 'n', align: 'right' as const, render: v => fmt(v) },
          { title: 'Lịch sử / tự động / nhập tay', key: 'f', render: (_, r) => `${fmt(r.hist)} / ${fmt(r.auto)} / ${fmt(r.manual)}` },
          { title: 'Thiếu (365 ngày)', dataIndex: 'miss365', render: v => (v == null ? <Tag>Chưa có số</Tag> : v ? <Tag color="error">{v} ngày</Tag> : <Tag color="success">Đủ</Tag>) },
        ]} />
      </Card>
      <Card title="Các lần nạp dữ liệu">
        {d?.imports?.length ? <Timeline items={d.imports.map(x => ({ color: x.ok === x.rows ? 'green' : 'orange', title: vnTime(x.at), content: `${x.user_name} nạp ${x.file || 'file'}: ${fmt(x.ok)}/${fmt(x.rows)} dòng${x.note ? ' · ' + x.note : ''}` }))} />
          : <Empty description="Chưa nạp lần nào" />}
      </Card>
    </>
  );
}
