import React, { useState } from 'react';
import { Card, Statistic, Row, Col, Button, Select, Segmented, Typography, Tooltip } from 'antd';
import { WarningOutlined, CloseCircleOutlined } from '@ant-design/icons';
import { ResponsiveContainer, XAxis, YAxis, Tooltip as RTooltip, CartesianGrid, BarChart, Bar, Cell, ReferenceLine } from 'recharts';
import { CFG, Y, MO, monthLabel } from '../../core/config.ts';
import { M, MP, L, D, fmt, dstr, S, dayIdx, isWk, actualEnd, vtgPlanEnd } from '../../core/store/data.ts';
import { useForecast } from '../forecast/fc-store.ts';
import { useNews, newsItems } from '../news/news-live.ts';
import { newsRow } from '../news/NewsPage.tsx';
import { PageHead, FlagTag, useSer, go, ItemList, chCol, chStyle, signedPct, RTable, Chg as ChgN } from '../../core/ui/kit.tsx';

import { mOpts } from '../../core/ui/rate-chart.tsx';
import type { MarketView } from '../../core/store/data.ts';
import type { ForecastResult, Horizon } from '../../../shared/forecast/index.ts';
import type { HorizonKind } from '../../../shared/contracts/forecast.ts';

/* ---------------- Tổng quan ---------------- */
// Theo đề xuất P.ĐTTC: 4 ô số (đã có số hôm nay, tăng mạnh nhất, lệch kế hoạch lớn nhất, tin tức trong ngày),
// bảng biến động thực tế, bảng dự báo tóm tắt (chi tiết ở trang Dự báo), biểu đồ biến động và tin tức.
type Chg = 'd' | 'mo' | 'y';
const CHG: { value: Chg; label: string }[] = [{ value: 'd', label: 'Hôm trước' }, { value: 'mo', label: 'Đầu tháng' }, { value: 'y', label: 'Đầu năm' }];
const chgRow = (m: MarketView): Record<Chg, number> => {
  const mid = m.mid[L] as number, prevI = (() => { let i = L - 1; while (i > 0 && isWk(i)) i--; return i; })();
  const mo0 = dayIdx(Y, MO, 1) - 1, y0 = dayIdx(Y, 0, 1) - 1; // chốt cuối tháng trước, cuối năm trước
  return { d: (mid / (m.mid[prevI] as number) - 1) * 100, mo: (mid / (m.mid[mo0] as number) - 1) * 100, y: (mid / (m.mid[y0] as number) - 1) * 100 };
};
const firstKind = (hz: Horizon[], k: HorizonKind) => hz.find(z => z.kinds.includes(k));
export function Overview() {
  const c = useSer();
  const ns = useNews();
  const newsLive = newsItems(ns);
  const news24 = newsLive.filter(n => n.at && Date.now() - new Date(n.at).getTime() < 864e5).length;
  const [up, setUp] = useState<Chg>('d');
  const [cm, setCm] = useState<string>('vn');
  const { fc } = useForecast();
  const rows = M.map(m => { const pl = vtgPlanEnd(m, MO), a = actualEnd(m, MO); return { key: m.id, m, mid: m.mid[L], ...chgRow(m), pl, dev: pl && a ? (a / pl - 1) * 100 : null, flag: m.flag[L], f: fc[m.id] }; });
  const got = rows.filter(r => r.flag === 'Tự động' || r.flag === 'Thủ công').length;
  const fin = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
  type OvRow = (typeof rows)[number];
  const top = rows.filter(r => fin(r[up])).reduce<OvRow | null>((a, r) => (!a || r[up] > a[up] ? r : a), null);
  const maxDev = rows.filter(r => fin(r.dev)).reduce<OvRow | null>((a, r) => (!a || Math.abs(r.dev as number) > Math.abs(a.dev as number) ? r : a), null);
  const openA = S.alerts.filter(a => a.open);
  const hz0 = rows[0].f ? rows[0].f.hz : [];
  const hM = firstKind(hz0, 'month'), hQ = firstKind(hz0, 'quarter'), hY = firstKind(hz0, 'year');
  const same = hM && hQ && hY && hM.k === hQ.k && hQ.k === hY.k;
  const fcCol = (h: Horizon | undefined, title: string) => ({ title: <Tooltip title={h ? h.label : ''}>{title}</Tooltip>, key: title, align: 'right' as const, render: (_: unknown, r: { f?: ForecastResult }) => { const z = r.f && h && r.f.hz.find(q => q.k === h.k); return z ? <ChgN v={(z.ens / r.f!.last - 1) * 100} k="long" /> : '…'; } });
  const cr = chgRow(MP[cm]);
  const chartData = CHG.map(o => ({ n: 'So ' + o.label.toLowerCase(), v: +cr[o.value as Chg].toFixed(2) }));
  const pc = (k: 'day' | 'long') => (v: number | null) => <ChgN v={v} k={k} />;
  return (
    <>
      <PageHead title="Tổng quan" tn="TN07 · TN09" desc={`Tóm tắt tỷ giá USD ngày ${dstr(D[L])} của ${M.length} thị trường. Bấm vào một mục để mở trang chi tiết.`}
        extra={[<Button key="b" type="primary" onClick={() => go('bang-dien')}>Mở bảng điện</Button>]} />
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={12} lg={6}><Card hoverable onClick={() => go('bang-dien')} style={{ height: '100%' }}><Statistic title="Thị trường đã có số hôm nay" value={got} suffix={'/ ' + M.length} /></Card></Col>
        <Col xs={24} sm={12} lg={6}><Card style={{ height: '100%' }}>
          <Statistic title={<Tooltip title="Giả định D6: chỉ tính chiều tăng của giá niêm yết trung bình, chờ P.ĐTTC xác nhận">Tăng mạnh nhất{top ? ' · ' + top.m.name : ''}</Tooltip>} value={top ? signedPct(top[up]) : '–'} styles={{ content: top ? chStyle(top[up], up === 'd' ? 'day' : 'long') : undefined }} />
          <Segmented size="small" style={{ marginTop: 8 }} value={up} onChange={setUp} options={CHG} />
        </Card></Col>
        <Col xs={24} sm={12} lg={6}><Card hoverable onClick={() => go('so-sanh')} style={{ height: '100%' }}><Statistic title={<Tooltip title={`Tỷ giá trung bình mới nhất so với tỷ giá kế hoạch VTG cuối ${monthLabel(MO).toLowerCase()}`}>Lệch kế hoạch lớn nhất{maxDev ? ' · ' + maxDev.m.name : ''}</Tooltip>} value={maxDev ? signedPct(maxDev.dev) : 'Chưa có kế hoạch'} styles={{ content: maxDev ? chStyle(maxDev.dev, 'plan') : undefined }} />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>So kế hoạch cuối {monthLabel(MO).toLowerCase()}</Typography.Text></Card></Col>
        <Col xs={24} sm={12} lg={6}><Card hoverable onClick={() => go('tin-tuc')} style={{ height: '100%' }}><Statistic title="Tin tức 24 giờ qua" value={news24} suffix="tin" />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{M.length} thị trường</Typography.Text></Card></Col>
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <Card title="Biến động thực tế" extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>Giá niêm yết trung bình · bấm một dòng để mở biểu đồ</Typography.Text>}>
            <RTable size="small" pagination={false} scroll={{ x: 620 }} dataSource={rows} rowClassName={() => 'clickable-row'} onRow={r => ({ onClick: () => go('bieu-do/' + r.m.id) })} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => <div><b>{m.name}</b><div style={{ fontSize: 12, opacity: .65 }}>USD/{m.cur}</div></div> },
              { title: 'Trung bình ' + dstr(D[L]).slice(0, 5), dataIndex: 'mid', align: 'right' as const, render: (v, r) => <b className="num">{fmt(v, r.m.dec)}</b> },
              { title: 'So hôm trước', dataIndex: 'd', align: 'right' as const, render: pc('day'), sorter: (a, b) => a.d - b.d },
              { title: 'So đầu tháng', dataIndex: 'mo', align: 'right' as const, render: pc('long'), sorter: (a, b) => a.mo - b.mo },
              { title: 'So đầu năm', dataIndex: 'y', align: 'right' as const, render: pc('long'), sorter: (a, b) => a.y - b.y },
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
                <RTooltip formatter={v => signedPct(v as number)} />
                <ReferenceLine y={0} stroke={c.axis} />
                <Bar dataKey="v" name="Biến động" radius={4} isAnimationActive={false} label={{ position: 'top', fontSize: 12, fill: c.axis, formatter: (v: unknown) => signedPct(v as number) }}>
                  {chartData.map((d, k) => <Cell key={k} fill={chCol(d.v)} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>Đỏ: tỷ giá tăng, nội tệ yếu đi. Xanh: tỷ giá giảm. <a onClick={() => go('bieu-do/' + cm)}>Mở biểu đồ {MP[cm].name}</a></Typography.Text>
          </Card>
        </Col>
        <Col xs={24} xl={15}>
          <Card title="Dự báo" extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>% so với hôm nay · bấm một dòng để mở trang Dự báo</Typography.Text>}>
            <RTable size="small" pagination={false} scroll={{ x: 560 }} dataSource={rows} rowClassName={() => 'clickable-row'} onRow={r => ({ onClick: () => go('du-bao/' + r.m.id) })} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => <b>{m.name}</b> },
              { title: 'Hôm nay', dataIndex: 'mid', align: 'right' as const, render: (v, r) => <span className="num">{fmt(v, r.m.dec)}</span> },
              ...([[hM, 'tháng'], [hQ, 'quý'], [hY, 'năm']] as [Horizon | undefined, string][]).filter(([h]) => h).reduce<{ h: Horizon; w: string[] }[]>((a, [h, w]) => { const o = a.find(x => x.h.k === h!.k); if (o) o.w.push(w); else a.push({ h: h!, w: [w] }); return a; }, [])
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
