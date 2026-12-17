// Quản trị › Dữ liệu tỷ giá › Lần nạp (xem chi tiết, hoàn tác) và Thùng rác (khôi phục). Chỉ Quản trị.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, Tag, Button, Modal, Input, Typography, Descriptions, Flex, Empty } from 'antd';
import type { TableColumnsType } from 'antd';
import { RollbackOutlined, UndoOutlined } from '@ant-design/icons';
import { vnTime } from '../../../core/config.ts';
import { MP, FLAG, fmt } from '../../../core/store/data.ts';
import { useAction, RTable } from '../../../core/ui/kit.tsx';
import { get, post } from '../../../core/api/client.ts';
import { qk } from '../../../core/api/query-client.ts';
import { ErrBox, KIND, dmyS, useGet } from '../shared.tsx';
import type { BatchDetail, ImportRow, TrashPage, TrashRow } from '../../../../shared/contracts/admin.ts';

const MODE = { overwrite: 'Ghi đè số lịch sử cùng ngày', fill: 'Chỉ điền ngày còn trống' };

export function BatchesTab({ imports, onFilter }: { imports: ImportRow[] | undefined; onFilter: (id: number) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const cols: TableColumnsType<ImportRow> = [
    { title: 'Lần nạp', dataIndex: 'id', width: 80, render: v => <b>#{v}</b> },
    { title: 'Lúc', dataIndex: 'at', render: v => vnTime(v) },
    { title: 'Người nạp', dataIndex: 'user_name' },
    { title: 'File', dataIndex: 'file', render: v => v || '–' },
    { title: 'Chế độ', dataIndex: 'mode', render: (v: ImportRow['mode']) => MODE[v] || v },
    { title: 'Dòng nạp được', key: 'n', align: 'right', render: (_, r) => `${fmt(r.ok)}/${fmt(r.rows)}` },
    { title: 'Còn trong dữ liệu', dataIndex: 'live', align: 'right', render: v => fmt(v) },
    { title: 'Trạng thái', key: 's', render: (_, r) => (r.undone_at ? <Tag>Đã hoàn tác {vnTime(r.undone_at)}</Tag> : r.live ? <Tag color="success">Đang dùng</Tag> : <Tag>Không hoàn tác được</Tag>) },
    { title: '', key: 'a', width: 110, render: (_, r) => <Button size="small" onClick={() => setOpen(r.id)}>Chi tiết</Button> },
  ];
  return (
    <Card>
      {imports?.length ? <RTable mobile="scroll" size="small" rowKey="id" dataSource={imports} columns={cols} scroll={{ x: 1000 }} pagination={{ pageSize: 20 }} />
        : <Empty description={imports ? 'Chưa nạp lần nào' : 'Đang tải…'} />}
      <BatchModal id={open} onClose={() => setOpen(null)} onFilter={id => { setOpen(null); onFilter(id); }} />
    </Card>
  );
}

function BatchModal({ id, onClose, onFilter }: { id: number | null; onClose: () => void; onFilter: (id: number) => void }) {
  const act = useAction();
  const path = `admin/data/batches/${id}`;
  const q = useQuery({ queryKey: qk.admin(path), queryFn: () => get<BatchDetail>(path), enabled: id != null, refetchOnMount: 'always' });
  const b = q.data;
  const [undoing, setUndoing] = useState(false), [reason, setReason] = useState('');
  const undo = () => act(() => post<{ restored: number; trashed: number; kept: unknown[] }>(`${path}/undo`, { reason }),
    r => `Đã hoàn tác: trả lại ${fmt(r.restored)} số cũ, chuyển ${fmt(r.trashed)} dòng vào thùng rác${r.kept.length ? `, giữ ${r.kept.length} dòng đã sửa` : ''}`)
    .then(() => { setUndoing(false); setReason(''); return q.refetch(); }).catch(() => {});
  return (
    <Modal open={id != null} width={760} title={`Lần nạp #${id ?? ''}`} onCancel={onClose} footer={<Flex gap={8} justify="end">
      <Button onClick={() => id && onFilter(id)}>Xem các dòng của lần nạp</Button>
      <Button danger icon={<UndoOutlined />} disabled={!b || !!b.undone_at || !b.live} onClick={() => setUndoing(true)}>Hoàn tác lần nạp</Button>
      <Button onClick={onClose}>Đóng</Button>
    </Flex>}>
      <ErrBox err={q.error ? q.error.message : null} />
      {b && <>
        <Descriptions size="small" column={2} bordered style={{ marginBottom: 16 }} items={[
          { label: 'Lúc', children: vnTime(b.at) }, { label: 'Người nạp', children: b.user_name },
          { label: 'File', children: b.file || '–' }, { label: 'Chế độ', children: MODE[b.mode] || b.mode },
          { label: 'Dòng nạp được', children: `${fmt(b.ok)}/${fmt(b.rows)}` }, { label: 'Ghi đè số cũ', children: fmt(b.overwrote) },
          { label: 'Còn trong dữ liệu', children: fmt(b.live) }, { label: 'Đã sửa sau khi nạp', children: fmt(b.edited) },
          ...(!b.undone_at && !b.live ? [{ label: 'Hoàn tác', span: 2, children: 'Không hoàn tác được: không còn dòng nào mang mã lần nạp này (nạp trước khi có tính năng hoàn tác, hoặc đã xoá hết). Gỡ số bằng Xoá theo khoảng ở tab Dữ liệu.' }] : []),
          ...(b.undone_at ? [{ label: 'Hoàn tác', span: 2, children: `${vnTime(b.undone_at)} · ${b.undone_by} · ${b.undo_note || ''}` }] : []),
        ]} />
        <RTable size="small" rowKey={r => r.market_id + r.kind} pagination={false} dataSource={b.markets} columns={[
          { title: 'Thị trường', dataIndex: 'market_id', render: (v, r) => <span><b>{MP[v]?.name || v}</b> · {KIND[r.kind].toLowerCase()}</span> },
          { title: 'Số dòng', dataIndex: 'n', align: 'right', render: v => fmt(v) },
          { title: 'Từ ngày đến ngày', key: 'r', render: (_, r) => `${dmyS(r.d0)} đến ${dmyS(r.d1)}` },
        ]} />
        {b.errors.length > 0 && <>
          <Typography.Title level={5} style={{ marginTop: 16 }}>Dòng lỗi đã bỏ qua ({fmt(b.errors.length)})</Typography.Title>
          <RTable size="small" rowKey={(r, i) => `${r.line}-${i}`} pagination={{ pageSize: 8 }} dataSource={b.errors} columns={[{ title: 'Dòng', dataIndex: 'line', width: 80 }, { title: 'Lỗi', dataIndex: 'error' }]} />
        </>}
      </>}
      <Modal open={undoing} title={`Hoàn tác lần nạp #${id ?? ''}?`} okText="Hoàn tác" okButtonProps={{ danger: true, disabled: reason.trim().length < 3 }} cancelText="Huỷ"
        onCancel={() => setUndoing(false)} onOk={undo}>
        <Typography.Paragraph>Số lịch sử cũ bị lần nạp này ghi đè ({fmt(b?.overwrote || 0)} dòng) được trả lại; dòng lần nạp thêm mới chuyển vào Thùng rác.
          {b?.edited ? ` ${fmt(b.edited)} dòng đã được bot hoặc người sửa sau khi nạp giữ nguyên.` : ''} Chỉ hoàn tác được một lần.</Typography.Paragraph>
        <Input.TextArea rows={2} placeholder="Lý do hoàn tác (bắt buộc)" value={reason} onChange={e => setReason(e.target.value)} />
      </Modal>
    </Modal>
  );
}

export function TrashTab() {
  const act = useAction();
  const [page, setPage] = useState(1), [size, setSize] = useState(50);
  const [d, , err] = useGet<TrashPage>(`admin/data/trash?page=${page}&size=${size}`);
  const [sel, setSel] = useState<number[]>([]);
  const restore = () => act(() => post<{ restored: number; skipped: number }>('admin/data/trash/restore', { ids: sel }),
    r => `Đã khôi phục ${fmt(r.restored)} dòng${r.skipped ? `; ${fmt(r.skipped)} dòng không khôi phục vì ngày đó đã có số` : ''}`).then(() => setSel([]));
  const cols: TableColumnsType<TrashRow> = [
    { title: 'Ngày', dataIndex: 'd', width: 100, render: dmyS },
    { title: 'Thị trường', key: 'm', render: (_, r) => <span><b>{MP[r.market_id]?.name || r.market_id}</b> · {KIND[r.kind].toLowerCase()}</span> },
    { title: 'Mua / bán', key: 'q', align: 'right', render: (_, r) => <span className="num">{r.buy == null ? '–' : fmt(r.buy, MP[r.market_id]?.dec ?? 2)} / {r.sell == null ? '–' : fmt(r.sell, MP[r.market_id]?.dec ?? 2)}</span> },
    { title: 'Trung bình', dataIndex: 'mid', align: 'right', render: (v, r) => <b className="num">{fmt(v, MP[r.market_id]?.dec ?? 2)}</b> },
    { title: 'Nguồn gốc', dataIndex: 'flag', render: (v, r) => `${FLAG[v] || v}${r.batch_id ? ` · lần nạp #${r.batch_id}` : ''}` },
    { title: 'Xoá lúc', dataIndex: 'deleted_at', render: (v, r) => <span>{vnTime(v)}<div style={{ fontSize: 12, opacity: .65 }}>{r.deleted_by_name}</div></span> },
    { title: 'Lý do', dataIndex: 'reason' },
    { title: 'Xoá hẳn sau', dataIndex: 'purge_at', render: v => vnTime(v) },
  ];
  return (
    <Card title={d ? `${fmt(d.total)} dòng trong thùng rác` : 'Thùng rác'} extra={<Button type="primary" icon={<RollbackOutlined />} disabled={!sel.length} onClick={restore}>Khôi phục {sel.length || ''} dòng</Button>}>
      <ErrBox err={err} />
      {d && <Typography.Paragraph type="secondary">Dòng bị xoá giữ {d.trashDays} ngày rồi xoá hẳn (đổi ở Tham số hệ thống). Khôi phục chỉ trả lại ngày đang trống; ngày đã có số mới thì giữ số mới.</Typography.Paragraph>}
      <RTable mobile="scroll" size="small" rowKey="id" loading={!d} dataSource={d?.rows || []} columns={cols} scroll={{ x: 1000 }}
        rowSelection={{ selectedRowKeys: sel, onChange: k => setSel(k as number[]) }}
        pagination={{ current: page, pageSize: size, total: d?.total || 0, showSizeChanger: true, onChange: (p, s) => { setPage(p); setSize(s); setSel([]); } }} />
    </Card>
  );
}
