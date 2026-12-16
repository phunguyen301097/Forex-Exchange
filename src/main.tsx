import React, { type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider, Spin, Result, Button } from 'antd';
import viVN from 'antd/locale/vi_VN';
import { QueryClientProvider } from '@tanstack/react-query';
import './index.css';
import { get, setAuthLost, type ApiError } from './core/api/client.ts';
import type { Me } from '../shared/contracts/auth.ts';
import type { RatesToday } from '../shared/contracts/rates.ts';
import type { PublicBootstrap } from '../shared/contracts/public.ts';
import { queryClient } from './core/api/query-client.ts';
import { initData, loadHistory, fetchBootstrap, setGuest, guestBootstrap, PUBLIC_PAGES } from './core/store/data.ts';
import { primeLive } from './features/board/live.ts';
import { LoginPage, ChangePasswordPage } from './features/auth/LoginPage.tsx';

const root = createRoot(document.getElementById('root') as HTMLElement);
const withQuery = (el: ReactNode) => <QueryClientProvider client={queryClient}>{el}</QueryClientProvider>;
const shell = (el: ReactNode) => root.render(withQuery(<ConfigProvider locale={viVN} theme={{ token: { colorPrimary: '#1677ff', borderRadius: 8 } }}>{el}</ConfigProvider>));

// Tải sớm mã các trang (song song với việc gọi máy chủ). Các trang không tính gì lúc nạp tệp nên tải trước dữ liệu được.
let appChunk: Promise<typeof import('./app/App.tsx')> | null = null;
const loadApp = () => (appChunk ||= import('./app/App.tsx').catch(e => { appChunk = null; throw e; }));
loadApp().catch(() => {});

// Mở ứng dụng: gọi cùng lúc auth/me, bootstrap và rates/today (không chờ lần lượt).
// Chưa đăng nhập thì hai yêu cầu sau trả 401 và bị bỏ qua; đã đăng nhập thì có sẵn dữ liệu và số bảng điện.
async function start() {
  queryClient.clear(); // đổi người dùng hoặc đăng nhập lại: không giữ số của phiên trước
  setAuthLost(null); // 401 của các yêu cầu gọi trước không được kích hoạt "mất phiên"
  shell(<div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}><Spin size="large" /></div>);
  const meP = get<{ me: Me | null }>('auth/me'), bootP = fetchBootstrap(), todayP = get<RatesToday>('rates/today');
  bootP.catch(() => {}); todayP.catch(() => {});
  let me;
  try { me = (await meP).me; } catch (e) { return shell(<Result status="error" title="Không mở được hệ thống" subTitle={(e as Error).message} extra={<Button onClick={start}>Thử lại</Button>} />); }
  setGuest(false);
  if (!me) return guest();
  if (me.mustChange) return shell(<ChangePasswordPage me={me} onDone={start} first />);
  primeLive(todayP);
  try { initData(await bootP); }
  catch (e) { return shell(<Result status={(e as ApiError).status === 503 ? 'warning' : 'error'} title="Không tải được dữ liệu" subTitle={(e as Error).message} extra={<Button onClick={start}>Thử lại</Button>} />); }
  setAuthLost(() => start());
  let Root;
  try { ({ default: Root } = await loadApp()); }
  catch (e) { return shell(<Result status="error" title="Không tải được giao diện" subTitle={(e as Error).message} extra={<Button onClick={() => window.location.reload()}>Tải lại trang</Button>} />); }
  root.render(withQuery(<Root onLogout={start} onLogin={login} guest={false} />));
  // phần lịch sử cũ: tải khi trình duyệt rảnh (trang cần thì tự tải sớm hơn)
  const idle = globalThis.requestIdleCallback || (f => setTimeout(f, 1500));
  idle(() => loadHistory().catch(() => {}));
}

// Màn đăng nhập. Có nút quay về xem không đăng nhập (khi Quản trị đã bật chế độ này).
function login(canBack: unknown = true) { shell(<LoginPage onDone={start} onBack={canBack === false ? undefined : () => guest(true)} />); }

// Chưa đăng nhập: thử chế độ xem không đăng nhập (máy chủ trả 401 khi công tắc đang tắt thì về màn đăng nhập).
// toPublic: quay về từ màn đăng nhập thì mở Bảng điện (trang đang mở trước đó cần đăng nhập).
async function guest(toPublic = false) {
  queryClient.clear(); setAuthLost(null);
  if (toPublic && !PUBLIC_PAGES.includes(window.location.hash.slice(1).split('/')[0])) window.history.replaceState(null, '', '#bang-dien');
  let pub: PublicBootstrap;
  try { pub = await get<PublicBootstrap>('public/bootstrap'); }
  catch (e) {
    const st = (e as ApiError).status;
    if (st === 429) return shell(<Result status="warning" title="Bạn mở trang quá nhanh" subTitle={(e as Error).message} extra={[<Button key="r" onClick={() => guest()}>Thử lại</Button>, <Button key="l" type="primary" onClick={() => login(false)}>Đăng nhập</Button>]} />);
    if (st && st !== 401) return shell(<Result status="error" title="Không mở được hệ thống" subTitle={(e as Error).message} extra={<Button onClick={start}>Thử lại</Button>} />);
    return login(false);
  }
  setGuest(true);
  primeLive(get<RatesToday>('public/rates/today'));
  initData(guestBootstrap(pub));
  // công tắc bị tắt giữa chừng: máy chủ trả 401, mở lại từ đầu (về màn đăng nhập)
  setAuthLost(() => start());
  let Root;
  try { ({ default: Root } = await loadApp()); }
  catch (e) { return shell(<Result status="error" title="Không tải được giao diện" subTitle={(e as Error).message} extra={<Button onClick={() => window.location.reload()}>Tải lại trang</Button>} />); }
  root.render(withQuery(<Root onLogout={start} onLogin={login} guest />));
}

start();
