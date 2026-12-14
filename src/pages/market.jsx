import React from 'react';
import { Card, Row, Col, Flex, Tag, Typography, Button, Table, Descriptions, Breadcrumb, Alert, Tabs, Select } from 'antd';
import { ArrowLeftOutlined, LineChartOutlined, FileTextOutlined, RiseOutlined } from '@ant-design/icons';
import { M, MP, L, D, fmt, pct, dstr, buy, sell, planAt, isWk, srcAt } from '../data.js';
import { useStore, go, FlagTag, DevTag } from '../ui.jsx';
import { useForecast } from '../fcStore.js';
import { dailyBars, hasDayCandle } from '../ta.js';
import TechChart, { UPC, DNC } from './techchart.jsx';
import { ReportTab } from './biz.jsx';
import { ForecastTab } from './forecast.jsx';

// Một màn chi tiết cho mỗi thị trường, ba tab. Mỗi tab có đường dẫn riêng để menu sáng đúng mục:
// #thi-truong/<id> (Biểu đồ, mở từ bảng điện), #bieu-do/<id> (Báo cáo, từ menu), #du-bao/<id> (Dự báo, từ menu).
const TABS = [
  { key: 'bieu-do', route: 'thi-truong', label: 'Biểu đồ', icon: <LineChartOutlined />, crumb: 'Bảng điện tỷ giá', home: 'bang-dien' },
  { key: 'bao-cao', route: 'bieu-do', label: 'Báo cáo', icon: <FileTextOutlined />, crumb: 'Biểu đồ và báo cáo' },
  { key: 'du-bao', route: 'du-bao', label: 'Dự báo', icon: <RiseOutlined />, crumb: 'Dự báo' },
];
const mOpts = M.map(x => ({ value: x.id, label: `USD/${x.cur} · ${x.name}` }));

const back = (bars, n) => bars[Math.max(0, bars.length - 1 - n)];

export default function Market({ tab = 'bieu-do' }) {
  const { param, dark } = useStore();
  const m = MP[param] || MP.vn;
  const { fc } = useForecast();
  const f = fc[m.id];
  const bars = dailyBars(m), lastB = bars[bars.length - 1], prevB = bars[bars.length - 2];
  const up = UPC[dark ? 'dark' : 'light'], dn = DNC[dark ? 'dark' : 'light'];
  const col = v => (v > 0 ? up : v < 0 ? dn : undefined);
  const ch = lastB.c - prevB.c, chp = (lastB.c / prevB.c - 1) * 100;
  const y52 = bars.slice(-252), hi52 = Math.max(...y52.map(b => b.h)), lo52 = Math.min(...y52.map(b => b.l));
  const ret = n => (lastB.c / back(bars, n).c - 1) * 100;
  const ytdI = bars.findIndex(b => new Date(b.t).getFullYear() === 2026), ytd = (lastB.c / bars[ytdI - 1].c - 1) * 100;
  const plan = planAt(m, L), dev = (m.mid[L] / plan - 1) * 100;
  const fdev = m.fr && !m.frMissing ? (m.fr[L] / m.mid[L] - 1) * 100 : null;
  const recent = bars.slice(-15).reverse().map((b, k, a) => ({ ...b, key: b.t, chg: a[k + 1] ? (b.c / a[k + 1].c - 1) * 100 : (b.c / bars[bars.length - 16].c - 1) * 100 }));
  const n = (v, d = m.dec) => fmt(v, d);
  const T = TABS.find(t => t.key === tab) || TABS[0], to = id => go(T.route + '/' + id);
  const stat = (t, v, c) => <div style={{ minWidth: 120 }}><div style={{ fontSize: 12, opacity: .65 }}>{t}</div><div className="num" style={{ fontWeight: 600, color: c }}>{v}</div></div>;

  return (
    <>
      <Breadcrumb style={{ marginBottom: 10 }} items={[{ title: T.home ? <a onClick={() => go(T.home)}>{T.crumb}</a> : T.crumb }, { title: 'USD/' + m.cur + ' · ' + m.name }]} />
      {/* dải giá các thị trường, bấm để chuyển */}
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 6, marginBottom: 12 }}>
        {M.map(x => { const b = dailyBars(x), a = b[b.length - 1], p = b[b.length - 2], cp = (a.c / p.c - 1) * 100; return (
          <Card key={x.id} size="small" hoverable onClick={() => to(x.id)} style={{ flex: '0 0 auto', minWidth: 132, borderColor: x.id === m.id ? '#1677ff' : undefined }} styles={{ body: { padding: '6px 10px' } }}>
            <div style={{ fontSize: 12, opacity: .7 }}>USD/{x.cur}</div>
            <div className="num" style={{ fontWeight: 600 }}>{fmt(a.c, x.dec)} <span style={{ fontSize: 12, color: col(cp) }}>{pct(cp)}</span></div>
          </Card>); })}
      </div>

      <Card style={{ marginBottom: 16 }}>
        <Flex justify="space-between" align="flex-start" wrap gap={16}>
          <div>
            <Flex align="center" gap={8} wrap>
              <Typography.Title level={3} style={{ margin: 0 }}>USD/{m.cur}</Typography.Title>
              <Typography.Text type="secondary">Đô la Mỹ sang {m.cur} · {m.name}</Typography.Text>
              <FlagTag f={m.flag[L]} />
              <Tag>Nguồn {srcAt(m, L)}</Tag>
            </Flex>
            <Flex align="baseline" gap={12} wrap style={{ marginTop: 6 }}>
              <span className="num" style={{ fontSize: 34, fontWeight: 700, color: col(ch) }}>{n(lastB.c)}</span>
              <span className="num" style={{ fontSize: 18, color: col(ch) }}>{(ch > 0 ? '+' : '') + n(ch)} ({pct(chp)})</span>
            </Flex>
            <Typography.Text type="secondary">Tỷ giá trung bình niêm yết ngày {dstr(D[L])} · giờ chạy {m.run} ({m.tz})</Typography.Text>
          </div>
          <Flex gap={8} wrap>
            <Select value={m.id} onChange={to} options={mOpts} style={{ width: 230 }} showSearch optionFilterProp="label" aria-label="Chọn thị trường" />
            <Button icon={<ArrowLeftOutlined />} onClick={() => go('bang-dien')}>Bảng điện</Button>
          </Flex>
        </Flex>
        <Flex gap={24} wrap style={{ marginTop: 16 }}>
          {stat('Mua / Bán', n(buy(m, L)) + ' / ' + n(sell(m, L)))}
          {hasDayCandle(m) ? <>
            {stat('Mở cửa', n(lastB.o, m.dec + 1))}
            {stat('Cao / Thấp phiên', n(lastB.h, m.dec + 1) + ' / ' + n(lastB.l, m.dec + 1))}
          </> : <>
            {stat('Phiên trước', n(prevB.c))}
            {stat('Cập nhật', '1 giá mỗi ngày')}
          </>}
          {stat('Cao / Thấp 52 tuần', n(hi52) + ' / ' + n(lo52))}
          {stat('1 tuần', pct(ret(5)), col(ret(5)))}
          {stat('1 tháng', pct(ret(21)), col(ret(21)))}
          {stat('Từ đầu năm', pct(ytd), col(ytd))}
          {stat('1 năm', pct(ret(252)), col(ret(252)))}
          {stat('Biến động năm', f ? fmt(f.volYear, 1) + '%' : '…')}
          {stat('Kế hoạch tháng 12', <span>{n(plan)} <DevTag v={dev} /></span>)}
          {m.fr && stat('Giá tự do', fdev == null ? 'Chờ nhập tay' : n(m.fr[L]) + ' (' + pct(fdev, 1) + ')')}
        </Flex>
      </Card>

      <Tabs activeKey={T.key} onChange={k => go(TABS.find(t => t.key === k).route + '/' + m.id)} size="large"
        items={TABS.map(t => ({ key: t.key, label: t.label, icon: t.icon }))} style={{ marginBottom: 4 }} />

      {T.key === 'bao-cao' && <ReportTab m={m} />}
      {T.key === 'du-bao' && <ForecastTab m={m} />}
      {T.key === 'bieu-do' && <>
      <Card title="Biểu đồ kỹ thuật" style={{ marginBottom: 16 }} extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>Dữ liệu mẫu 2016 – {dstr(D[L])}</Typography.Text>}>
        <TechChart m={m} fc={f} />
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={10}>
          <Card title="Dự báo (Ensemble)" extra={<a onClick={() => go('du-bao/' + m.id)}>Chi tiết mô hình</a>}>
            {f ? (
              <>
                <Table size="small" pagination={false} rowKey="k" dataSource={f.hz} columns={[
                  { title: 'Kỳ hạn', dataIndex: 'label' },
                  { title: 'Dự báo', dataIndex: 'ens', align: 'right', render: (v, r) => <span className="num"><b>{n(v)}</b> <span style={{ color: col(v - f.last), fontSize: 12 }}>{pct((v / f.last - 1) * 100)}</span></span> },
                  { title: 'Dải 80%', key: 'b', align: 'right', render: (_, r) => <span className="num" style={{ fontSize: 12 }}>{n(r.lo80)} – {n(r.hi80)}</span> },
                  { title: 'Theil U', key: 'u', align: 'right', render: (_, r) => <span className="num">{r.stat.ens ? fmt(r.stat.ens.theil, 2) : '–'}</span> },
                ]} />
                <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>Tham khảo. Theil U dưới 1 là tốt hơn cách đoán giữ nguyên tỷ giá hôm nay.</Typography.Paragraph>
              </>
            ) : <Typography.Text type="secondary">Đang chạy mô hình…</Typography.Text>}
          </Card>
        </Col>
        <Col xs={24} xl={8}>
          <Card title="Phiên gần đây">
            <Table size="small" pagination={false} dataSource={recent} scroll={{ y: 300 }} columns={[
              { title: 'Ngày', dataIndex: 't', render: t => dstr(new Date(t)) },
              { title: 'Đóng', dataIndex: 'c', align: 'right', render: v => <span className="num">{n(v)}</span> },
              { title: '%', dataIndex: 'chg', align: 'right', render: v => <span className="num" style={{ color: col(v) }}>{pct(v)}</span> },
              ...(hasDayCandle(m) ? [{ title: 'Cao – Thấp', key: 'hl', align: 'right', render: (_, r) => <span className="num" style={{ fontSize: 12 }}>{n(r.h)} – {n(r.l)}</span> }] : []),
            ]} />
          </Card>
        </Col>
        <Col xs={24} xl={6}>
          <Card title="Thông tin nguồn">
            <Descriptions size="small" column={1} items={[
              { label: 'Nguồn', children: m.src }, { label: 'Trang', children: m.url }, { label: 'Cách lấy', children: m.lvl },
              { label: 'Quy tắc', children: m.rule }, { label: 'Giờ chạy', children: m.run + ' (' + m.tz + ')' },
              { label: 'Lãi suất, lạm phát (mẫu)', children: fmt(m.i * 100, 1) + '% · ' + fmt(m.pi * 100, 1) + '%' },
            ]} />
          </Card>
        </Col>
      </Row>
      {m.id === 'mm' && <Alert style={{ marginTop: 16 }} type="info" showIcon title="Myanmar đang neo tỷ giá chính thức nên biểu đồ gần như đi ngang; giá tự do chênh rất xa." />}
      </>}
    </>
  );
}
