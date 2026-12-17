import React, { useMemo, useState } from 'react';
import { Card, Row, Col, Flex, Tag, Typography, Segmented, Checkbox, Statistic, Alert, Tooltip, Switch, Button, App as AntApp } from 'antd';
import { PlayCircleOutlined } from '@ant-design/icons';
import { ResponsiveContainer, ComposedChart, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, ReferenceLine } from 'recharts';
import { M, L, D, fmt, pct, S, isWk } from '../../core/store/data.ts';
import type { MarketView } from '../../core/store/data.ts';
import { useStore, useSer, EditBtn, logExport, useAction, go, RTable, useChartH, useMobile, Chg } from '../../core/ui/kit.tsx';
import { post } from '../../core/api/client.ts';
import { useForecast, inputFor } from './fc-store.ts';
import { MODELS } from '../../../shared/forecast/index.ts';
import type { ForecastResult, ModelKey, ModelStat } from '../../../shared/forecast/index.ts';
import { ExportMenu } from '../../core/ui/export-menu.tsx';
import { downloadForecast, halfSpread, ASSUME_BS, ASSUME_FREE } from './fc-export.ts';
import { CFG, TODAY, dmy, vnTime } from '../../core/config.ts';

const p2 = (n: number) => String(n).padStart(2, '0');
const lab = (t: number) => { const d = new Date(t); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + String(d.getFullYear()).slice(2); };
const MC: Record<'light' | 'dark', Record<string, string>> = { light: { rw: '#666666', drift: '#f47230', holt: '#00b894', ar1: '#a35dd6', ppp: '#f2a600', uip: '#e0457b' }, dark: { rw: '#9c9c9c', drift: '#e76624', holt: '#00a888', ar1: '#b37be6', ppp: '#d28e05', uip: '#e8608e' } };

// Nội dung trang Dự báo (#du-bao/<mã>). Thị trường lấy từ đường dẫn.
// Mặc định hiện gọn: giá trung bình và giá tự do, giữ dải tin cậy 80%/95%. Bật "Chi tiết mô hình" để xem từng mô hình và kiểm định ngược.
export function ForecastTab({ m }: { m: MarketView }) {
  const { role, dark } = useStore();
  const act = useAction();
  const { message } = AntApp.useApp();
  const fcH = useChartH(380), mobile = useMobile();
  const c = useSer(), mc = MC[dark ? 'dark' : 'light'];
  const [hkSel, setHk] = useState<string | null>(null);
  const [toSel, setTo] = useState<string | null>(null);
  const [detail, setDetail] = useState(false);
  const [show, setShow] = useState<string[]>(['rw', 'ppp']);
  const { fc, busy, run } = useForecast();
  const mid = m.id, f = fc[mid], ff = m.fr ? fc[mid + ':fr'] : null;
  // Thiếu số liệu thì mô hình không chạy cho thị trường này: báo rõ thay vì để "đang chạy" mãi
  const need = CFG.forecast.minPoints || 60, have = useMemo(() => inputFor(m).vals.length, [m, fc]);
  const short = !busy && !f && have < need;
  const waitMsg = short ? `Chưa đủ số liệu để dự báo ${m.name}` : busy ? 'Đang chạy mô hình…' : 'Chưa có kết quả dự báo';
  const hz = f ? f.hz : [], years = hz.filter(z => z.kinds.includes('year')), picks = hz.filter(z => z.pick);
  const hk = hkSel && hz.some(z => z.k === hkSel) ? hkSel : (picks[0] || hz[0])?.k;
  const to = toSel && years.some(z => z.k === toSel) ? toSel : years[Math.min(CFG.forecast.chartYearsDefault, years.length - 1)]?.k;
  const H = hz.find(z => z.k === hk), Hi = H ? hz.indexOf(H) : -1, HF = ff && ff.hz[Hi];
  const T = years.find(z => z.k === to);
  const hs = halfSpread(m), dec = m.dec, n = (v: number | null | undefined) => fmt(v, dec);

  const data = useMemo(() => {
    if (!f || !T) return [];
    const out: Record<string, unknown>[] = [];
    const hist: number[] = []; for (let i = 0; i <= L; i++) if (!isWk(i)) hist.push(i);
    const back = Math.max(130, Math.round(T.h * 0.6)), stp = Math.max(5, Math.round(back / 120));
    for (let k = Math.max(0, hist.length - back); k < hist.length; k += stp) { const i = hist[k]; out.push({ d: lab(D[i].getTime()), act: m.mid[i], fra: m.fr ? m.fr[i] : undefined }); }
    const lastI = hist[hist.length - 1]; if (out[out.length - 1].d !== lab(D[lastI].getTime())) out.push({ d: lab(D[lastI].getTime()), act: m.mid[lastI], fra: m.fr ? m.fr[lastI] : undefined });
    f.path.filter(p => p.h <= T.h).forEach((p, k) => {
      const q = ff && ff.path[k];
      const row = { d: lab(p.t), ens: p.ens, b80: [p.lo80, p.hi80], b95: [p.lo95, p.hi95], ...(q ? { fre: q.ens, fb80: [q.lo80, q.hi80] } : {}), ...Object.fromEntries(MODELS.map(md => [md.k, p[md.k]])) };
      if (k === 0) Object.assign(out[out.length - 1], row, { d: out[out.length - 1].d }); else out.push(row);
    });
    return out;
  }, [f, ff, T, m]);

  const doRun = () => {
    const t = Date.now();
    run().then(res => {
      const ms = Date.now() - t;
      act(() => post('forecast/runs', { ms, scope: `Cả ${M.length} thị trường`, horizon: hz.length ? hz[0].short + ' – ' + hz[hz.length - 1].short : '' }),
        `Đã chạy lại dự báo cho ${res.length} chuỗi số trong ${fmt(ms)} ms`).catch(() => {});
    });
  };
  const doExcel = () => { downloadForecast(mid); logExport(`Tải Excel dự báo tỷ giá ${M.length} thị trường`); message.success('Đã tạo file Excel dự báo'); };

  const best = H ? MODELS.reduce<ModelKey | null>((a, md) => { const st = H.stat[md.k]; return st && (!a || st.mape < (H.stat[a] as ModelStat).mape) ? md.k : a; }, null) : null;
  const ens = H && H.stat.ens;
  const tbl = hz.map((z, k) => ({ ...z, fz: ff && ff.hz[k] }));

  return (
    <>
      <Alert type="info" showIcon style={{ marginBottom: 16 }}
        title="Dự báo chỉ để tham khảo. Giá trị chính nằm ở dải tin cậy, nhất là các mốc xa."
        description={<span>{ASSUME_BS}{m.fr ? ' ' + ASSUME_FREE() : ''}</span>} />
      {short && <Alert type="warning" showIcon style={{ marginBottom: 16 }} title={`Chưa đủ số liệu để dự báo ${m.name}`}
        description={<span>Cần ít nhất {fmt(need)} phiên có số, hiện có {fmt(have)} phiên. Dự báo tự chạy khi đủ số liệu.
          {role === 'admin' && <> Quản trị có thể nạp lịch sử ở <a onClick={() => go('qt-du-lieu')}>Dữ liệu lịch sử</a> hoặc đổi số phiên tối thiểu ở <a onClick={() => go('qt-tham-so')}>Tham số hệ thống</a>.</>}</span>} />}
      <Card style={{ marginBottom: 16 }}>
        <Flex gap={12} wrap align="center">
          {picks.length > 0 && <Flex vertical={mobile} align={mobile ? 'stretch' : 'center'} gap={6}><Typography.Text type="secondary">Mốc</Typography.Text>
            <Segmented<string> value={(picks.some(z => z.k === hk) ? hk : null) as string} onChange={setHk} options={picks.map(z => ({ value: z.k, label: <Tooltip title={z.label}><div style={{ lineHeight: 1.25, padding: '3px 0' }}>{z.short}<div style={{ fontSize: 11, opacity: .6 }}>{z.date}</div></div></Tooltip> }))} /></Flex>}
          {years.length > 0 && <Flex vertical={mobile} align={mobile ? 'stretch' : 'center'} gap={6}><Typography.Text type="secondary">Biểu đồ đến</Typography.Text>
            <Segmented<string> value={to as string} onChange={setTo} options={years.map(z => ({ value: z.k, label: <Tooltip title={z.date}><div style={{ lineHeight: 1.25, padding: '3px 0' }}>{z.short.replace('Cuối ', '').replace(/^./, ch => ch.toUpperCase())}<div style={{ fontSize: 11, opacity: .6 }}>{new Date(z.t).getFullYear()}</div></div></Tooltip> }))} /></Flex>}
          <Flex align="center" gap={6}><Switch checked={detail} onChange={setDetail} aria-label="Chi tiết mô hình" /><Typography.Text>Chi tiết mô hình</Typography.Text></Flex>
          {!mobile && <div style={{ flex: 1 }} />}
          <Tooltip title={`Mỗi thị trường một sheet: từng ngày còn lại trong tháng, cuối các tháng, cuối các quý, cuối năm nay và ${CFG.forecast.yearsAhead} năm tiếp theo; đủ giá mua, bán, trung bình, tự do`}>
            <span><ExportMenu marketId={mid} label="Tải Excel" current={{ label: `Dự báo đang hiển thị (${M.length} thị trường)`, run: doExcel }} /></span>
          </Tooltip>
          <Tooltip title="Sáu mô hình chạy song song ngay trong trình duyệt cho mọi thị trường; con số chính là Ensemble, trộn theo sai số kiểm định ngược (TN10, TN11, TN12).">
            <span><EditBtn role={role} type="primary" icon={<PlayCircleOutlined />} loading={busy} onClick={doRun}>Chạy lại dự báo</EditBtn></span>
          </Tooltip>
        </Flex>
        <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>Các mốc tự tính từ ngày có số cuối cùng ({dmy(TODAY)}): cuối tháng, cuối quý, cuối năm nay và {CFG.forecast.yearsAhead} năm tiếp theo; sang kỳ mới tự đổi, không cần sửa. {H && H.kinds.length > 1 ? `Mốc ${H.date} là ${H.rel.toLowerCase()} nên gộp làm một. ` : ''}Các tháng, quý còn lại xem trong bảng theo mốc bên dưới.</Typography.Paragraph>
        {detail && <Flex gap={8} wrap align="center" style={{ marginTop: 12 }}>
          <Typography.Text type="secondary">Hiện thêm mô hình:</Typography.Text>
          <Checkbox.Group value={show} onChange={setShow} options={MODELS.map(md => ({ value: md.k, label: <span style={{ color: mc[md.k] }}>{md.name}</span> }))} />
        </Flex>}
      </Card>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={16}>
          <Card title={`Thực tế và dự báo đến ${T ? T.short.toLowerCase() + ' · ' + T.date : ''}`}>
            {f ? (
              <ResponsiveContainer width="100%" height={fcH}>
                <ComposedChart data={data} margin={{ top: 8, right: 16, left: 8 }}>
                  <CartesianGrid stroke={c.grid} vertical={false} />
                  <XAxis dataKey="d" tick={{ fontSize: 11, fill: c.axis }} stroke={c.grid} minTickGap={30} />
                  <YAxis tick={{ fontSize: 11, fill: c.axis }} domain={['auto', 'auto']} width={74} stroke={c.grid} tickFormatter={v => v.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} />
                  <RTooltip formatter={(v, name) => [Array.isArray(v) ? v.map(x => n(x as number)).join(' – ') : n(v as number), name]} />
                  <Area dataKey="b95" name="Trung bình, dải 95%" stroke="none" fill={c.buy} fillOpacity={0.1} isAnimationActive={false} />
                  <Area dataKey="b80" name="Trung bình, dải 80%" stroke="none" fill={c.buy} fillOpacity={0.2} isAnimationActive={false} />
                  {ff && <Area dataKey="fb80" name="Tự do, dải 80%" stroke="none" fill={c.free} fillOpacity={0.15} isAnimationActive={false} />}
                  <Line dataKey="act" name="Trung bình thực tế" stroke={c.mid} strokeWidth={2} dot={false} isAnimationActive={false} />
                  {m.fr && <Line dataKey="fra" name="Tự do thực tế" stroke={c.free} strokeWidth={2} dot={false} isAnimationActive={false} />}
                  {detail && MODELS.filter(md => show.includes(md.k)).map(md => <Line key={md.k} dataKey={md.k} name={md.name} stroke={mc[md.k]} strokeWidth={1.5} strokeDasharray="3 3" dot={false} isAnimationActive={false} />)}
                  <Line dataKey="ens" name="Trung bình dự báo" stroke={c.buy} strokeWidth={2.5} strokeDasharray="7 4" dot={false} isAnimationActive={false} />
                  {ff && <Line dataKey="fre" name="Tự do dự báo" stroke={c.free} strokeWidth={2.5} strokeDasharray="7 4" dot={false} isAnimationActive={false} />}
                  <ReferenceLine x={lab(f.lastT)} stroke={c.axis} strokeDasharray="2 4" label={{ value: 'Hôm nay', fill: c.axis, fontSize: 11, position: 'insideTopLeft' }} />
                </ComposedChart>
              </ResponsiveContainer>
            ) : <Typography.Text type="secondary">{waitMsg}</Typography.Text>}
          </Card>
        </Col>
        <Col xs={24} xl={8}>
          <Card title={H ? `Dự báo ${H.short.toLowerCase()} · ${H.date}` : 'Dự báo'}>
            {H && (
              <>
                <Statistic title="Trung bình (Ensemble)" value={n(H.ens)} suffix={<span style={{ fontSize: 14 }}><Chg v={(H.ens / f.last - 1) * 100} k="long" /></span>} />
                <Flex vertical gap={2} style={{ marginTop: 4 }}>
                  <Typography.Text>Mua / Bán: <span className="num">{n(H.ens * (1 - hs))} / {n(H.ens * (1 + hs))}</span></Typography.Text>
                  <Typography.Text>Dải 80%: <span className="num">{n(H.lo80)} – {n(H.hi80)}</span></Typography.Text>
                  <Typography.Text>Dải 95%: <span className="num">{n(H.lo95)} – {n(H.hi95)}</span></Typography.Text>
                  {HF && <Typography.Text>Tự do: <b className="num">{n(HF.ens)}</b> <span className="num" style={{ opacity: .85 }}>(<Chg v={(HF.ens / ff.last - 1) * 100} />; dải 80% {n(HF.lo80)} – {n(HF.hi80)})</span></Typography.Text>}
                </Flex>
                <Flex gap={8} wrap style={{ marginTop: 12 }}>
                  <Tag color={ens && ens.mape > (S.thr.mape ?? Infinity) ? 'warning' : 'success'}>MAPE {ens ? fmt(ens.mape, 2) + '%' : '–'}</Tag>
                  <Tooltip title="Sai số chia cho sai số của Random Walk. Dưới 1 là tốt hơn giữ nguyên tỷ giá hôm nay."><Tag color={ens && (ens.theil ?? Infinity) < 1 ? 'success' : 'default'}>Theil U {ens ? fmt(ens.theil, 2) : '–'}</Tag></Tooltip>
                  <Tooltip title="Tỷ lệ số lần tỷ giá thật rơi vào dải trong kiểm định ngược"><Tag>Độ phủ dải 80%: {H.cov80 == null ? '–' : fmt(H.cov80, 0) + '%'}</Tag></Tooltip>
                  <Tag>Độ phủ dải 95%: {H.cov95 == null ? '–' : fmt(H.cov95, 0) + '%'}</Tag>
                </Flex>
                <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 10, marginBottom: 0 }}>
                  {H.h} phiên tới mốc. Kiểm định ngược {H.n} thời điểm, mỗi tháng một điểm, chỉ dùng dữ liệu có đến lúc đó. {H.h >= 252 ? 'Mốc từ 1 năm trở lên trộn cố định 60% PPP, 20% UIP, 20% Random Walk.' : 'Mô hình sai ít hơn được trọng số cao hơn (1/RMSE).'}
                </Typography.Paragraph>
                {ens && ens.mape > (S.thr.mape ?? Infinity) && <Alert style={{ marginTop: 10 }} type="warning" showIcon title={`MAPE vượt ngưỡng ${S.thr.mape}%, nên dùng thận trọng.`} />}
              </>
            )}
          </Card>
        </Col>
      </Row>
      <Card title="Bảng dự báo theo mốc" style={{ marginTop: 16 }} extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>Bấm một dòng để xem chi tiết mốc đó</Typography.Text>}>
        <RTable size="small" pagination={false} rowKey="k" scroll={{ x: 900 }} dataSource={tbl}
          onRow={r => ({ onClick: () => setHk(r.k), style: { cursor: 'pointer', background: r.k === hk ? 'rgba(51,140,237,.10)' : undefined } })}
          columns={[
            { title: 'Mốc', dataIndex: 'label', render: (v, r) => <span><b>{r.date}</b> · {r.rel}<div style={{ fontSize: 12, opacity: .65 }}>{v}</div></span> },
            { title: 'Mua', key: 'b', align: 'right' as const, render: (_, r) => <span className="num">{n(r.ens * (1 - hs))}</span> },
            { title: 'Bán', key: 's', align: 'right' as const, render: (_, r) => <span className="num">{n(r.ens * (1 + hs))}</span> },
            { title: 'Trung bình', dataIndex: 'ens', align: 'right' as const, render: v => <b className="num">{n(v)}</b> },
            { title: 'So hôm nay', key: 'p', align: 'right' as const, render: (_, r) => <Chg v={(r.ens / f.last - 1) * 100} k="long" /> },
            { title: 'Dải 80%', key: 'd80', align: 'right' as const, render: (_, r) => <span className="num" style={{ fontSize: 12 }}>{n(r.lo80)} – {n(r.hi80)}</span> },
            ...(ff ? [{ title: 'Tự do', key: 'fr', align: 'right' as const, render: (_: unknown, r: (typeof tbl)[number]) => <span className="num">{n(r.fz?.ens)} <span>(<Chg v={((r.fz?.ens as number) / ff.last - 1) * 100} d={1} />)</span></span> }] : []),
          ]} />
      </Card>
      {detail && <>
        <Card title={`Từng mô hình · mốc ${H ? H.date : ''}`} style={{ marginTop: 16 }}>
          {H && <RTable size="small" pagination={false} rowKey="k" scroll={{ x: 760 }}
            dataSource={[...MODELS.map(md => ({ k: md.k as string, name: md.name, desc: md.desc, v: H.models[md.k], st: H.stat[md.k], w: H.w[md.k] || 0 })), { k: 'ens', name: 'Ensemble', desc: 'Trung bình có trọng số của các mô hình trên.', v: H.ens, st: H.stat.ens, w: 1 }]}
            columns={[
              { title: 'Mô hình', dataIndex: 'name', render: (v, r) => <span><b style={{ color: mc[r.k] || c.buy }}>{v}</b>{r.k === best && <Tag color="success" style={{ marginLeft: 6 }}>MAPE thấp nhất</Tag>}</span> },
              { title: 'Cách nghĩ', dataIndex: 'desc', width: 320, render: v => <Typography.Text type="secondary" style={{ fontSize: 12 }}>{v}</Typography.Text> },
              { title: 'Dự báo', dataIndex: 'v', align: 'right' as const, render: v => <span className="num">{n(v)}</span> },
              { title: 'So hôm nay', dataIndex: 'v', key: 'p', align: 'right' as const, render: v => <Chg v={(v / f.last - 1) * 100} k="long" /> },
              { title: 'MAPE', dataIndex: 'st', align: 'right' as const, render: v => <span className="num">{v ? fmt(v.mape, 2) + '%' : '–'}</span> },
              { title: 'Theil U', dataIndex: 'st', key: 'u', align: 'right' as const, render: v => (v ? <span className="num" style={{ color: v.theil < 0.995 ? '#0aac23' : v.theil > 1.005 ? '#eb6263' : undefined }}>{fmt(v.theil, 2)}</span> : '–') },
              { title: 'Trọng số', dataIndex: 'w', align: 'right' as const, render: (v, r) => r.k === 'ens' ? '–' : <span className="num">{fmt(v * 100, 0)}%</span> },
            ]} />}
        </Card>
        <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
          <Col xs={24} xl={15}>
            <Card title="Kiểm định ngược Ensemble, các thị trường (TN11)" extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>MAPE · Theil U</Typography.Text>}>
              <RTable size="small" pagination={false} rowKey="id" scroll={{ x: 640 }} dataSource={M.map(x => ({ id: x.id, x, f: fc[x.id] }))}
                onRow={r => ({ onClick: () => go('du-bao/' + r.id), style: { cursor: 'pointer' } })}
                columns={[
                  { title: 'Thị trường', dataIndex: 'x', render: x => <b style={{ color: x.id === mid ? c.buy : undefined }}>{x.name}</b> },
                  ...hz.map(z => ({ title: z.short, key: z.k, align: 'right' as const, render: (_: unknown, r: { f?: ForecastResult }) => { const q = r.f && r.f.hz.find(y => y.k === z.k), s = q && q.stat.ens; return s ? <span className="num" style={{ color: s.mape > (S.thr.mape ?? Infinity) ? '#d28e05' : undefined }}>{fmt(s.mape, 1)}% · {fmt(s.theil, 2)}</span> : '…'; } })),
                ]} />
              <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>Màu vàng là MAPE vượt ngưỡng {S.thr.mape}% đặt ở khu Quản trị. Bấm một dòng để xem thị trường đó.</Typography.Paragraph>
            </Card>
          </Col>
          <Col xs={24} xl={9}>
            <Card title="Giả định đầu vào">
              <RTable size="small" pagination={false} rowKey="id" dataSource={[...M.map(x => ({ id: x.id, n: x.name, i: x.i, pi: x.pi })), { id: 'us', n: 'Mỹ (USD)', i: CFG.forecast.usI, pi: CFG.forecast.usPi }]} columns={[
                { title: 'Nước', dataIndex: 'n' },
                { title: 'Lãi suất', dataIndex: 'i', align: 'right' as const, render: v => <span className="num">{fmt(v * 100, 1)}%</span> },
                { title: 'Lạm phát', dataIndex: 'pi', align: 'right' as const, render: v => <span className="num">{fmt(v * 100, 1)}%</span> },
              ]} />
              <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>PPP và UIP phụ thuộc các số này. Lãi suất, lạm phát USD do Quản trị cập nhật ở Tham số hệ thống; số của từng thị trường nằm trong danh mục thị trường (cần P.ĐTTC duyệt mỗi quý).</Typography.Paragraph>
            </Card>
          </Col>
        </Row>
        <Card title="Lịch sử chạy dự báo" style={{ marginTop: 16 }}>
          <RTable size="small" rowKey="id" pagination={false} dataSource={S.runs} columns={[
            { title: 'Thời điểm', dataIndex: 'at', render: vnTime }, { title: 'Phạm vi', dataIndex: 'scope' }, { title: 'Mô hình', key: 'mod', render: () => 'Ensemble và 6 mô hình' },
            { title: 'Mốc', dataIndex: 'horizon' }, { title: 'Thời gian chạy', dataIndex: 'ms', align: 'right' as const, render: v => (v == null ? '–' : fmt(v) + ' ms') }, { title: 'Người chạy', dataIndex: 'user_name' },
          ]} />
        </Card>
      </>}
    </>
  );
}
