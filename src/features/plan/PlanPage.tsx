import React, { useState } from 'react';
import { Card, Statistic, Row, Col, Flex, Tag, Button, Select, Segmented, Modal, Form, InputNumber, Input, DatePicker, Timeline, Typography, Empty } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { Y, MO, ymd } from '../../core/config.ts';
import { M, MP, L, D, fmt, dstr, verAt } from '../../core/store/data.ts';
import { fcNow } from '../forecast/fc-store.ts';
import { PageHead, useStore, EditBtn, go, useAction, RTable } from '../../core/ui/kit.tsx';
import { post } from '../../core/api/client.ts';

import { mOpts } from '../../core/ui/rate-chart.tsx';
import type { Dayjs } from 'dayjs';
import type { PlanVersion } from '../../core/store/data.ts';

/* ---------------- Tỷ giá kế hoạch (TN05, TN12) ---------------- */
export function Plan() {
  const { role } = useStore();
  const act = useAction();
  const [mid, setMid] = useState(M[0].id);
  const [year, setYear] = useState(Y);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const m = MP[mid];
  const vers = m.verAll.filter(v => v.year === year);
  const lastOf = (list: PlanVersion[]) => [...list].reverse().find(v => !v.draft) || null;
  const cur = year === Y ? verAt(m, D[L]) : lastOf(vers);
  const data = [...Array(12)].map((_, mo) => ({ key: mo, mo, ...Object.fromEntries(vers.map(v => ['v' + v.v, v.vals[mo]])), eff: (year === Y ? verAt(m, new Date(Y, mo, 1)) : (() => { let r = null; for (const v of vers) if (!v.draft && v.eff <= new Date(year, mo, 1)) r = v; return r || lastOf(vers); })())?.v }));
  const f = fcNow(mid), fz = f ? f.hz : [], sug1 = fz[0], sugY = fz.filter(q => q.kinds.includes('year'))[1] || fz[fz.length - 1];
  const save = (draft: boolean) => form.validateFields().then(async (v: { eff: Dayjs; base?: number; adj?: number; note?: string }) => {
    const eff = v.eff.toDate(), y = eff.getFullYear(), fromMo = eff.getMonth();
    // năm đã có kế hoạch: điều chỉnh từ tháng hiệu lực; năm chưa có: lập từ bản đang áp dụng của năm nay, hoặc từ số nhập
    const baseVer = lastOf(m.verAll.filter(x => x.year === y)) || (y > Y ? verAt(m, D[L]) : null);
    const base = baseVer ? baseVer.vals : Array(12).fill(v.base);
    const same = baseVer && baseVer.year === y;
    const vals = base.map((x: number, mo: number) => (!same || mo >= fromMo ? x * (1 + (v.adj || 0) / 100) : x));
    await act(() => post('plans', { market: mid, year: y, eff: ymd(eff), vals, note: v.note, draft }), draft ? 'Đã lưu nháp' : `Đã ban hành, áp dụng từ ${dstr(eff)}`);
    setOpen(false); form.resetFields(); setYear(y);
  });
  const commit = (v: PlanVersion) => act(() => post(`plans/${v.id}/publish`), 'Đã ban hành v' + v.v);
  return (
    <>
      <PageHead title="Tỷ giá kế hoạch" tn="TN05 · TN06 · TN12" desc="Mỗi lần điều chỉnh là một phiên bản mới có ngày hiệu lực; số cũ được giữ để đối chiếu."
        extra={[<Select key="m" value={mid} onChange={setMid} options={mOpts()} style={{ width: 220 }} />,
          <Segmented key="y" value={year} onChange={setYear} options={[Y, Y + 1].map(y => ({ value: y, label: 'Năm ' + y }))} />,
          <EditBtn key="n" role={role} type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>Tạo phiên bản mới</EditBtn>]} />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          <Card title="Các phiên bản">
            {vers.length ? <Timeline items={[...vers].reverse().map(v => ({
              color: v.draft ? 'gray' : v === cur ? 'blue' : 'green',
              content: <div>
                <Flex gap={6} align="center" wrap><b>v{v.v}</b>{v === cur && <Tag color="blue">Đang áp dụng</Tag>}{v.draft && <Tag>Nháp</Tag>}</Flex>
                <div>Hiệu lực từ {dstr(v.eff)} · {v.by}</div>
                <Typography.Text type="secondary">{v.note}</Typography.Text>
                {v.draft && <div style={{ marginTop: 6 }}><EditBtn role={role} size="small" onClick={() => commit(v)}>Ban hành</EditBtn></div>}
              </div>,
            }))} /> : <Empty description={`Chưa có kế hoạch năm ${year} của ${m.name}`} />}
          </Card>
          <Card title="Gợi ý từ dự báo" style={{ marginTop: 16 }}>
            {sug1 ? <>
              <Statistic title={`Dự báo ${sug1.short.toLowerCase()} · ${sug1.date}`} value={fmt(sug1.ens, m.dec)} />
              <Statistic style={{ marginTop: 8 }} title={`Dự báo ${sugY.short.toLowerCase()}, gợi ý nháp kế hoạch năm sau`} value={fmt(sugY.ens, m.dec)} />
              <Typography.Text type="secondary">Dải 80%: {fmt(sugY.lo80, m.dec)} – {fmt(sugY.hi80, m.dec)}</Typography.Text>
            </> : <Typography.Text type="secondary">Chưa đủ số liệu lịch sử để dự báo.</Typography.Text>}
            <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>Chỉ để tham khảo khi lập kế hoạch năm sau (TN12). Chuyên viên quyết định số chính thức, hệ thống không tự áp dụng. <a onClick={() => go('du-bao/' + m.id)}>Xem các mô hình</a></Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} lg={16}>
          <Card title={`Kế hoạch năm ${year} · USD/${m.cur}`}>
            <RTable size="small" pagination={false} dataSource={data} scroll={{ x: 500 }} columns={[
              { title: 'Tháng', dataIndex: 'mo', render: v => 'Tháng ' + (v + 1) },
              ...vers.map(v => ({ title: <span>v{v.v}{v.draft ? ' (nháp)' : ''}</span>, dataIndex: 'v' + v.v, align: 'right' as const, render: (x: number | null, r: { eff?: number }) => <span className="num" style={{ fontWeight: r.eff === v.v ? 700 : 400, opacity: r.eff === v.v || v.draft ? 1 : .55 }}>{fmt(x, m.dec)}</span> })),
            ]} />
            <Typography.Text type="secondary">Số in đậm là phiên bản có hiệu lực của tháng đó.</Typography.Text>
          </Card>
        </Col>
      </Row>
      <Modal open={open} onCancel={() => setOpen(false)} title={'Phiên bản kế hoạch mới · ' + m.name} destroyOnHidden
        footer={[<Button key="c" onClick={() => setOpen(false)}>Huỷ</Button>, <Button key="d" onClick={() => save(true)}>Lưu nháp</Button>, <Button key="s" type="primary" onClick={() => save(false)}>Ban hành</Button>]}>
        <Form form={form} layout="vertical" initialValues={{ eff: dayjs(year > Y ? new Date(year, 0, 1) : new Date(Y, Math.min(11, MO + 1), 1)), adj: 0, base: sug1 ? +sug1.ens.toFixed(m.dec) : null }}>
          <Form.Item name="eff" label="Ngày hiệu lực" rules={[{ required: true }]}><DatePicker picker="month" format="MM/YYYY" style={{ width: '100%' }} /></Form.Item>
          {cur || (year > Y && verAt(m, D[L]))
            ? <Form.Item name="adj" label="Điều chỉnh so với bản đang áp dụng (%) cho các tháng từ ngày hiệu lực"><InputNumber step={0.5} style={{ width: '100%' }} /></Form.Item>
            : <Form.Item name="base" label={`Tỷ giá kế hoạch (${m.cur} cho 1 USD), áp dụng cho các tháng`} rules={[{ required: true, message: 'Nhập tỷ giá kế hoạch' }]}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>}
          <Form.Item name="note" label="Lý do điều chỉnh" rules={[{ required: true, message: 'Cần ghi lý do để lưu vết' }]}><Input.TextArea rows={2} /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}
