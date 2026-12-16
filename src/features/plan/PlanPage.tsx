import React, { useRef, useState } from 'react';
import { Card, Statistic, Row, Col, Flex, Tag, Button, Select, Segmented, Modal, Form, InputNumber, Input, DatePicker, Timeline, Typography, Empty, Alert, App as AntApp } from 'antd';
import { PlusOutlined, UploadOutlined, DownloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { Y, MO, ymd } from '../../core/config.ts';
import { M, MP, L, D, fmt, dstr, verAt, dayIdx } from '../../core/store/data.ts';
import { fcNow } from '../forecast/fc-store.ts';
import { halfSpread } from '../forecast/fc-export.ts';
import { PageHead, useStore, EditBtn, go, useAction, RTable, logExport } from '../../core/ui/kit.tsx';
import { post } from '../../core/api/client.ts';
import { makeXlsx, download } from '../../core/lib/xlsx.ts';
import { readXlsxAll } from '../../core/lib/xlsx-read.ts';
import { parsePlanSheet, suggestEff, fromYearPct, buySell, planSheet, unitLabel } from './plan-template.ts';

import { mOpts } from '../../core/ui/rate-chart.tsx';
import type { Dayjs } from 'dayjs';
import type { PlanVersion, MarketView } from '../../core/store/data.ts';

/* ---------------- Tỷ giá kế hoạch (TN05, TN12) ---------------- */
// Hai cách lập: nhập trên màn hình (điều chỉnh %, mất giá cả năm, hoặc từng tháng) và tải file theo mẫu "KH năm YYYY" của P.ĐTTC.
// Cả hai đều lưu nháp hoặc ban hành. File tải về dùng đúng mẫu đó (số và %), sửa rồi tải lên lại được.

type Mode = 'adj' | 'pct' | 'months';
type Show = 'vals' | 'buy' | 'sell';
interface ImpRow { key: number; sheet: string; label: string; market: string | null; year: number | null; name: string; base: number | null; vals: number[]; buy: number[] | null; sell: number[] | null; eff: string }

const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, k) => Math.abs(x - b[k]) <= 1e-9 * Math.max(1, Math.abs(x)));
const verName = (v: PlanVersion) => v.name || `v${v.v}`;
/** Tỷ giá thực tế cuối tháng 12 năm trước (gốc tính mất giá cả năm), nếu có trong dữ liệu đang xem. */
const decPrev = (m: MarketView, year: number) => { const i = Math.min(L, dayIdx(year - 1, 11, 31)); return i >= 0 && i <= L && D[i].getFullYear() === year - 1 ? m.mid[i] : null; };

export function Plan() {
  const { role } = useStore();
  const act = useAction();
  const { message } = AntApp.useApp();
  const [mid, setMid] = useState(M[0].id);
  const [year, setYear] = useState(Y);
  const [show, setShow] = useState<Show>('vals');
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('adj');
  const [init, setInit] = useState<Record<string, unknown>>({});
  const [, bump] = useState(0);
  const [imp, setImp] = useState<{ file: string; rows: ImpRow[]; note: string; bad: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [form] = Form.useForm();
  const m = MP[mid];
  const vers = m.verAll.filter(v => v.year === year);
  const lastOf = (list: PlanVersion[]) => [...list].reverse().find(v => !v.draft) || null;
  const cur = year === Y ? verAt(m, D[L]) : lastOf(vers);
  const arr = (v: PlanVersion) => (show === 'vals' ? v.vals : v[show]);
  const data = [...Array(12)].map((_, mo) => ({ key: mo, mo, ...Object.fromEntries(vers.map(v => ['v' + v.v, arr(v)?.[mo] ?? null])), eff: (year === Y ? verAt(m, new Date(Y, mo, 1)) : (() => { let r = null; for (const v of vers) if (!v.draft && v.eff <= new Date(year, mo, 1)) r = v; return r || lastOf(vers); })())?.v }));
  const f = fcNow(mid), fz = f ? f.hz : [], sug1 = fz[0], sugY = fz.filter(q => q.kinds.includes('year'))[1] || fz[fz.length - 1];
  const years = [...new Set([Y, Y + 1, ...M.flatMap(x => x.verAll.map(v => v.year))])].sort();

  // ---- nhập trên màn hình ----
  const baseVerOf = (y: number) => lastOf(m.verAll.filter(x => x.year === y)) || (y > Y ? verAt(m, D[L]) : null);
  const openNew = () => {
    const bv = baseVerOf(year), dp = decPrev(m, year) ?? m.verAll.filter(x => x.year === year - 1 && !x.draft).slice(-1)[0]?.vals[11] ?? null;
    setMode(bv ? 'adj' : 'pct');
    setInit({
      name: `Ver ${(vers.length ? Math.max(...vers.map(v => v.v)) : 0) + 1}`,
      eff: dayjs(year > Y ? new Date(year, 0, 1) : new Date(Y, Math.min(11, MO + 1), 1)), adj: 0,
      base: dp != null ? +dp.toFixed(m.dec + 2) : bv ? bv.vals[0] : sug1 ? +sug1.ens.toFixed(m.dec) : null,
      yearPct: dp && sugY ? +((sugY.ens / dp - 1) * 100).toFixed(2) : 0,
      months: (bv ? bv.vals : Array(12).fill(null)).map((x: number | null) => (x == null ? null : +x.toFixed(m.dec + 2))),
      spread: +(halfSpread(m) * 100).toFixed(3), note: '',
    });
    setOpen(true);
  };
  const build = (v: { eff: Dayjs; adj?: number; base?: number; yearPct?: number; months?: (number | null)[] }) => {
    const eff = v.eff.toDate(), y = eff.getFullYear(), fromMo = eff.getMonth();
    if (mode === 'pct') return { y, eff, vals: fromYearPct(Number(v.base), Number(v.yearPct || 0)), base: Number(v.base) };
    if (mode === 'months') return { y, eff, vals: (v.months || []).map(Number), base: null };
    const bv = baseVerOf(y) as PlanVersion, sameYear = bv.year === y;
    return { y, eff, vals: bv.vals.map((x, mo) => (!sameYear || mo >= fromMo ? x * (1 + (v.adj || 0) / 100) : x)), base: sameYear ? bv.base : null };
  };
  const save = (draft: boolean) => form.validateFields().then(async (v: { eff: Dayjs; name?: string; spread?: number | null; note?: string }) => {
    const b = build(v), bs = v.spread != null && v.spread !== undefined ? buySell(b.vals, Number(v.spread)) : { buy: null, sell: null };
    await act(() => post('plans', { market: mid, year: b.y, eff: ymd(b.eff), vals: b.vals, ...bs, base: b.base, name: v.name, note: v.note, draft }), draft ? 'Đã lưu nháp' : `Đã ban hành, áp dụng từ ${dstr(b.eff)}`);
    setOpen(false); form.resetFields(); setYear(b.y);
  });
  const commit = (v: PlanVersion) => act(() => post(`plans/${v.id}/publish`), 'Đã ban hành ' + verName(v));

  // ---- tải file theo mẫu ----
  const exportYear = () => {
    const list = M.map(x => ({ m: { id: x.id, name: x.name, dec: x.dec, unit: unitLabel(x) }, versions: x.verAll.filter(v => v.year === year).map(v => ({ ...v, eff: ymd(v.eff) })) }));
    download(makeXlsx([planSheet(year, list)]), `Ke_hoach_ty_gia_${year}.xlsx`);
    logExport(`Tải file kế hoạch tỷ giá năm ${year} theo mẫu`);
  };
  const onFile = async (file: File) => {
    try {
      const book = await readXlsxAll(file);
      const mk = M.map(x => ({ id: x.id, name: x.name, cur: x.cur, aliases: x.aliases }));
      const blocks = book.flatMap(sh => parsePlanSheet(sh.name, sh.rows, mk));
      if (!blocks.length) { message.error('Không thấy bảng kế hoạch theo mẫu (dòng tiêu đề Tháng 1 đến Tháng 12)'); return; }
      const rows: ImpRow[] = []; let key = 0;
      for (const b of blocks) {
        let prev: number[] | null = b.market && b.year ? (MP[b.market].verAll.filter(v => v.year === b.year).slice(-1)[0]?.vals ?? null) : null;
        for (const v of b.versions) {
          const y = b.year || year;
          rows.push({ key: key++, sheet: b.sheet, label: b.label, market: b.market, year: y, ...v, eff: suggestEff(y, prev, v.vals) });
          prev = v.vals;
        }
      }
      setImp({ file: file.name, rows, note: `Tải file ${file.name}`, bad: blocks.flatMap(b => b.bad.map(x => `${b.label}: ${x}`)) });
    } catch (e) { message.error('Không đọc được file: ' + (e as Error).message); }
  };
  const status = (r: ImpRow) => {
    if (!r.market) return { t: 'Chưa khớp thị trường', c: 'warning' };
    const old = MP[r.market].verAll.filter(v => v.year === r.year);
    return old.some(v => (v.name || null) === r.name && same(v.vals, r.vals)) ? { t: 'Đã có, bỏ qua', c: 'default' } : { t: 'Mới', c: 'blue' };
  };
  const setRow = (k: number, p: Partial<ImpRow>) => imp && setImp({ ...imp, rows: imp.rows.map(r => (r.key === k ? { ...r, ...p } : r)) });
  const sendImp = async (draft: boolean) => {
    if (!imp) return;
    const items = imp.rows.filter(r => r.market && status(r).t === 'Mới').map(r => ({ market: r.market, year: r.year, eff: r.eff, name: r.name, base: r.base, vals: r.vals, buy: r.buy, sell: r.sell }));
    if (!items.length) { message.info('Không có phiên bản mới để lưu'); return; }
    await act(() => post<{ created: number; skipped: number }>('plans/import', { items, note: imp.note, draft }), `Đã ${draft ? 'lưu nháp' : 'ban hành'} ${items.length} phiên bản từ file`);
    const first = imp.rows.find(r => r.market); if (first) { setMid(first.market as string); setYear(first.year as number); }
    setImp(null);
  };

  const preview = (() => {
    if (!open) return null;
    try { const v = form.getFieldsValue(true); if (!v.eff) return null; const b = build(v); return b.vals.every(x => Number.isFinite(x) && x > 0) ? b : null; } catch { return null; }
  })();

  return (
    <>
      <PageHead title="Tỷ giá kế hoạch" tn="TN05 · TN06 · TN12" desc="Mỗi lần điều chỉnh là một phiên bản mới có tên và ngày hiệu lực; số cũ được giữ để đối chiếu. Lập trên màn hình hoặc tải file theo mẫu KH năm của P.ĐTTC."
        extra={[<Select key="m" value={mid} onChange={setMid} options={mOpts()} style={{ width: 220 }} />,
          <Segmented key="y" value={year} onChange={setYear} options={years.map(y => ({ value: y, label: 'Năm ' + y }))} />,
          <Button key="x" icon={<DownloadOutlined />} onClick={exportYear}>Tải file kế hoạch</Button>,
          <EditBtn key="u" role={role} icon={<UploadOutlined />} onClick={() => fileRef.current?.click()}>Tải file lên</EditBtn>,
          <EditBtn key="n" role={role} type="primary" icon={<PlusOutlined />} onClick={openNew}>Tạo phiên bản mới</EditBtn>]} />
      <input ref={fileRef} type="file" accept=".xlsx" hidden onChange={e => { const fl = e.target.files?.[0]; e.target.value = ''; if (fl) void onFile(fl); }} />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          <Card title="Các phiên bản">
            {vers.length ? <Timeline items={[...vers].reverse().map(v => ({
              color: v.draft ? 'gray' : v === cur ? 'blue' : 'green',
              content: <div>
                <Flex gap={6} align="center" wrap><b>{verName(v)}</b>{v.name && <Typography.Text type="secondary">v{v.v}</Typography.Text>}{v === cur && <Tag color="blue">Đang áp dụng</Tag>}{v.draft && <Tag>Nháp</Tag>}</Flex>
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
          <Card title={`Kế hoạch năm ${year} · USD/${m.cur}`} extra={<Segmented<Show> size="small" value={show} onChange={setShow} options={[{ value: 'vals', label: 'Trung bình' }, { value: 'buy', label: 'Mua' }, { value: 'sell', label: 'Bán' }]} />}>
            <RTable size="small" pagination={false} dataSource={data} scroll={{ x: 500 }} columns={[
              { title: 'Tháng', dataIndex: 'mo', render: v => 'Tháng ' + (v + 1) },
              ...vers.map(v => ({ title: <span title={v.name || undefined}>{v.name ? (v.name.length > 18 ? v.name.slice(0, 17) + '…' : v.name) : 'v' + v.v}{v.draft ? ' (nháp)' : ''}</span>, dataIndex: 'v' + v.v, align: 'right' as const, render: (x: number | null, r: { eff?: number }) => <span className="num" style={{ fontWeight: r.eff === v.v ? 700 : 400, opacity: r.eff === v.v || v.draft ? 1 : .55 }}>{fmt(x, m.dec)}</span> })),
            ]} />
            <Typography.Text type="secondary">Số in đậm là phiên bản có hiệu lực của tháng đó.{show !== 'vals' ? ' Ô trống: phiên bản đó chỉ có tỷ giá trung bình.' : ''}</Typography.Text>
          </Card>
        </Col>
      </Row>

      <Modal open={open} onCancel={() => setOpen(false)} title={'Phiên bản kế hoạch mới · ' + m.name} destroyOnHidden width={640}
        footer={[<Button key="c" onClick={() => setOpen(false)}>Huỷ</Button>, <Button key="d" onClick={() => save(true)}>Lưu nháp</Button>, <Button key="s" type="primary" onClick={() => save(false)}>Ban hành</Button>]}>
        <Form form={form} layout="vertical" initialValues={init} onValuesChange={() => bump(n => n + 1)}>
          <Flex gap={12}>
            <Form.Item name="name" label="Tên phiên bản" style={{ flex: 1 }}><Input placeholder="Ví dụ: Ver 2_ Cập nhật Quý 2" maxLength={120} /></Form.Item>
            <Form.Item name="eff" label="Ngày hiệu lực" rules={[{ required: true }]}><DatePicker picker="month" format="MM/YYYY" /></Form.Item>
          </Flex>
          <Form.Item label="Cách lập">
            <Segmented<Mode> value={mode} onChange={setMode} options={[...(baseVerOf(year) ? [{ value: 'adj' as const, label: 'Điều chỉnh % bản đang áp dụng' }] : []), { value: 'pct', label: 'Mất giá cả năm' }, { value: 'months', label: 'Nhập từng tháng' }]} />
          </Form.Item>
          {mode === 'adj' && <Form.Item name="adj" label="Điều chỉnh so với bản đang áp dụng (%) cho các tháng từ ngày hiệu lực"><InputNumber step={0.5} style={{ width: '100%' }} /></Form.Item>}
          {mode === 'pct' && <Flex gap={12}>
            <Form.Item name="base" label="Tỷ giá tháng 12 năm trước" rules={[{ required: true, message: 'Nhập tỷ giá gốc' }]} style={{ flex: 1 }}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="yearPct" label="Mất giá cả năm (%)" tooltip="Tháng 12 = gốc × (1 + %); các tháng tăng đều theo cùng một tỷ lệ, như mẫu KH năm" style={{ flex: 1 }}><InputNumber step={0.5} style={{ width: '100%' }} /></Form.Item>
          </Flex>}
          {mode === 'months' && <Row gutter={8}>{[...Array(12)].map((_, k) => <Col span={6} key={k}><Form.Item name={['months', k]} label={'Tháng ' + (k + 1)} rules={[{ required: true, message: 'Nhập số' }]}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item></Col>)}</Row>}
          <Form.Item name="spread" label="Chênh lệch giá mua, bán so với trung bình (%)" tooltip="Mua = trung bình × (1 − %), bán = trung bình × (1 + %). Mặc định theo chênh lệch thực tế ngày gần nhất; để trống thì chỉ lưu trung bình."><InputNumber min={0} max={20} step={0.05} style={{ width: '100%' }} /></Form.Item>
          {preview && <Typography.Paragraph type="secondary">Tháng 1: {fmt(preview.vals[0], m.dec)} · Tháng 12: {fmt(preview.vals[11], m.dec)}{preview.base ? ` · mất giá cả năm ${fmt((preview.vals[11] / preview.base - 1) * 100, 2)}%` : ''}</Typography.Paragraph>}
          <Form.Item name="note" label="Lý do điều chỉnh" rules={[{ required: true, message: 'Cần ghi lý do để lưu vết' }]}><Input.TextArea rows={2} /></Form.Item>
        </Form>
      </Modal>

      <Modal open={!!imp} onCancel={() => setImp(null)} title={'Tải file kế hoạch · ' + (imp?.file || '')} width={1100} destroyOnHidden
        footer={[<Button key="c" onClick={() => setImp(null)}>Huỷ</Button>, <EditBtn key="d" role={role} onClick={() => sendImp(true)}>Lưu nháp</EditBtn>, <EditBtn key="s" role={role} type="primary" onClick={() => sendImp(false)}>Ban hành</EditBtn>]}>
        {imp && <>
          {imp.rows.some(r => !r.market) && <Alert type="warning" showIcon style={{ marginBottom: 12 }} title="Có đơn vị chưa khớp thị trường" description={<span>Chọn thị trường trong bảng, hoặc thêm mã đơn vị vào tên khác của thị trường ở <a onClick={() => go('qt-thi-truong')}>Quản trị › Thị trường</a> để lần sau tự khớp.</span>} />}
          {!!imp.bad.length && <Alert type="info" showIcon style={{ marginBottom: 12 }} title="Bỏ qua phiên bản thiếu số" description={imp.bad.join('; ')} />}
          <RTable size="small" pagination={false} dataSource={imp.rows} scroll={{ x: 900, y: 420 }} columns={[
            { title: 'Đơn vị trong file', dataIndex: 'label', width: 150 },
            { title: 'Thị trường', dataIndex: 'market', width: 170, render: (v: string | null, r: ImpRow) => <Select size="small" style={{ width: 160 }} value={v} placeholder="Chọn" onChange={x => setRow(r.key, { market: x })} options={mOpts()} /> },
            { title: 'Năm', dataIndex: 'year', width: 90, render: (v: number, r: ImpRow) => <InputNumber size="small" value={v} min={2000} max={2100} onChange={x => x && setRow(r.key, { year: x, eff: String(x) + r.eff.slice(4) })} /> },
            { title: 'Phiên bản', dataIndex: 'name', width: 200 },
            { title: 'Hiệu lực từ', dataIndex: 'eff', width: 120, render: (v: string, r: ImpRow) => <DatePicker size="small" picker="month" format="MM/YYYY" allowClear={false} value={dayjs(v)} onChange={(x: Dayjs | null) => x && setRow(r.key, { eff: x.startOf('month').format('YYYY-MM-DD') })} /> },
            { title: 'Tháng 1', dataIndex: 'vals', align: 'right' as const, width: 100, render: (v: number[], r: ImpRow) => fmt(v[0], r.market ? MP[r.market].dec : 2) },
            { title: 'Tháng 12', dataIndex: 'vals', key: 't12', align: 'right' as const, width: 100, render: (v: number[], r: ImpRow) => fmt(v[11], r.market ? MP[r.market].dec : 2) },
            { title: 'Mua, bán', dataIndex: 'buy', width: 80, render: (v: number[] | null, r: ImpRow) => (v && r.sell ? 'Có' : 'Không') },
            { title: 'Trạng thái', key: 'st', width: 140, render: (_: unknown, r: ImpRow) => { const s = status(r); return <Tag color={s.c}>{s.t}</Tag>; } },
          ]} />
          <Typography.Paragraph type="secondary" style={{ margin: '8px 0' }}>Ngày hiệu lực gợi ý: phiên bản đầu từ tháng 1, phiên bản sau từ tháng đầu tiên có số khác phiên bản trước; sửa được. Tải lại cùng file thì phiên bản đã có được bỏ qua.</Typography.Paragraph>
          <Input.TextArea rows={2} value={imp.note} onChange={e => setImp({ ...imp, note: e.target.value })} placeholder="Lý do (lưu vết)" />
        </>}
      </Modal>
    </>
  );
}
