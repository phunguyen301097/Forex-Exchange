import React from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider, Spin, Result, Button } from 'antd';
import viVN from 'antd/locale/vi_VN';
import './index.css';
import { get, setAuthLost } from './api.js';
import { initData, loadHistory } from './data.js';
import { primeLive } from './live.js';
import { LoginPage, ChangePasswordPage } from './pages/login.jsx';

const root = createRoot(document.getElementById('root'));
const shell = el => root.render(<ConfigProvider locale={viVN} theme={{ token: { colorPrimary: '#1677ff', borderRadius: 8 } }}>{el}</ConfigProvider>);

// Tải sớm mã các trang (song song với việc gọi máy chủ). Các trang không tính gì lúc nạp tệp nên tải trước dữ liệu được.
let appChunk = null;
const loadApp = () => (appChunk ||= import('./App.jsx').catch(e => { appChunk = null; throw e; }));
loadApp().catch(() => {});

// Mở ứng dụng: gọi cùng lúc auth/me, bootstrap và rates/today (không chờ lần lượt).
// Chưa đăng nhập thì hai yêu cầu sau trả 401 và bị bỏ qua; đã đăng nhập thì có sẵn dữ liệu và số bảng điện.
async function start() {
  setAuthLost(null); // 401 của các yêu cầu gọi trước không được kích hoạt "mất phiên"
  shell(<div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}><Spin size="large" /></div>);
  const meP = get('auth/me'), bootP = get('bootstrap'), todayP = get('rates/today');
  bootP.catch(() => {}); todayP.catch(() => {});
  let me;
  try { me = (await meP).me; } catch (e) { return shell(<Result status="error" title="Không mở được hệ thống" subTitle={e.message} extra={<Button onClick={start}>Thử lại</Button>} />); }
  if (!me) return shell(<LoginPage onDone={start} />);
  if (me.mustChange) return shell(<ChangePasswordPage me={me} onDone={start} first />);
  primeLive(todayP);
  try { initData(await bootP); }
  catch (e) { return shell(<Result status={e.status === 503 ? 'warning' : 'error'} title="Không tải được dữ liệu" subTitle={e.message} extra={<Button onClick={start}>Thử lại</Button>} />); }
  setAuthLost(() => start());
  let Root;
  try { ({ default: Root } = await loadApp()); }
  catch (e) { return shell(<Result status="error" title="Không tải được giao diện" subTitle={e.message} extra={<Button onClick={() => window.location.reload()}>Tải lại trang</Button>} />); }
  root.render(<Root onLogout={start} />);
  // phần lịch sử cũ: tải khi trình duyệt rảnh (trang cần thì tự tải sớm hơn)
  const idle = globalThis.requestIdleCallback || (f => setTimeout(f, 1500));
  idle(() => loadHistory().catch(() => {}));
}
start();
