import React, { useState } from 'react';
import { Card, Form, Input, Button, Alert, Typography, Flex } from 'antd';
import { LockOutlined, MailOutlined } from '@ant-design/icons';
import { post } from '../../core/api/client.ts';
import { Logo, APP_NAME, BRAND_RED } from '../../app/brand/Brand.tsx';
import type { Me } from '../../../shared/contracts/auth.ts';

const Box = ({ children }: { children: React.ReactNode }) => (
  <Flex align="center" justify="center" style={{ minHeight: '100vh', background: '#f3f4f6', padding: 16 }}>
    <Card style={{ width: 400, maxWidth: '100%', borderTop: '3px solid ' + BRAND_RED }}>{children}</Card>
  </Flex>
);

export function LoginPage({ onDone, onBack }: { onDone: () => void; onBack?: () => void }) {
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const submit = async (v: { email: string; password: string }) => {
    setBusy(true); setErr(null);
    try { await post('auth/login', v); onDone(); } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Box>
      <Logo dark={false} height={40} />
      <Typography.Title level={4} style={{ marginTop: 10, marginBottom: 4 }}>{APP_NAME}</Typography.Title>
      <Typography.Text type="secondary">Đăng nhập bằng tài khoản được Quản trị P.KTCN cấp</Typography.Text>
      {err && <Alert type="error" showIcon title={err} style={{ marginTop: 16 }} />}
      <Form layout="vertical" onFinish={submit} style={{ marginTop: 16 }} requiredMark={false}>
        <Form.Item name="email" label="Email" rules={[{ required: true, message: 'Nhập email' }]}><Input prefix={<MailOutlined />} autoComplete="username" autoFocus /></Form.Item>
        <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Nhập mật khẩu' }]}><Input.Password prefix={<LockOutlined />} autoComplete="current-password" /></Form.Item>
        <Button type="primary" htmlType="submit" block loading={busy}>Đăng nhập</Button>
      </Form>
      <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 16, marginBottom: 0 }}>Quên mật khẩu: liên hệ Quản trị P.KTCN để đặt lại.</Typography.Paragraph>
      {onBack && <Button type="link" block onClick={onBack} style={{ marginTop: 8 }}>Xem tỷ giá không cần đăng nhập</Button>}
    </Box>
  );
}

// Đổi mật khẩu: bắt buộc ở lần đăng nhập đầu (mật khẩu tạm), hoặc tự đổi từ menu tài khoản.
export function ChangePasswordForm({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const submit = async (v: { current: string; next: string }) => {
    setBusy(true); setErr(null);
    try { await post('auth/password', { current: v.current, next: v.next }); onDone(); } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <>
      {err && <Alert type="error" showIcon title={err} style={{ marginBottom: 16 }} />}
      <Form layout="vertical" onFinish={submit} requiredMark={false}>
        <Form.Item name="current" label="Mật khẩu hiện tại" rules={[{ required: true }]}><Input.Password autoComplete="current-password" /></Form.Item>
        <Form.Item name="next" label="Mật khẩu mới" extra="Ít nhất 10 ký tự, có cả chữ và số" rules={[{ required: true }]}><Input.Password autoComplete="new-password" /></Form.Item>
        <Form.Item name="again" label="Nhập lại mật khẩu mới" dependencies={['next']}
          rules={[{ required: true }, ({ getFieldValue }) => ({ validator: (_, v) => (!v || v === getFieldValue('next') ? Promise.resolve() : Promise.reject(new Error('Hai lần nhập chưa khớp'))) })]}>
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Flex gap={8}>
          {onCancel && <Button onClick={onCancel} block>Huỷ</Button>}
          <Button type="primary" htmlType="submit" block loading={busy}>Đổi mật khẩu</Button>
        </Flex>
      </Form>
    </>
  );
}

export function ChangePasswordPage({ me, onDone }: { me: Me; onDone: () => void; first?: boolean }) {
  return (
    <Box>
      <Typography.Title level={4} style={{ marginTop: 0 }}>Đổi mật khẩu lần đầu</Typography.Title>
      <Typography.Paragraph type="secondary">Xin chào {me.name}. Tài khoản đang dùng mật khẩu tạm, cần đặt mật khẩu riêng trước khi vào hệ thống.</Typography.Paragraph>
      <ChangePasswordForm onDone={onDone} />
    </Box>
  );
}
