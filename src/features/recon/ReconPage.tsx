import React, { useState } from 'react';
import { Card, Statistic, Row, Col, Flex, Select, Modal, Form, InputNumber, DatePicker, Empty, Alert, Tooltip } from 'antd';
import { CheckCircleOutlined, PlusOutlined, CloseCircleOutlined, MinusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { TODAY, dmy, ymd, parseYmd } from '../../core/config.ts';
import { M, fmt, buy, sell } from '../../core/store/data.ts';
import { PageHead, useStore, EditBtn, useAction, RTable } from '../../core/ui/kit.tsx';
import { post, get } from '../../core/api/client.ts';

import { mOpts } from '../../core/ui/rate-chart.tsx';
import type { MarketView } from '../../core/store/data.ts';
import type { ParallelCell, ParallelView } from '../../../shared/contracts/parallel.ts';

type Cmp = Extract<ParallelCell, { s: 'k' | 'x' }>;

/* ---------------- Đối chiếu chạy song song (ĐX2) ---------------- */
export function Recon() {
  const { role } = useStore();
  const act = useAction();
  const [data, setData] = useState<ParallelView | null>(null), [err, setErr] = useState<string | null>(null);
  const [entry, setEntry] = useState(false);
  const [form] = Form.useForm();
  const load = () => get<ParallelView>('parallel').then(setData, (e: Error) => setErr(e.message));
  React.useEffect(() => { load(); }, []);
  const save = () => form.validateFields().then(async (v: { m: string; d: dayjs.Dayjs; b: number; s: number }) => {
    await act(() => post('parallel', { market: v.m, d: v.d.format('YYYY-MM-DD'), buy: v.b, sell: v.s }), 'Đã lưu số đối chiếu', { refresh: false });
    setEntry(false); form.resetFields(); load();
  });
  const ic = (s: string) => (s === 'k' ? <CheckCircleOutlined style={{ color: '#389e0d' }} /> : s === 'x' ? <CloseCircleOutlined style={{ color: '#cf1322' }} /> : s === 'off' ? <span style={{ opacity: .3 }}>·</span> : <MinusOutlined style={{ opacity: .45 }} />);
  const head = <PageHead title="Đối chiếu chạy song song" tn="ĐX2" desc={data?.from ? `So số bot lấy với số chuyên viên nhập tay song song từ ${parseYmd(data.from) ? dmy(parseYmd(data.from) as Date) : ''} đến ${dmy(TODAY)}. Khớp khi lệch không quá ${fmt(data.match, 2)}%.` : 'So số bot lấy với số chuyên viên nhập tay trong giai đoạn chạy song song.'}
    extra={data?.from ? [<EditBtn key="n" role={role} type="primary" icon={<PlusOutlined />} onClick={() => setEntry(true)}>Nhập số đối chiếu</EditBtn>] : []} />;
  if (err) return <>{head}<Alert type="error" showIcon title={err} /></>;
  if (!data) return <>{head}<Card loading /></>;
  if (!data.from) return <>{head}<Card><Empty description="Chưa đặt ngày bắt đầu chạy song song. Quản trị đặt ở Tham số hệ thống." /></Card></>;
  let k = 0, x = 0, miss = 0; Object.values(data.cells).forEach(r => r.forEach(c => { if (c.s === 'k') k++; if (c.s === 'x') x++; if (c.s === 'm') miss++; }));
  const rate = k + x ? (k / (k + x)) * 100 : null;
  const rows: ({ key: string; m: MarketView } & Record<string, unknown>)[] = M.map(m => ({ key: m.id, m, ...Object.fromEntries(data.days.map((d, j) => ['d' + j, data.cells[m.id][j]])) }));
  const mism: { m: MarketView; d: string; c: Cmp }[] = []; M.forEach(m => data.cells[m.id].forEach((c, j) => { if (c.s === 'x') mism.push({ m, d: data!.days[j], c }); }));
  return (
    <>
      {head}
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={8}><Card><Statistic title="Tỷ lệ khớp" value={rate == null ? '–' : rate} precision={1} decimalSeparator="," suffix={rate == null ? '' : '%'} styles={{ content: { color: rate == null ? undefined : rate >= 95 ? '#389e0d' : '#cf1322' } }} /></Card></Col>
        <Col xs={8}><Card><Statistic title="Ô lệch" value={x} /></Card></Col>
        <Col xs={8}><Card><Statistic title="Ô thiếu số" value={miss} /></Card></Col>
      </Row>
      <Card title="Kết quả theo ngày" extra={<Flex gap={12}><span>{ic('k')} Khớp</span><span>{ic('x')} Lệch</span><span>{ic('m')} Thiếu</span></Flex>}>
        <RTable mobile="scroll" className="recon" size="small" pagination={false} dataSource={rows} scroll={{ x: 700 }} columns={[
          { title: 'Thị trường', dataIndex: 'm', render: (m: MarketView) => m.name, fixed: 'left' as const, width: 120 },
          ...data.days.map((d, j) => ({ title: d.slice(8, 10) + '/' + d.slice(5, 7), dataIndex: 'd' + j, align: 'center' as const, render: (c: ParallelCell, r: { m: MarketView }) => <Tooltip title={c.s === 'off' ? 'Ngày nghỉ' : `Bot: ${fmt(c.bot, r.m.dec)} · Nhập tay: ${fmt(c.man, r.m.dec)}`}>{ic(c.s)}</Tooltip> })),
        ]} />
        {mism.length > 0 && <Alert style={{ marginTop: 16 }} type="warning" showIcon title={`${mism.length} ô lệch cần xem lại`}
          description={<ul style={{ margin: 0, paddingLeft: 18 }}>{mism.slice(0, 20).map((r, j) => <li key={j}>{r.m.name} {r.d.split('-').reverse().join('/')}: bot {fmt(r.c.bot, r.m.dec)}, nhập tay {fmt(r.c.man, r.m.dec)} (lệch {fmt(r.c.dev, 3)}%)</li>)}</ul>} />}
      </Card>
      <Modal open={entry} onCancel={() => setEntry(false)} onOk={save} okText="Lưu" cancelText="Huỷ" title="Nhập số đối chiếu" destroyOnHidden>
        <Form form={form} layout="vertical" initialValues={{ m: M[0].id, d: dayjs(ymd(TODAY)) }}>
          <Flex gap={12}>
            <Form.Item name="m" label="Thị trường" style={{ flex: 1 }}><Select options={mOpts()} /></Form.Item>
            <Form.Item name="d" label="Ngày" style={{ flex: 1 }}><DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} /></Form.Item>
          </Flex>
          <Flex gap={12}>
            <Form.Item name="b" label="Mua" rules={[{ required: true }]} style={{ flex: 1 }}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="s" label="Bán" rules={[{ required: true }]} style={{ flex: 1 }}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
          </Flex>
        </Form>
      </Modal>
    </>
  );
}
