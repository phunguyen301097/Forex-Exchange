import React, { useState } from 'react';
import { Card, Flex, Tag, Button, Input, Select, DatePicker, Typography } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { ymd, vnTime } from '../../../core/config.ts';
import { PageHead, useAction, RTable } from '../../../core/ui/kit.tsx';
import { get } from '../../../core/api/client.ts';
import { makeXlsx, download } from '../../../core/lib/xlsx.ts';

import { ErrBox, TYPE, useGet } from '../shared.tsx';
import type { AuditPage } from '../../../../shared/contracts/admin.ts';

/* ---------------- Nhật ký thao tác (TN15.3, QT08) ---------------- */
export function Audit() {
  const act = useAction();
  type AuditFilter = { page: number; size: number; type?: string; user?: string; from?: string; to?: string; q?: string };
  const [f, setF] = useState<AuditFilter>({ page: 1, size: 20 });
  const qs = (o: Record<string, unknown>) => Object.entries(o).filter(([, v]) => v != null && v !== '').map(([k, v]) => k + '=' + encodeURIComponent(v as string | number | boolean)).join('&');
  const [d, , err] = useGet<AuditPage>('admin/audit?' + qs(f));
  const set = (o: Partial<AuditFilter>) => setF(x => ({ ...x, ...o, page: o.page || 1 }));
  const exp = () => act(async () => {
    const { page, size, ...flt } = f;
    const r = await get('admin/audit/export?' + qs(flt));
    const rows = [['Thời điểm (giờ VN)', 'Người', 'Loại', 'Nội dung', 'IP'].map(v => ({ v, s: 'b' as const })), ...r.rows.map((x: { at: string; user_name: string; type: string; action: string; ip?: string | null }) => [vnTime(x.at), x.user_name, x.type, x.action, x.ip || ''])];
    download(makeXlsx([{ name: 'Nhật ký thao tác', rows, widths: [18, 24, 14, 80, 16] }]), `nhat-ky-thao-tac-${ymd(new Date())}.xlsx`);
    return r.rows.length;
  }, n => `Đã xuất ${n} dòng`, { refresh: false });
  return (
    <>
      <PageHead title="Nhật ký thao tác" tn="TN15.3 · QT08" desc="Ghi lại mọi lần đăng nhập, sửa số, đổi cấu hình và xuất file. Cơ sở dữ liệu chặn mọi lệnh sửa hay xoá nhật ký."
        extra={[<Button key="x" icon={<DownloadOutlined />} onClick={exp}>Xuất Excel</Button>]} />
      <ErrBox err={err} />
      <Card>
        <Flex gap={12} wrap style={{ marginBottom: 16 }}>
          <Select allowClear placeholder="Loại thao tác" value={f.type} onChange={v => set({ type: v })} style={{ width: 180 }} options={Object.keys(TYPE).map(v => ({ value: v, label: v }))} />
          <Select allowClear placeholder="Người thao tác" value={f.user} onChange={v => set({ user: v })} style={{ width: 200 }} options={(d?.users || []).map(v => ({ value: v, label: v }))} />
          <DatePicker.RangePicker format="DD/MM/YYYY" onChange={v => set({ from: v?.[0]?.format('YYYY-MM-DD'), to: v?.[1]?.format('YYYY-MM-DD') })} />
          <Input.Search allowClear placeholder="Tìm trong nội dung" onSearch={v => set({ q: v })} style={{ width: 260 }} />
        </Flex>
        <RTable size="middle" rowKey="id" loading={!d} dataSource={d?.rows || []}
          pagination={{ current: f.page, pageSize: f.size, total: d?.total || 0, showSizeChanger: true, onChange: (page, size) => setF(x => ({ ...x, page, size })) }}
          expandable={{ rowExpandable: r => !!r.detail && Object.keys(r.detail).length > 0, expandedRowRender: r => <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>{JSON.stringify(r.detail, null, 2)}</pre> }}
          columns={[
            { title: 'Thời điểm', dataIndex: 'at', width: 150, render: vnTime },
            { title: 'Người', dataIndex: 'user_name', width: 170 },
            { title: 'Loại', dataIndex: 'type', width: 130, render: v => <Tag color={TYPE[v]}>{v}</Tag> },
            { title: 'Nội dung', dataIndex: 'action' },
            { title: 'IP', dataIndex: 'ip', width: 120, render: v => <Typography.Text type="secondary" style={{ fontSize: 12 }}>{v || '–'}</Typography.Text> },
          ]} />
      </Card>
    </>
  );
}
