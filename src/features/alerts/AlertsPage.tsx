import React, { useState } from 'react';
import { Card, Row, Col, Flex, Tag, Segmented, Modal, Form, InputNumber, Input, Typography, Tooltip, App as AntApp } from 'antd';
import { WarningOutlined, CheckCircleOutlined, EditOutlined, CloseCircleOutlined } from '@ant-design/icons';
import { TODAY, dmy, vnTime } from '../../core/config.ts';
import { M, MP, L, fmt, buy, sell, S, isWk } from '../../core/store/data.ts';
import { PageHead, FlagTag, useStore, EditBtn, go, useAction, ItemList, RTable } from '../../core/ui/kit.tsx';
import { post, ApiError } from '../../core/api/client.ts';
import type { AlertView, MarketView } from '../../core/store/data.ts';

/* ---------------- Cảnh báo và nhập tay (TN13, ĐX1) ---------------- */
const KIND_LBL: Record<string, string> = { listed: 'niêm yết', free: 'tự do' };
export function Alerts() {
  const { role } = useStore();
  const { modal } = AntApp.useApp();
  const act = useAction();
  const [flt, setFlt] = useState<string>('open');
  const [entry, setEntry] = useState<{ m: MarketView; free: boolean } | null>(null); // {m, free}
  const [form] = Form.useForm();
  const list = S.alerts.filter(a => (flt === 'open' ? a.open : flt === 'closed' ? !a.open : true));
  const prevI = (i: number) => { let k = i - 1; while (k > 0 && isWk(k)) k--; return Math.max(0, k); };
  const openEntry = (m: MarketView, free: boolean) => {
    setEntry({ m, free });
    const i = m.has[L] ? L : prevI(L), dec = m.dec;
    const fv = m.fr ? m.fr[i] : null, bv = buy(m, i), sv = sell(m, i);
    form.setFieldsValue(free ? { v: fv != null ? +fv.toFixed(dec) : null, why: '' } : { b: bv != null ? +bv.toFixed(dec) : null, s: sv != null ? +sv.toFixed(dec) : null, why: '' });
  };
  const send = (body: Record<string, unknown>, confirm: boolean) => post('rates/manual', { ...body, confirm });
  const save = () => form.validateFields().then(async (v: { v?: number; b?: number; s?: number; why: string }) => {
    const { m, free } = entry!;
    const body = free ? { market: m.id, kind: 'free', value: v.v, reason: v.why } : { market: m.id, kind: 'listed', buy: v.b, sell: v.s, reason: v.why };
    try { await act(() => send(body, false), 'Đã lưu và đóng cảnh báo liên quan'); setEntry(null); }
    catch (e) {
      if (e instanceof ApiError && (e.body as { confirm?: boolean } | null)?.confirm) modal.confirm({ title: 'Xác nhận số lệch lớn', content: e.message, okText: 'Đúng, lưu số này', cancelText: 'Xem lại',
        onOk: async () => { await act(() => send(body, true), 'Đã lưu và đóng cảnh báo liên quan'); setEntry(null); } });
    }
  });
  const onAct = (a: AlertView) => (a.act === 'Nhập bù' ? openEntry(MP[a.m], false) : a.act === 'Nhập tay' ? openEntry(MP[a.m], true) : go('bieu-do/' + a.m));
  const close = (a: AlertView) => act(() => post(`alerts/${a.id}/close`, { note: 'Đóng tay' }), 'Đã đóng cảnh báo');
  const daily = [
    ...M.map(m => ({ key: m.id, m, free: false, ok: m.has[L], st: m.flag[L] })),
    ...M.filter(m => m.fr).map(m => ({ key: m.id + 'f', m, free: true, ok: !m.frMissing, st: m.frMissing ? 'Chờ nhập tay' : m.frFlag?.[L] })),
  ];
  const kv = (b: number | null, s: number | null, mm: number | null) => (b == null && mm == null ? '–' : b === s || s == null ? fmt(mm ?? b, 2) : `${fmt(b, 2)} / ${fmt(s, 2)}`);
  return (
    <>
      <PageHead title="Cảnh báo và nhập tay" tn="TN13 · TN03 · ĐX1" desc="Hệ thống chưa có số sau số lần thử quy định sẽ báo chuyên viên; chuyên viên nhập bù và hệ thống lưu vết mọi lần sửa."
        extra={[<Segmented key="f" value={flt} onChange={setFlt} options={[{ value: 'open', label: 'Đang mở' }, { value: 'closed', label: 'Đã đóng' }, { value: 'all', label: 'Tất cả' }]} />]} />
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <Card title="Cảnh báo">
            <ItemList empty="Không có cảnh báo" items={list.map(a => ({ key: a.id, actions: a.open ? [
                a.act && <EditBtn key="a" role={a.act === 'Xem biểu đồ' ? 'cv' : role} size="small" type="primary" onClick={() => onAct(a)}>{a.act}</EditBtn>,
                <EditBtn key="c" role={role} size="small" onClick={() => close(a)}>Đóng</EditBtn>,
              ].filter(Boolean) : [<Tooltip key="d" title={a.closed_note || ''}><Tag icon={<CheckCircleOutlined />} color="success">Đã đóng</Tag></Tooltip>],
              icon: a.lvl === 'error' ? <CloseCircleOutlined style={{ color: '#cf1322', fontSize: 20 }} /> : a.lvl === 'warning' ? <WarningOutlined style={{ color: '#d48806', fontSize: 20 }} /> : <CheckCircleOutlined style={{ color: '#389e0d', fontSize: 20 }} />,
              title: <span>{MP[a.m]?.name} · {a.ti}</span>,
              desc: <span>{a.t} · ngày số liệu {(a.d as string).split('-').reverse().join('/')}{a.de ? ' · ' + a.de : ''}</span> }))} />
          </Card>
        </Col>
        <Col xs={24} xl={11}>
          <Card title="Bảng nhập tay hằng ngày (ĐX1)" extra={<Typography.Text type="secondary">Ngày {dmy(TODAY)}</Typography.Text>}>
            <RTable size="small" pagination={false} dataSource={daily} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: (m, r) => <span>{m.name}<span style={{ opacity: .6 }}>{r.free ? ' · tự do' : ' · niêm yết'}</span></span> },
              { title: 'Hôm nay', dataIndex: 'st', render: f => <FlagTag f={f} /> },
              { title: '', key: 'a', align: 'right' as const, render: (_, r) => <EditBtn role={role} size="small" icon={<EditOutlined />} type={r.ok ? 'default' : 'primary'} onClick={() => openEntry(r.m, r.free)}>{r.ok ? 'Sửa' : 'Nhập'}</EditBtn> },
            ]} />
          </Card>
        </Col>
      </Row>
      <Card title="Lịch sử sửa số liệu" style={{ marginTop: 16 }}>
        <RTable size="small" rowKey="id" pagination={{ pageSize: 10, showSizeChanger: false }} dataSource={S.log} scroll={{ x: 800 }} columns={[
          { title: 'Thời điểm', dataIndex: 'at', render: v => vnTime(v), width: 140 }, { title: 'Người sửa', dataIndex: 'user_name' },
          { title: 'Số liệu', key: 'm', render: (_, r) => `${MP[r.market_id]?.name} · ${KIND_LBL[r.kind]} · ${r.d.split('-').reverse().join('/')}` },
          { title: 'Số cũ', key: 'o', className: 'num', render: (_, r) => kv(r.old_buy, r.old_sell, r.old_mid) }, { title: 'Số mới', key: 'n', className: 'num', render: (_, r) => kv(r.new_buy, r.new_sell, r.new_mid) }, { title: 'Lý do', dataIndex: 'reason' },
        ]} />
      </Card>
      <Modal open={!!entry} onCancel={() => setEntry(null)} onOk={save} okText="Lưu" cancelText="Huỷ" destroyOnHidden
        title={entry ? `Nhập tay ${entry.free ? 'giá tự do' : 'tỷ giá niêm yết'} · ${entry.m.name} · ${dmy(TODAY)}` : ''}>
        {entry && <Form form={form} layout="vertical">
          {entry.free
            ? <Form.Item name="v" label={`Giá tự do (${entry.m.cur} cho 1 USD)`} rules={[{ required: true }]}><InputNumber style={{ width: '100%' }} min={0} /></Form.Item>
            : <Flex gap={12}>
              <Form.Item name="b" label="Mua" rules={[{ required: true }]} style={{ flex: 1 }}><InputNumber style={{ width: '100%' }} min={0} /></Form.Item>
              <Form.Item name="s" label="Bán" rules={[{ required: true }]} style={{ flex: 1 }}><InputNumber style={{ width: '100%' }} min={0} /></Form.Item>
            </Flex>}
          <Form.Item name="why" label="Nguồn và lý do" rules={[{ required: true, message: 'Cần ghi nguồn lấy số' }]}><Input.TextArea rows={2} placeholder={entry.free ? 'Ví dụ: số từ trang khảo sát giá chợ lúc 15:30' : 'Ví dụ: trang nguồn chưa có số, lấy số trên ảnh bảng giá tại quầy'} /></Form.Item>
          <Typography.Text type="secondary">Số gợi ý sẵn là số gần nhất đang có. Hệ thống lưu người sửa, số cũ và số mới.</Typography.Text>
        </Form>}
      </Modal>
    </>
  );
}
