import React, { useMemo, useState } from 'react';
import { Card, Row, Col, Flex, Tag, Typography, Select, Segmented, Checkbox, Table, Statistic, Alert, Tooltip, App as AntApp } from 'antd';
import { PlayCircleOutlined } from '@ant-design/icons';
import { ResponsiveContainer, ComposedChart, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, ReferenceLine } from 'recharts';
import { M, MP, L, D, fmt, pct, S, ME, isWk } from '../data.js';
import { PageHead, useStore, useSer, EditBtn, logAct } from '../ui.jsx';
import { useForecast } from '../fcStore.js';
import { MODELS, HORIZONS, US } from '../forecast.js';

const mOpts = M.map(m => ({ value: m.id, label: `${m.name} (${m.cur})` }));
const p2 = n => String(n).padStart(2, '0');
const lab = t => { const d = new Date(t); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + String(d.getFullYear()).slice(2); };
const MC = { light: { rw: '#666666', drift: '#f47230', holt: '#00b894', ar1: '#a35dd6', ppp: '#f2a600', uip: '#e0457b' }, dark: { rw: '#9c9c9c', drift: '#e76624', holt: '#00a888', ar1: '#b37be6', ppp: '#d28e05', uip: '#e8608e' } };

export function Forecast() {
  const { role, dark, param, bump } = useStore();
  const { message } = AntApp.useApp();
  const c = useSer(), mc = MC[dark ? 'dark' : 'light'];
  const [mid, setMid] = useState(MP[param] ? param : 'vn');
  const [hk, setHk] = useState('m6');
  const [months, setMonths] = useState(12);
  const [show, setShow] = useState(['rw', 'ppp']);
  const { fc, busy, run } = useForecast();
  const m = MP[mid], f = fc[mid], H = f && f.hz.find(z => z.k === hk);

  const data = useMemo(() => {
    if (!f) return [];
    const out = [];
    const hist = []; for (let i = 0; i <= L; i++) if (!isWk(i)) hist.push(i);
    const back = Math.round(months * 21 * 1.5);
    for (let k = Math.max(0, hist.length - back); k < hist.length; k += 5) { const i = hist[k]; out.push({ d: lab(D[i].getTime()), act: m.mid[i] }); }
    const lastI = hist[hist.length - 1]; if (out[out.length - 1].d !== lab(D[lastI].getTime())) out.push({ d: lab(D[lastI].getTime()), act: m.mid[lastI] });
    const H2 = Math.round(months * 21);
    f.path.filter(p => p.h <= H2).forEach((p, k) => {
      const row = { d: lab(p.t), ens: p.ens, b80: [p.lo80, p.hi80], b95: [p.lo95, p.hi95], ...Object.fromEntries(MODELS.map(md => [md.k, p[md.k]])) };
      if (k === 0) Object.assign(out[out.length - 1], row, { d: out[out.length - 1].d }); else out.push(row);
    });
    return out;
  }, [f, months, m]);

  const doRun = () => {
    const t = Date.now();
    run().then(res => {
      const ms = Date.now() - t;
      S.runs.unshift({ k: Date.now(), t: '11/12/2026 ' + new Date().toTimeString().slice(0, 5), m: 'Cả 9 thị trường', mod: 'Ensemble và 6 mô hình', h: '1 tuần – 1 năm', ms, u: ME[role] });
      logAct(ME[role], 'Dự báo', 'Chạy lại dự báo và kiểm định ngược cho 9 thị trường');
      message.success(`Đã chạy lại dự báo cho ${res.length} thị trường trong ${fmt(ms)} ms`); bump();
    });
  };

  const best = H ? MODELS.reduce((a, md) => (H.stat[md.k] && (!a || H.stat[md.k].mape < H.stat[a].mape) ? md.k : a), null) : null;
  const ens = H && H.stat.ens;
  const dec = m.dec, n = v => fmt(v, dec);

  return (
    <>
      <PageHead title="Dự báo tỷ giá" tn="TN10 · TN11 · TN12"
        desc="Sáu mô hình chạy song song ngay trong trình duyệt; con số chính là Ensemble, trộn theo sai số kiểm định ngược."
        extra={[<EditBtn key="r" role={role} type="primary" icon={<PlayCircleOutlined />} loading={busy} onClick={doRun}>Chạy lại dự báo</EditBtn>]} />
      <Alert type="info" showIcon style={{ marginBottom: 16 }}
        title="Dự báo chỉ để tham khảo. Ở kỳ ngắn, tỷ giá rất khó đoán hơn cách giữ nguyên số hôm nay, nên giá trị chính nằm ở dải tin cậy. Số trong demo tính trên dữ liệu mẫu." />
      <Card style={{ marginBottom: 16 }}>
        <Flex gap={12} wrap align="center">
          <Select value={mid} onChange={setMid} options={mOpts} style={{ width: 220 }} />
          <Segmented value={hk} onChange={setHk} options={HORIZONS.map(z => ({ value: z.k, label: z.label }))} />
          <Flex align="center" gap={6}><Typography.Text type="secondary">Đường dự báo</Typography.Text>
            <Segmented value={months} onChange={setMonths} options={[{ value: 6, label: '6 tháng' }, { value: 12, label: '1 năm' }, { value: 24, label: '2 năm' }]} /></Flex>
        </Flex>
        <Flex gap={8} wrap align="center" style={{ marginTop: 12 }}>
          <Typography.Text type="secondary">Hiện thêm mô hình:</Typography.Text>
          <Checkbox.Group value={show} onChange={setShow} options={MODELS.map(md => ({ value: md.k, label: <span style={{ color: mc[md.k] }}>{md.name}</span> }))} />
        </Flex>
      </Card>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={16}>
          <Card title={`USD/${m.cur} · thực tế và dự báo ${months === 24 ? '2 năm' : months === 12 ? '1 năm' : '6 tháng'}`}>
            {f ? (
              <ResponsiveContainer width="100%" height={380}>
                <ComposedChart data={data} margin={{ top: 8, right: 16, left: 8 }}>
                  <CartesianGrid stroke={c.grid} vertical={false} />
                  <XAxis dataKey="d" tick={{ fontSize: 11, fill: c.axis }} stroke={c.grid} minTickGap={30} />
                  <YAxis tick={{ fontSize: 11, fill: c.axis }} domain={['auto', 'auto']} width={74} stroke={c.grid} tickFormatter={v => v.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} />
                  <RTooltip formatter={(v, name) => [Array.isArray(v) ? v.map(n).join(' – ') : n(v), name]} />
                  <Area dataKey="b95" name="Dải 95%" stroke="none" fill={c.buy} fillOpacity={0.1} isAnimationActive={false} />
                  <Area dataKey="b80" name="Dải 80%" stroke="none" fill={c.buy} fillOpacity={0.2} isAnimationActive={false} />
                  <Line dataKey="act" name="Thực tế" stroke={c.mid} strokeWidth={2} dot={false} isAnimationActive={false} />
                  {MODELS.filter(md => show.includes(md.k)).map(md => <Line key={md.k} dataKey={md.k} name={md.name} stroke={mc[md.k]} strokeWidth={1.5} strokeDasharray="3 3" dot={false} isAnimationActive={false} />)}
                  <Line dataKey="ens" name="Ensemble" stroke={c.buy} strokeWidth={2.5} strokeDasharray="7 4" dot={false} isAnimationActive={false} />
                  <ReferenceLine x={lab(f.lastT)} stroke={c.axis} strokeDasharray="2 4" label={{ value: 'Hôm nay', fill: c.axis, fontSize: 11, position: 'insideTopLeft' }} />
                </ComposedChart>
              </ResponsiveContainer>
            ) : <Typography.Text type="secondary">Đang chạy mô hình…</Typography.Text>}
          </Card>
        </Col>
        <Col xs={24} xl={8}>
          <Card title={`Ensemble sau ${H ? H.label : ''}`}>
            {H && (
              <>
                <Statistic value={n(H.ens)} suffix={<span style={{ fontSize: 14 }}>{pct((H.ens / f.last - 1) * 100)}</span>} />
                <Flex vertical gap={2} style={{ marginTop: 4 }}>
                  <Typography.Text>Dải 80%: <span className="num">{n(H.lo80)} – {n(H.hi80)}</span></Typography.Text>
                  <Typography.Text>Dải 95%: <span className="num">{n(H.lo95)} – {n(H.hi95)}</span></Typography.Text>
                </Flex>
                <Flex gap={8} wrap style={{ marginTop: 12 }}>
                  <Tag color={ens && ens.mape > S.thr.mape ? 'warning' : 'success'}>MAPE {ens ? fmt(ens.mape, 2) + '%' : '–'}</Tag>
                  <Tooltip title="Sai số chia cho sai số của Random Walk. Dưới 1 là tốt hơn giữ nguyên tỷ giá hôm nay."><Tag color={ens && ens.theil < 1 ? 'success' : 'default'}>Theil U {ens ? fmt(ens.theil, 2) : '–'}</Tag></Tooltip>
                  <Tooltip title="Tỷ lệ số lần tỷ giá thật rơi vào dải trong kiểm định ngược"><Tag>Độ phủ dải 80%: {H.cov80 == null ? '–' : fmt(H.cov80, 0) + '%'}</Tag></Tooltip>
                  <Tag>Độ phủ dải 95%: {H.cov95 == null ? '–' : fmt(H.cov95, 0) + '%'}</Tag>
                </Flex>
                <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 10, marginBottom: 0 }}>
                  Kiểm định ngược {H.n} thời điểm, mỗi tháng một điểm, chỉ dùng dữ liệu có đến lúc đó. {H.h >= 252 ? 'Kỳ 1 năm trở lên trộn cố định 60% PPP, 20% UIP, 20% Random Walk.' : 'Mô hình sai ít hơn được trọng số cao hơn (1/RMSE).'}
                </Typography.Paragraph>
                {ens && ens.mape > S.thr.mape && <Alert style={{ marginTop: 10 }} type="warning" showIcon title={`MAPE vượt ngưỡng ${S.thr.mape}%, nên dùng thận trọng.`} />}
              </>
            )}
          </Card>
        </Col>
      </Row>
      <Card title={`Từng mô hình · ${m.name} · kỳ ${H ? H.label : ''}`} style={{ marginTop: 16 }}>
        {H && <Table size="small" pagination={false} rowKey="k" scroll={{ x: 760 }}
          dataSource={[...MODELS.map(md => ({ ...md, v: H.models[md.k], st: H.stat[md.k], w: H.w[md.k] || 0 })), { k: 'ens', name: 'Ensemble', desc: 'Trung bình có trọng số của các mô hình trên.', v: H.ens, st: H.stat.ens, w: 1 }]}
          columns={[
            { title: 'Mô hình', dataIndex: 'name', render: (v, r) => <span><b style={{ color: mc[r.k] || c.buy }}>{v}</b>{r.k === best && <Tag color="success" style={{ marginLeft: 6 }}>MAPE thấp nhất</Tag>}</span> },
            { title: 'Cách nghĩ', dataIndex: 'desc', width: 320, render: v => <Typography.Text type="secondary" style={{ fontSize: 12 }}>{v}</Typography.Text> },
            { title: 'Dự báo', dataIndex: 'v', align: 'right', render: v => <span className="num">{n(v)}</span> },
            { title: 'So hôm nay', dataIndex: 'v', key: 'p', align: 'right', render: v => <span className="num">{pct((v / f.last - 1) * 100)}</span> },
            { title: 'MAPE', dataIndex: 'st', align: 'right', render: v => <span className="num">{v ? fmt(v.mape, 2) + '%' : '–'}</span> },
            { title: 'Theil U', dataIndex: 'st', key: 'u', align: 'right', render: v => (v ? <span className="num" style={{ color: v.theil < 0.995 ? '#0aac23' : v.theil > 1.005 ? '#eb6263' : undefined }}>{fmt(v.theil, 2)}</span> : '–') },
            { title: 'Trọng số', dataIndex: 'w', align: 'right', render: (v, r) => r.k === 'ens' ? '–' : <span className="num">{fmt(v * 100, 0)}%</span> },
          ]} />}
      </Card>
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} xl={15}>
          <Card title="Kiểm định ngược Ensemble, cả 9 thị trường (TN11)" extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>MAPE · Theil U</Typography.Text>}>
            <Table size="small" pagination={false} rowKey="id" scroll={{ x: 640 }} dataSource={M.map(x => ({ id: x.id, x, f: fc[x.id] }))}
              onRow={r => ({ onClick: () => setMid(r.id), style: { cursor: 'pointer' } })}
              columns={[
                { title: 'Thị trường', dataIndex: 'x', render: x => <b style={{ color: x.id === mid ? c.buy : undefined }}>{x.name}</b> },
                ...HORIZONS.map(z => ({ title: z.label, key: z.k, align: 'right', render: (_, r) => { const s = r.f && r.f.hz.find(q => q.k === z.k).stat.ens; return s ? <span className="num" style={{ color: s.mape > S.thr.mape ? '#d28e05' : undefined }}>{fmt(s.mape, 1)}% · {fmt(s.theil, 2)}</span> : '…'; } })),
              ]} />
            <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>Màu vàng là MAPE vượt ngưỡng {S.thr.mape}% đặt ở khu Quản trị. Bấm một dòng để xem thị trường đó.</Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title="Giả định đầu vào (mẫu)">
            <Table size="small" pagination={false} rowKey="id" dataSource={[...M.map(x => ({ id: x.id, n: x.name, i: x.i, pi: x.pi })), { id: 'us', n: 'Mỹ (USD)', i: US.i, pi: US.pi }]} columns={[
              { title: 'Nước', dataIndex: 'n' },
              { title: 'Lãi suất', dataIndex: 'i', align: 'right', render: v => <span className="num">{fmt(v * 100, 1)}%</span> },
              { title: 'Lạm phát', dataIndex: 'pi', align: 'right', render: v => <span className="num">{fmt(v * 100, 1)}%</span> },
            ]} />
            <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>PPP và UIP phụ thuộc các số này. Khi chạy thật, P.ĐTTC nhập và duyệt mỗi quý (IMF, FRED, ngân hàng trung ương).</Typography.Paragraph>
          </Card>
        </Col>
      </Row>
      <Card title="Lịch sử chạy dự báo" style={{ marginTop: 16 }}>
        <Table size="small" rowKey="k" pagination={false} dataSource={S.runs} columns={[
          { title: 'Thời điểm', dataIndex: 't' }, { title: 'Phạm vi', dataIndex: 'm' }, { title: 'Mô hình', dataIndex: 'mod' },
          { title: 'Kỳ', dataIndex: 'h' }, { title: 'Thời gian chạy', dataIndex: 'ms', align: 'right', render: v => (v == null ? '–' : fmt(v) + ' ms') }, { title: 'Người chạy', dataIndex: 'u' },
        ]} />
      </Card>
    </>
  );
}
