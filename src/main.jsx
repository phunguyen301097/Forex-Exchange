import React from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider, Spin, Result, Button } from 'antd';
import viVN from 'antd/locale/vi_VN';
import './index.css';
import { get, setAuthLost } from './api.js';
import { initData } from './data.js';
import { LoginPage, ChangePasswordPage } from './pages/login.jsx';

const root = createRoot(document.getElementById('root'));
const shell = el => root.render(<ConfigProvider locale={viVN} theme={{ token: { colorPrimary: '#1677ff', borderRadius: 8 } }}>{el}</ConfigProvider>);

// Mở ứng dụng: kiểm tra phiên đăng nhập → (đổi mật khẩu lần đầu) → tải dữ liệu → vẽ ứng dụng.
// Các trang được nạp SAU khi có dữ liệu vì nhiều hằng số trong trang tính từ danh mục thị trường và tham số.
async function start() {
  shell(<div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}><Spin size="large" /></div>);
  let me;
  try { me = (await get('auth/me')).me; } catch (e) { return shell(<Result status="error" title="Không mở được hệ thống" subTitle={e.message} extra={<Button onClick={start}>Thử lại</Button>} />); }
  if (!me) return shell(<LoginPage onDone={start} />);
  if (me.mustChange) return shell(<ChangePasswordPage me={me} onDone={start} first />);
  try { initData(await get('bootstrap')); }
  catch (e) { return shell(<Result status={e.status === 503 ? 'warning' : 'error'} title="Không tải được dữ liệu" subTitle={e.message} extra={<Button onClick={start}>Thử lại</Button>} />); }
  setAuthLost(() => start());
  const { default: Root } = await import('./App.jsx');
  root.render(<Root onLogout={start} />);
}
start();
