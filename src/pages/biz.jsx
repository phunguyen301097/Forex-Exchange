import React, { useMemo, useState } from 'react';
import { Card, Table, Statistic, Row, Col, Flex, Tag, Button, Select, Segmented, Checkbox, Modal, Form, InputNumber, Input, DatePicker, Timeline, Typography, Empty, Alert, Tooltip, App as AntApp, Result } from 'antd';
import { ExclamationCircleOutlined, WarningOutlined, CheckCircleOutlined, DownloadOutlined, EditOutlined, PlusOutlined, PlayCircleOutlined, ThunderboltOutlined, CloseCircleOutlined, MinusOutlined } from '@ant-design/icons';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip as RTooltip, Legend, CartesianGrid, BarChart, Bar, Cell, ComposedChart, Area, ReferenceLine } from 'recharts';
import dayjs from 'dayjs';
import { CFG, TODAY, Y, MO, dmy, dm, monthLabel, ymd, vnTime, parseYmd } from '../config.js';
import { M, MP, L, D, N, fmt, pct, dstr, buy, sell, planAt, srcAt, verAt, S, dayIdx, isWk, QT06, endOf, actualEnd, vtgPlanEnd, fvDefault, fvPlanEnd, AUTO_FROM_S, yearAgo } from '../data.js';
import { fcNow, useForecast } from '../fcStore.js';
import { useNews, newsItems } from '../newsLive.js';
import { newsRow } from './news.jsx';
import { PageHead, DevTag, FlagTag, useStore, useSer, EditBtn, canEdit, go, logExport, useAction, ItemList, chCol, signedPct } from '../ui.jsx';
import { post, get, ApiError } from '../api.js';
import { makeXlsx, download } from '../xlsx.js';

// danh sách tính khi vẽ (không tính lúc nạp tệp) để tệp trang được tải song song với dữ liệu
const mOpts = () => M.map(m => ({ value: m.id, label: `${m.name} (${m.cur})` }));
const shortD = t => String(t.getDate()).padStart(2, '0') + '/' + String(t.getMonth() + 1).padStart(2, '0') + '/' + String(t.getFullYear()).slice(2);
const tipFmt = dec => v => (Array.isArray(v) ? v.map(x => fmt(x, dec)).join(' – ') : fmt(v, dec));
const axisFmt = v => v.toLocaleString('vi-VN', { maximumFractionDigits: 3 });

function series(m, from, to, step = 1) {
  const out = [];
  const pt = i => ({ d: shortD(D[i]), i, buy: buy(m, i), sell: sell(m, i), mid: m.mid[i], fr: m.fr ? m.fr[i] : null, plan: planAt(m, i), ly: yearAgo(i) != null ? m.mid[yearAgo(i)] : null });
  for (let i = from; i <= to; i += step) out.push(pt(i));
  if (out.length && out[out.length - 1].i !== to) out.push(pt(to));
  return out;
}

function RateChart({ m, data, keys, height = 300 }) {
  const c = useSer();
  const names = { buy: 'Mua', sell: 'Bán', mid: 'Trung bình', fr: 'Tự do', plan: 'Kế hoạch', ly: 'Cùng kỳ năm trước' };
  const col = { buy: c.buy, sell: c.sell, mid: c.mid, fr: c.free, plan: c.plan, ly: c.axis };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="d" tick={{ fontSize: 11, fill: c.axis }} minTickGap={40} stroke={c.grid} />
        <YAxis tick={{ fontSize: 11, fill: c.axis }} domain={['auto', 'auto']} tickFormatter={axisFmt} width={70} stroke={c.grid} />
        <RTooltip formatter={tipFmt(m.dec)} />
        {keys.length > 1 && <Legend />}
        {keys.map(k => <Line key={k} type="monotone" dataKey={k} name={names[k]} stroke={col[k]} strokeWidth={2} dot={false} strokeDasharray={k === 'plan' ? '6 4' : k === 'ly' ? '2 3' : undefined} isAnimationActive={false} connectNulls />)}
      </LineChart>
    </ResponsiveContainer>
  );
}

/* ---------------- Tổng quan ---------------- */
// Theo đề xuất P.ĐTTC: 4 ô số (đã có số hôm nay, tăng mạnh nhất, lệch kế hoạch lớn nhất, tin tức trong ngày),
// bảng biến động thực tế, bảng dự báo tóm tắt (chi tiết ở trang Dự báo), biểu đồ biến động và tin tức.
const CHG = [{ value: 'd', label: 'Hôm trước' }, { value: 'mo', label: 'Đầu tháng' }, { value: 'y', label: 'Đầu năm' }];
const chgRow = m => {
  const mid = m.mid[L], prevI = (() => { let i = L - 1; while (i > 0 && isWk(i)) i--; return i; })();
  const mo0 = dayIdx(Y, MO, 1) - 1, y0 = dayIdx(Y, 0, 1) - 1; // chốt cuối tháng trước, cuối năm trước
  return { d: (mid / m.mid[prevI] - 1) * 100, mo: (mid / m.mid[mo0] - 1) * 100, y: (mid / m.mid[y0] - 1) * 100 };
};
const firstKind = (hz, k) => hz.find(z => z.kinds.includes(k));
export function Overview() {
  const c = useSer();
  const ns = useNews();
  const newsLive = newsItems(ns);
  const news24 = newsLive.filter(n => n.at && Date.now() - new Date(n.at) < 864e5).length;
  const [up, setUp] = useState('d');
  const [cm, setCm] = useState('vn');
  const { fc } = useForecast();
  const rows = M.map(m => { const pl = vtgPlanEnd(m, MO), a = actualEnd(m, MO); return { key: m.id, m, mid: m.mid[L], ...chgRow(m), pl, dev: pl && a ? (a / pl - 1) * 100 : null, flag: m.flag[L], f: fc[m.id] }; });
  const got = rows.filter(r => r.flag === 'Tự động' || r.flag === 'Thủ công').length;
  const fin = v => v != null && Number.isFinite(v);
  const top = rows.filter(r => fin(r[up])).reduce((a, r) => (!a || r[up] > a[up] ? r : a), null);
  const maxDev = rows.filter(r => fin(r.dev)).reduce((a, r) => (!a || Math.abs(r.dev) > Math.abs(a.dev) ? r : a), null);
  const openA = S.alerts.filter(a => a.open);
  const hz0 = rows[0].f ? rows[0].f.hz : [];
  const hM = firstKind(hz0, 'month'), hQ = firstKind(hz0, 'quarter'), hY = firstKind(hz0, 'year');
  const same = hM && hQ && hY && hM.k === hQ.k && hQ.k === hY.k;
  const fcCol = (h, title) => ({ title: <Tooltip title={h ? h.label : ''}>{title}</Tooltip>, key: title, align: 'right', render: (_, r) => { const z = r.f && h && r.f.hz.find(q => q.k === h.k); return z ? <span className="num" style={{ color: chCol((z.ens / r.f.last - 1) * 100) }}>{signedPct((z.ens / r.f.last - 1) * 100)}</span> : '…'; } });
  const cr = chgRow(MP[cm]);
  const chartData = CHG.map(o => ({ n: 'So ' + o.label.toLowerCase(), v: +cr[o.value].toFixed(2) }));
  const pc = v => <span className="num" style={{ color: chCol(v) }}>{signedPct(v)}</span>;
  return (
    <>
      <PageHead title="Tổng quan" tn="TN07 · TN09" desc={`Tóm tắt tỷ giá USD ngày ${dstr(D[L])} của ${M.length} thị trường. Bấm vào một mục để mở trang chi tiết.`}
        extra={[<Button key="b" type="primary" onClick={() => go('bang-dien')}>Mở bảng điện</Button>]} />
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card hoverable onClick={() => go('bang-dien')} style={{ height: '100%' }}><Statistic title="Thị trường đã có số hôm nay" value={got} suffix={'/ ' + M.length} /></Card></Col>
        <Col xs={12} lg={6}><Card style={{ height: '100%' }}>
          <Statistic title={<Tooltip title="Giả định D6: chỉ tính chiều tăng của giá niêm yết trung bình, chờ P.ĐTTC xác nhận">Tăng mạnh nhất{top ? ' · ' + top.m.name : ''}</Tooltip>} value={top ? signedPct(top[up]) : '–'} styles={{ content: { color: top ? chCol(top[up]) : undefined } }} />
          <Segmented size="small" style={{ marginTop: 8 }} value={up} onChange={setUp} options={CHG} />
        </Card></Col>
        <Col xs={12} lg={6}><Card hoverable onClick={() => go('so-sanh')} style={{ height: '100%' }}><Statistic title={<Tooltip title={`Tỷ giá trung bình mới nhất so với tỷ giá kế hoạch VTG cuối ${monthLabel(MO).toLowerCase()}`}>Lệch kế hoạch lớn nhất{maxDev ? ' · ' + maxDev.m.name : ''}</Tooltip>} value={maxDev ? signedPct(maxDev.dev) : 'Chưa có kế hoạch'} />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>So kế hoạch cuối {monthLabel(MO).toLowerCase()}</Typography.Text></Card></Col>
        <Col xs={12} lg={6}><Card hoverable onClick={() => go('tin-tuc')} style={{ height: '100%' }}><Statistic title="Tin tức 24 giờ qua" value={news24} suffix="tin" />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{M.length} thị trường</Typography.Text></Card></Col>
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <Card title="Biến động thực tế" extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>Giá niêm yết trung bình · bấm một dòng để mở biểu đồ</Typography.Text>}>
            <Table size="small" pagination={false} scroll={{ x: 620 }} dataSource={rows} rowClassName={() => 'clickable-row'} onRow={r => ({ onClick: () => go('bieu-do/' + r.m.id) })} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => <div><b>{m.name}</b><div style={{ fontSize: 12, opacity: .65 }}>USD/{m.cur}</div></div> },
              { title: 'Trung bình ' + dstr(D[L]).slice(0, 5), dataIndex: 'mid', align: 'right', render: (v, r) => <b className="num">{fmt(v, r.m.dec)}</b> },
              { title: 'So hôm trước', dataIndex: 'd', align: 'right', render: pc, sorter: (a, b) => a.d - b.d },
              { title: 'So đầu tháng', dataIndex: 'mo', align: 'right', render: pc, sorter: (a, b) => a.mo - b.mo },
              { title: 'So đầu năm', dataIndex: 'y', align: 'right', render: pc, sorter: (a, b) => a.y - b.y },
              { title: 'Trạng thái', dataIndex: 'flag', render: f => <FlagTag f={f} /> },
            ]} />
            <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>Đầu tháng, đầu năm là tỷ giá chốt ngày cuối tháng, cuối năm trước. Bảng biến động giá tự do chờ P.ĐTTC xác nhận (D7).</Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title="Biểu đồ biến động" extra={<Select size="small" value={cm} onChange={setCm} options={mOpts()} style={{ width: 170 }} aria-label="Thị trường biểu đồ biến động" />}>
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={chartData} margin={{ top: 16, right: 12, left: 0 }}>
                <CartesianGrid stroke={c.grid} vertical={false} />
                <XAxis dataKey="n" tick={{ fontSize: 12, fill: c.axis }} stroke={c.grid} />
                <YAxis tick={{ fontSize: 11, fill: c.axis }} stroke={c.grid} width={48} tickFormatter={v => v + '%'} />
                <RTooltip formatter={v => signedPct(v)} />
                <ReferenceLine y={0} stroke={c.axis} />
                <Bar dataKey="v" name="Biến động" radius={4} isAnimationActive={false} label={{ position: 'top', fontSize: 12, fill: c.axis, formatter: v => signedPct(v) }}>
                  {chartData.map((d, k) => <Cell key={k} fill={chCol(d.v)} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>Đỏ: tỷ giá tăng, nội tệ yếu đi. Xanh: tỷ giá giảm. <a onClick={() => go('bieu-do/' + cm)}>Mở biểu đồ {MP[cm].name}</a></Typography.Text>
          </Card>
        </Col>
        <Col xs={24} xl={15}>
          <Card title="Dự báo" extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>% so với hôm nay · bấm một dòng để mở trang Dự báo</Typography.Text>}>
            <Table size="small" pagination={false} scroll={{ x: 560 }} dataSource={rows} rowClassName={() => 'clickable-row'} onRow={r => ({ onClick: () => go('du-bao/' + r.m.id) })} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => <b>{m.name}</b> },
              { title: 'Hôm nay', dataIndex: 'mid', align: 'right', render: (v, r) => <span className="num">{fmt(v, r.m.dec)}</span> },
              ...[[hM, 'tháng'], [hQ, 'quý'], [hY, 'năm']].filter(([h]) => h).reduce((a, [h, w]) => { const o = a.find(x => x.h.k === h.k); if (o) o.w.push(w); else a.push({ h, w: [w] }); return a; }, [])
                .map(({ h, w }) => fcCol(h, 'Đến cuối ' + w.join(', ') + (w.includes('năm') ? ' nay' : ' này'))),
            ]} />
            <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>
              {same ? `Cuối tháng, cuối quý và cuối năm nay cùng là ${hM.date} nên gộp một cột. ` : ''}Số theo mô hình Ensemble; dải tin cậy, các mốc xa hơn và file Excel ở trang Dự báo.
            </Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title="Tin tức tác động tỷ giá" extra={<a onClick={() => go('tin-tuc')}>Xem tất cả ›</a>} style={{ marginBottom: 16 }}>
            <ItemList empty="Chưa có tin" items={newsLive.slice(0, CFG.news.overviewItems).map(newsRow)} />
          </Card>
          <Card title="Việc cần xử lý hôm nay">
            <ItemList empty="Không còn việc nào" items={openA.map(a => ({ key: a.id,
              icon: a.lvl === 'error' ? <CloseCircleOutlined style={{ color: '#cf1322', fontSize: 18 }} /> : <WarningOutlined style={{ color: '#d48806', fontSize: 18 }} />,
              title: MP[a.m].name, desc: a.ti, actions: [<Button key="x" size="small" onClick={() => go('canh-bao')}>{a.act || 'Xem'}</Button>] }))} />
          </Card>
        </Col>
      </Row>
    </>
  );
}

/* ---------------- Báo cáo (TN07–09, ĐX4) ---------------- */
const RANGES = () => ({ '1T': 30, '3T': 91, '1N': 365, '5N': 1826, ['Từ ' + D[0].getFullYear()]: N });
// Nội dung trang Báo cáo (#bao-cao/<mã>): thực tế so kế hoạch và cùng kỳ năm trước, bảng số liệu, xuất file.
export function ReportTab({ m }) {
  const mid = m.id;
  const RG = RANGES();
  const [rg, setRg] = useState('3T');
  const [keys, setKeys] = useState(['mid', 'plan', 'ly']);
  const from = Math.max(0, L - RG[rg] + 1);
  const span = L - from + 1, step = span > 1900 ? 21 : span > 400 ? 5 : 1;
  const data = useMemo(() => series(m, from, L, step), [mid, rg, m.mid]);
  const vals = []; for (let i = from; i <= L; i++) if (!isWk(i) && m.mid[i] != null) vals.push(m.mid[i]);
  const first = vals.length ? m.mid.slice(from).find(v => v != null) : null;
  const hi = vals.length ? Math.max(...vals) : null, lo = vals.length ? Math.min(...vals) : null, avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, chg = first ? (m.mid[L] / first - 1) * 100 : null;
  const pl = planAt(m, L), ya = yearAgo(L), lyV = ya != null ? m.mid[ya] : null;
  const planDev = pl ? (m.mid[L] / pl - 1) * 100 : null, yoy = lyV ? (m.mid[L] / lyV - 1) * 100 : null;
  const rows = []; for (let i = L; i >= from && rows.length < 400; i--) rows.push({ key: i, i, d: dstr(D[i]), b: buy(m, i), s: sell(m, i), mid: m.mid[i], fr: m.fr ? m.fr[i] : null, pl: planAt(m, i), ly: yearAgo(i) != null ? m.mid[yearAgo(i)] : null, flag: m.flag[i], src: srcAt(m, i) });
  // Xuất Excel đúng khoảng đang chọn; PDF dùng chức năng in của trình duyệt (chọn "Lưu thành PDF")
  const exp = k => {
    if (k === 'PDF') { logExport(`Xuất PDF báo cáo USD/${m.cur} (${rg})`); window.print(); return; }
    const all = []; for (let i = L; i >= from; i--) if (!isWk(i)) all.push(i);
    const n = 'n' + Math.min(4, m.dec);
    const sheet = { name: 'USD-' + m.cur, widths: [12, 12, 12, 12, ...(m.fr ? [12] : []), 12, 14, 16, 22, 14],
      rows: [[{ v: 'Ngày', s: 'b' }, { v: 'Mua', s: 'b' }, { v: 'Bán', s: 'b' }, { v: 'Trung bình', s: 'b' }, ...(m.fr ? [{ v: 'Tự do', s: 'b' }] : []), { v: 'Kế hoạch', s: 'b' }, { v: 'Lệch KH (%)', s: 'b' }, { v: 'Cùng kỳ năm trước', s: 'b' }, { v: 'Nguồn', s: 'b' }, { v: 'Trạng thái', s: 'b' }],
        ...all.map(i => { const p2 = planAt(m, i), y = yearAgo(i); return [dstr(D[i]), { v: buy(m, i), s: n }, { v: sell(m, i), s: n }, { v: m.mid[i], s: n }, ...(m.fr ? [{ v: m.fr[i], s: n }] : []), { v: p2, s: n }, { v: p2 && m.mid[i] ? (m.mid[i] / p2 - 1) * 100 : null, s: 'n2' }, { v: y != null ? m.mid[y] : null, s: n }, srcAt(m, i), m.flag[i] === 'Lỗi nguồn' ? 'Chưa có số' : m.flag[i]]; })] };
    download(makeXlsx([sheet]), `bao-cao-ty-gia-${m.id}-${ymd(D[L])}.xlsx`);
    logExport(`Xuất Excel báo cáo USD/${m.cur} (${rg}, ${all.length} ngày)`);
  };
  const opts = [{ label: 'Mua', value: 'buy' }, { label: 'Bán', value: 'sell' }, { label: 'Trung bình', value: 'mid' }, { label: 'Kế hoạch', value: 'plan' }, { label: 'Cùng kỳ năm trước', value: 'ly' }, ...(m.fr ? [{ label: 'Tự do', value: 'fr' }] : [])];
  const shown = keys.filter(k => k !== 'fr' || m.fr);
  return (
    <>
      <Card style={{ marginBottom: 16 }}>
        <Flex gap={12} wrap align="center">
          <Segmented value={rg} onChange={setRg} options={Object.keys(RG)} />
          <Checkbox.Group value={shown} onChange={setKeys} options={opts} />
          <Flex gap={8} style={{ marginLeft: "auto" }}><Button icon={<DownloadOutlined />} onClick={() => exp('Excel')}>Xuất Excel</Button>
          <Button icon={<DownloadOutlined />} onClick={() => exp('PDF')}>Xuất PDF</Button></Flex>
        </Flex>
      </Card>
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Cao nhất kỳ" value={fmt(hi, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Thấp nhất kỳ" value={fmt(lo, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Trung bình kỳ" value={fmt(avg, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Thay đổi trong kỳ" value={pct(chg)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Hôm nay so kế hoạch tháng" value={pct(planDev)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="So cùng kỳ năm trước" value={pct(yoy)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Cùng kỳ năm trước" value={fmt(lyV, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title={`Kế hoạch ${monthLabel(MO).toLowerCase()}`} value={pl ? fmt(pl, m.dec) : 'Chưa có'} /></Card></Col>
      </Row>
      <Card title="Thực tế, kế hoạch và cùng kỳ năm trước" extra={step > 1 && <Typography.Text type="secondary">Hiển thị mỗi {step} ngày một điểm</Typography.Text>} style={{ marginBottom: 16 }}>
        {shown.length ? <RateChart m={m} data={data} keys={shown} height={340} /> : <Empty description="Chọn ít nhất một chuỗi" />}
      </Card>
      <Card title="Bảng số liệu theo ngày" extra={<Typography.Text type="secondary">Cuối tuần, ngày lễ lấy tỷ giá ngày công bố gần nhất trước đó (QT06)</Typography.Text>}>
        <Table size="small" dataSource={rows} pagination={{ pageSize: 10, showSizeChanger: false }} scroll={{ x: 1100 }} columns={[
          { title: 'Ngày', dataIndex: 'd' },
          { title: 'Mua', dataIndex: 'b', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Bán', dataIndex: 's', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Trung bình', dataIndex: 'mid', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          ...(m.fr ? [{ title: 'Tự do', dataIndex: 'fr', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> }] : []),
          { title: 'Kế hoạch', dataIndex: 'pl', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Lệch kế hoạch', key: 'pd', align: 'right', render: (_, r) => <DevTag v={r.pl && r.mid ? (r.mid / r.pl - 1) * 100 : null} /> },
          { title: 'Cùng kỳ năm trước', dataIndex: 'ly', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Nguồn', dataIndex: 'src' },
          { title: 'Trạng thái', dataIndex: 'flag', render: f => <FlagTag f={f} /> },
        ]} />
      </Card>
    </>
  );
}

/* ---------------- So sánh kế hoạch ---------------- */
// Theo đề xuất P.ĐTTC: so tỷ giá trung bình thực tế cuối tháng (tháng đang chạy lấy số mới nhất) với tỷ giá kế hoạch cuối tháng,
// cho cả kế hoạch VTG và kế hoạch phần mềm dự báo (số dự báo đã chốt thành phiên bản).
// các tháng từ đầu năm đến tháng hiện tại; tháng đang chạy ghi đến ngày có số cuối
const months = () => [...Array(MO + 1)].map((_, i) => ({ value: i, label: monthLabel(i) + (i === MO ? ` (đến ${dm(TODAY)})` : '') }));
const devOf = (a, p) => (p && a ? (a / p - 1) * 100 : null);
export function Compare() {
  const c = useSer();
  const { role } = useStore();
  const { modal } = AntApp.useApp();
  const act = useAction();
  const [mo, setMo] = useState(MO);
  const [vno, setVno] = useState(null);
  const [heatBy, setHeatBy] = useState('vtg');
  const M0 = M[0];
  const vers = M0.fv.filter(v => M.some(m => m.fv.find(x => x.v === v.v)?.vals[mo] != null) && v.at <= D[Math.max(0, Math.min(L, endOf(mo)))]);
  const defV = M.map(m => fvDefault(m, mo)).find(Boolean) || null;
  const vSel = vno && vers.some(v => v.v === vno) ? vno : defV && defV.v;
  const rows = M.map(m => {
    const pl = vtgPlanEnd(m, mo), fp = fvPlanEnd(m, mo, vSel), act = actualEnd(m, mo);
    return { key: m.id, m, pl, v: verAt(m, new Date(Y, mo, 1))?.v, fp: fp && fp.val, act, dev: devOf(act, pl), devF: fp ? devOf(act, fp.val) : null };
  });
  const heat = M.map(m => ({ key: m.id, m, ...Object.fromEntries([...Array(12)].map((_, k) => { const p = heatBy === 'vtg' ? vtgPlanEnd(m, k) : fvPlanEnd(m, k)?.val; return [k, devOf(actualEnd(m, k), p)]; })) }));
  const hc = v => { if (v == null) return undefined; const a = Math.abs(v); return a >= S.thr.planBad ? 'rgba(236,70,71,.28)' : a >= S.thr.planWarn ? 'rgba(242,166,0,.28)' : 'rgba(0,138,23,.14)'; };
  const barC = v => (v == null ? c.axis : Math.abs(v) >= S.thr.planBad ? '#ec4647' : Math.abs(v) >= S.thr.planWarn ? '#f2a600' : '#008a17');
  const lock = () => modal.confirm({
    title: 'Chốt kế hoạch phần mềm dự báo?',
    content: 'Hệ thống lưu số dự báo hiện tại của các thị trường thành một phiên bản mới. Phiên bản này không đổi khi chạy lại dự báo.',
    okText: 'Chốt phiên bản', cancelText: 'Để sau',
    onOk: async () => {
      const vals = {};
      M.forEach(m => {
        const f = fcNow(m.id); if (!f) return;
        vals[m.id] = {}; f.hz.filter(z => z.kinds.includes('month')).forEach(z => { const d = new Date(z.t); vals[m.id][d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')] = z.ens; });
      });
      const r = await act(() => post('forecast/lock', { vals }), r => `Đã chốt phiên bản v${r.v}`);
      setVno(r.v);
    },
  });
  const vLabel = v => `v${v.v} · ${v.how === 'Chốt tay' ? 'chốt tay ' + dstr(v.at) : 'chốt ' + dstr(v.at)}`;
  return (
    <>
      <PageHead title="So sánh thực tế với kế hoạch" tn="TN09" desc={`Lệch dưới ${S.thr.planWarn}% là đạt, ${S.thr.planWarn}–${S.thr.planBad}% cần theo dõi, từ ${S.thr.planBad}% cần giải trình (ngưỡng giả định).`}
        extra={[<Select key="m" value={mo} onChange={v => { setMo(v); setVno(null); }} options={months()} style={{ width: 210 }} />,
          <EditBtn key="l" role={role} icon={<CheckCircleOutlined />} onClick={lock}>Chốt kế hoạch dự báo</EditBtn>]} />
      <Alert type="info" showIcon style={{ marginBottom: 16 }} title="Lệch kế hoạch = tỷ giá trung bình thực tế cuối tháng so với tỷ giá kế hoạch cuối tháng"
        description={`Tháng đang chạy lấy số mới nhất (${dstr(D[L])}). Kế hoạch phần mềm dự báo là số dự báo đã chốt thành phiên bản: hệ thống tự chốt mỗi đầu tháng, P.ĐTTC có thể bấm chốt thêm. Chạy lại dự báo không làm đổi phiên bản đã chốt.`} />
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <Card title={'Thực tế cuối tháng so với kế hoạch · ' + months()[mo].label}
            extra={<Flex align="center" gap={6}><Typography.Text type="secondary">Kế hoạch dự báo</Typography.Text>
              <Select size="small" value={vSel} onChange={setVno} style={{ width: 200 }} aria-label="Phiên bản kế hoạch dự báo" options={vers.map(v => ({ value: v.v, label: vLabel(v) + (defV && v.v === defV.v ? ' (mặc định)' : '') }))} /></Flex>}>
            <Table size="middle" pagination={false} dataSource={rows} scroll={{ x: 760 }} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => <b>{m.name}</b> },
              { title: 'KH VTG cuối tháng', dataIndex: 'pl', align: 'right', render: (v, r) => (v == null ? <Typography.Text type="secondary">Chưa có</Typography.Text> : <span className="num">{fmt(v, r.m.dec)} <Tag style={{ marginInlineEnd: 0 }}>v{r.v}</Tag></span>) },
              { title: 'KH dự báo cuối tháng', dataIndex: 'fp', align: 'right', render: (v, r) => <span className="num">{v == null ? '–' : fmt(v, r.m.dec)}</span> },
              { title: mo === 11 ? 'Thực tế mới nhất' : 'Thực tế cuối tháng', dataIndex: 'act', align: 'right', render: (v, r) => <b className="num">{fmt(v, r.m.dec)}</b> },
              { title: 'Lệch KH VTG', dataIndex: 'dev', align: 'right', render: v => <DevTag v={v} />, sorter: (a, b) => a.dev - b.dev },
              { title: 'Lệch KH dự báo', dataIndex: 'devF', align: 'right', render: v => <DevTag v={v} />, sorter: (a, b) => a.devF - b.devF },
            ]} />
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title="Mức lệch theo thị trường (%)">
            <ResponsiveContainer width="100%" height={420}>
              <BarChart data={rows.map(r => ({ n: r.m.name, dev: r.dev == null ? null : +r.dev.toFixed(2), devF: r.devF == null ? null : +r.devF.toFixed(2) }))} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid stroke={c.grid} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: c.axis }} stroke={c.grid} />
                <YAxis type="category" dataKey="n" tick={{ fontSize: 12, fill: c.axis }} width={90} stroke={c.grid} />
                <RTooltip formatter={v => pct(v)} />
                <Legend />
                <ReferenceLine x={0} stroke={c.axis} />
                <Bar dataKey="dev" name="So KH VTG" fill={c.mid} radius={3} isAnimationActive={false}>{rows.map(r => <Cell key={r.key} fill={barC(r.dev)} />)}</Bar>
                <Bar dataKey="devF" name="So KH dự báo" fill={c.buy} radius={3} isAnimationActive={false} fillOpacity={0.75} />
              </BarChart>
            </ResponsiveContainer>
          </Card>
        </Col>
      </Row>
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} xl={16}>
          <Card title={`Bảng lệch theo tháng năm ${Y} (%)`} extra={<Segmented size="small" value={heatBy} onChange={setHeatBy} options={[{ value: 'vtg', label: 'So KH VTG' }, { value: 'fc', label: 'So KH dự báo' }]} />}>
            <Table className="heat" size="small" pagination={false} dataSource={heat} scroll={{ x: 900 }} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => m.name, fixed: 'left', width: 120 },
              ...[...Array(12)].map((_, k) => ({ title: 'T' + (k + 1), dataIndex: k, align: 'center', onCell: r => ({ style: { background: hc(r[k]) } }), render: v => <span className="num">{v == null ? '–' : fmt(v, 1)}</span> })),
            ]} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{heatBy === 'fc' ? 'Mỗi tháng so với phiên bản kế hoạch dự báo chốt đầu tháng đó.' : 'Mỗi tháng so với phiên bản kế hoạch VTG có hiệu lực của tháng đó.'}</Typography.Text>
          </Card>
        </Col>
        <Col xs={24} xl={8}>
          <Card title="Phiên bản kế hoạch dự báo">
            <Table size="small" rowKey="v" pagination={{ pageSize: 6, showSizeChanger: false }} dataSource={[...M0.fv].reverse()} columns={[
              { title: 'Bản', dataIndex: 'v', render: v => <b>v{v}</b> },
              { title: 'Chốt ngày', dataIndex: 'at', render: v => dstr(v) },
              { title: 'Cách chốt', dataIndex: 'how', render: v => <Tag color={v === 'Chốt tay' ? 'blue' : 'default'}>{v}</Tag> },
              { title: 'Người', dataIndex: 'by' },
            ]} />
          </Card>
        </Col>
      </Row>
    </>
  );
}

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
  const lastOf = list => [...list].reverse().find(v => !v.draft) || null;
  const cur = year === Y ? verAt(m, D[L]) : lastOf(vers);
  const data = [...Array(12)].map((_, mo) => ({ key: mo, mo, ...Object.fromEntries(vers.map(v => ['v' + v.v, v.vals[mo]])), eff: (year === Y ? verAt(m, new Date(Y, mo, 1)) : (() => { let r = null; for (const v of vers) if (!v.draft && v.eff <= new Date(year, mo, 1)) r = v; return r || lastOf(vers); })())?.v }));
  const f = fcNow(mid), fz = f ? f.hz : [], sug1 = fz[0], sugY = fz.filter(q => q.kinds.includes('year'))[1] || fz[fz.length - 1];
  const save = draft => form.validateFields().then(async v => {
    const eff = v.eff.toDate(), y = eff.getFullYear(), fromMo = eff.getMonth();
    // năm đã có kế hoạch: điều chỉnh từ tháng hiệu lực; năm chưa có: lập từ bản đang áp dụng của năm nay, hoặc từ số nhập
    const baseVer = lastOf(m.verAll.filter(x => x.year === y)) || (y > Y ? verAt(m, D[L]) : null);
    const base = baseVer ? baseVer.vals : Array(12).fill(v.base);
    const same = baseVer && baseVer.year === y;
    const vals = base.map((x, mo) => (!same || mo >= fromMo ? x * (1 + (v.adj || 0) / 100) : x));
    await act(() => post('plans', { market: mid, year: y, eff: ymd(eff), vals, note: v.note, draft }), draft ? 'Đã lưu nháp' : `Đã ban hành, áp dụng từ ${dstr(eff)}`);
    setOpen(false); form.resetFields(); setYear(y);
  });
  const commit = v => act(() => post(`plans/${v.id}/publish`), 'Đã ban hành v' + v.v);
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
            <Table size="small" pagination={false} dataSource={data} scroll={{ x: 500 }} columns={[
              { title: 'Tháng', dataIndex: 'mo', render: v => 'Tháng ' + (v + 1) },
              ...vers.map(v => ({ title: <span>v{v.v}{v.draft ? ' (nháp)' : ''}</span>, dataIndex: 'v' + v.v, align: 'right', render: (x, r) => <span className="num" style={{ fontWeight: r.eff === v.v ? 700 : 400, opacity: r.eff === v.v || v.draft ? 1 : .55 }}>{fmt(x, m.dec)}</span> })),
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

/* ---------------- Cảnh báo và nhập tay (TN13, ĐX1) ---------------- */
const KIND_LBL = { listed: 'niêm yết', free: 'tự do' };
export function Alerts() {
  const { role } = useStore();
  const { modal } = AntApp.useApp();
  const act = useAction();
  const [flt, setFlt] = useState('open');
  const [entry, setEntry] = useState(null); // {m, free}
  const [form] = Form.useForm();
  const list = S.alerts.filter(a => (flt === 'open' ? a.open : flt === 'closed' ? !a.open : true));
  const prevI = i => { let k = i - 1; while (k > 0 && isWk(k)) k--; return Math.max(0, k); };
  const openEntry = (m, free) => {
    setEntry({ m, free });
    const i = m.has[L] ? L : prevI(L), dec = m.dec;
    form.setFieldsValue(free ? { v: m.fr[i] != null ? +m.fr[i].toFixed(dec) : null, why: '' } : { b: buy(m, i) != null ? +buy(m, i).toFixed(dec) : null, s: sell(m, i) != null ? +sell(m, i).toFixed(dec) : null, why: '' });
  };
  const send = (body, confirm) => post('rates/manual', { ...body, confirm });
  const save = () => form.validateFields().then(async v => {
    const { m, free } = entry;
    const body = free ? { market: m.id, kind: 'free', value: v.v, reason: v.why } : { market: m.id, kind: 'listed', buy: v.b, sell: v.s, reason: v.why };
    try { await act(() => send(body, false), 'Đã lưu và đóng cảnh báo liên quan'); setEntry(null); }
    catch (e) {
      if (e instanceof ApiError && e.body?.confirm) modal.confirm({ title: 'Xác nhận số lệch lớn', content: e.message, okText: 'Đúng, lưu số này', cancelText: 'Xem lại',
        onOk: async () => { await act(() => send(body, true), 'Đã lưu và đóng cảnh báo liên quan'); setEntry(null); } });
    }
  });
  const onAct = a => (a.act === 'Nhập bù' ? openEntry(MP[a.m], false) : a.act === 'Nhập tay' ? openEntry(MP[a.m], true) : go('bieu-do/' + a.m));
  const close = a => act(() => post(`alerts/${a.id}/close`, { note: 'Đóng tay' }), 'Đã đóng cảnh báo');
  const daily = [
    ...M.map(m => ({ key: m.id, m, free: false, ok: m.has[L], st: m.flag[L] })),
    ...M.filter(m => m.fr).map(m => ({ key: m.id + 'f', m, free: true, ok: !m.frMissing, st: m.frMissing ? 'Chờ nhập tay' : m.frFlag[L] })),
  ];
  const kv = (b, s, mm) => (b == null && mm == null ? '–' : b === s || s == null ? fmt(mm ?? b, 2) : `${fmt(b, 2)} / ${fmt(s, 2)}`);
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
              desc: <span>{a.t} · ngày số liệu {a.d.split('-').reverse().join('/')}{a.de ? ' · ' + a.de : ''}</span> }))} />
          </Card>
        </Col>
        <Col xs={24} xl={11}>
          <Card title="Bảng nhập tay hằng ngày (ĐX1)" extra={<Typography.Text type="secondary">Ngày {dmy(TODAY)}</Typography.Text>}>
            <Table size="small" pagination={false} dataSource={daily} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: (m, r) => <span>{m.name}<span style={{ opacity: .6 }}>{r.free ? ' · tự do' : ' · niêm yết'}</span></span> },
              { title: 'Hôm nay', dataIndex: 'st', render: f => <FlagTag f={f} /> },
              { title: '', key: 'a', align: 'right', render: (_, r) => <EditBtn role={role} size="small" icon={<EditOutlined />} type={r.ok ? 'default' : 'primary'} onClick={() => openEntry(r.m, r.free)}>{r.ok ? 'Sửa' : 'Nhập'}</EditBtn> },
            ]} />
          </Card>
        </Col>
      </Row>
      <Card title="Lịch sử sửa số liệu" style={{ marginTop: 16 }}>
        <Table size="small" rowKey="id" pagination={{ pageSize: 10, showSizeChanger: false }} dataSource={S.log} scroll={{ x: 800 }} columns={[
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

/* ---------------- Đối chiếu chạy song song (ĐX2) ---------------- */
export function Recon() {
  const { role } = useStore();
  const act = useAction();
  const [data, setData] = useState(null), [err, setErr] = useState(null);
  const [entry, setEntry] = useState(false);
  const [form] = Form.useForm();
  const load = () => get('parallel').then(setData, e => setErr(e.message));
  React.useEffect(() => { load(); }, []);
  const save = () => form.validateFields().then(async v => {
    await act(() => post('parallel', { market: v.m, d: v.d.format('YYYY-MM-DD'), buy: v.b, sell: v.s }), 'Đã lưu số đối chiếu', { refresh: false });
    setEntry(false); form.resetFields(); load();
  });
  const ic = s => (s === 'k' ? <CheckCircleOutlined style={{ color: '#389e0d' }} /> : s === 'x' ? <CloseCircleOutlined style={{ color: '#cf1322' }} /> : s === 'off' ? <span style={{ opacity: .3 }}>·</span> : <MinusOutlined style={{ opacity: .45 }} />);
  const head = <PageHead title="Đối chiếu chạy song song" tn="ĐX2" desc={data?.from ? `So số bot lấy với số chuyên viên nhập tay song song từ ${parseYmd(data.from) ? dmy(parseYmd(data.from)) : ''} đến ${dmy(TODAY)}. Khớp khi lệch không quá ${fmt(data.match, 2)}%.` : 'So số bot lấy với số chuyên viên nhập tay trong giai đoạn chạy song song.'}
    extra={data?.from ? [<EditBtn key="n" role={role} type="primary" icon={<PlusOutlined />} onClick={() => setEntry(true)}>Nhập số đối chiếu</EditBtn>] : []} />;
  if (err) return <>{head}<Alert type="error" showIcon title={err} /></>;
  if (!data) return <>{head}<Card loading /></>;
  if (!data.from) return <>{head}<Card><Empty description="Chưa đặt ngày bắt đầu chạy song song. Quản trị đặt ở Tham số hệ thống." /></Card></>;
  let k = 0, x = 0, miss = 0; Object.values(data.cells).forEach(r => r.forEach(c => { if (c.s === 'k') k++; if (c.s === 'x') x++; if (c.s === 'm') miss++; }));
  const rate = k + x ? (k / (k + x)) * 100 : null;
  const rows = M.map(m => ({ key: m.id, m, ...Object.fromEntries(data.days.map((d, j) => ['d' + j, data.cells[m.id][j]])) }));
  const mism = []; M.forEach(m => data.cells[m.id].forEach((c, j) => { if (c.s === 'x') mism.push({ m, d: data.days[j], c }); }));
  return (
    <>
      {head}
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={8}><Card><Statistic title="Tỷ lệ khớp" value={rate == null ? '–' : rate} precision={1} suffix={rate == null ? '' : '%'} styles={{ content: { color: rate == null ? undefined : rate >= 95 ? '#389e0d' : '#cf1322' } }} /></Card></Col>
        <Col xs={8}><Card><Statistic title="Ô lệch" value={x} /></Card></Col>
        <Col xs={8}><Card><Statistic title="Ô thiếu số" value={miss} /></Card></Col>
      </Row>
      <Card title="Kết quả theo ngày" extra={<Flex gap={12}><span>{ic('k')} Khớp</span><span>{ic('x')} Lệch</span><span>{ic('m')} Thiếu</span></Flex>}>
        <Table className="recon" size="small" pagination={false} dataSource={rows} scroll={{ x: 700 }} columns={[
          { title: 'Thị trường', dataIndex: 'm', render: m => m.name, fixed: 'left', width: 120 },
          ...data.days.map((d, j) => ({ title: d.slice(8, 10) + '/' + d.slice(5, 7), dataIndex: 'd' + j, align: 'center', render: (c, r) => <Tooltip title={c.s === 'off' ? 'Ngày nghỉ' : `Bot: ${fmt(c.bot, r.m.dec)} · Nhập tay: ${fmt(c.man, r.m.dec)}`}>{ic(c.s)}</Tooltip> })),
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
