import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { ConfigProvider, theme, Layout, Menu, Segmented, Button, Result, Flex, Typography, Avatar, Tooltip, Tag, App as AntApp, Badge, Dropdown, Modal, Spin, Drawer } from 'antd';
import viVN from 'antd/locale/vi_VN';
import { DashboardOutlined, FundOutlined, LineChartOutlined, BarChartOutlined, CalendarOutlined, RiseOutlined, BellOutlined, DiffOutlined, ApiOutlined, FileTextOutlined, ScheduleOutlined, AlertOutlined, TeamOutlined, FileSearchOutlined, DatabaseOutlined, SunOutlined, MoonOutlined, SettingOutlined, AppstoreOutlined, UserOutlined, LockOutlined, ControlOutlined, ReadOutlined, LogoutOutlined, KeyOutlined, MenuOutlined, GlobalOutlined } from '@ant-design/icons';
import { Ctx, go, useStore, MQ, useMedia } from '../core/ui/kit.tsx';
import { RN, S, WD, refresh, historyReady, loadHistory, onHistory, PUBLIC_PAGES } from '../core/store/data.ts';
import type { Me } from '../../shared/contracts/auth.ts';
import { CFG, TODAY, dmy } from '../core/config.ts';
import { post } from '../core/api/client.ts';
import { resetFc } from '../features/forecast/fc-store.ts';
import { ChangePasswordForm } from '../features/auth/LoginPage.tsx';
import { Overview } from '../features/overview/OverviewPage.tsx';
import { Compare } from '../features/plan-compare/ComparePage.tsx';
import { Plan } from '../features/plan/PlanPage.tsx';
import { Alerts } from '../features/alerts/AlertsPage.tsx';
import { Recon } from '../features/recon/ReconPage.tsx';
import ChartPage from '../features/chart/ChartPage.tsx';
import { ReportPage } from '../features/report/ReportPage.tsx';
import { ForecastPage } from '../features/forecast/ForecastPage.tsx';
import { isMktPage } from '../features/market/MarketHead.tsx';
import Board from '../features/board/BoardPage.tsx';
import NewsPage from '../features/news/NewsPage.tsx';
import { AdminDash } from '../features/admin/dashboard/AdminDashboardPage.tsx';
import { Sources } from '../features/admin/sources/SourcesPage.tsx';
import { Markets } from '../features/admin/markets/MarketsPage.tsx';
import { Schedule } from '../features/admin/schedule/SchedulePage.tsx';
import { Thresholds } from '../features/admin/thresholds/ThresholdsPage.tsx';
import { Params } from '../features/admin/params/ParamsPage.tsx';
import { Users } from '../features/admin/users/UsersPage.tsx';
import { Audit } from '../features/admin/audit/AuditPage.tsx';
import { History } from '../features/admin/history/HistoryPage.tsx';
import { Brand, BRAND_RED, BRAND_RED_DARK, APP_NAME } from './brand/Brand.tsx';

/** Một mục trên thanh bên: khóa đường dẫn, biểu tượng, tên, màn hiển thị. */
interface PageDef { key: string; icon?: React.ReactNode; label?: string; el: React.ComponentType; hist?: boolean; badge?: boolean; tag?: boolean; menu?: string }
const BIZ: PageDef[] = [
  { key: 'tong-quan', icon: <DashboardOutlined />, label: 'Tổng quan', el: Overview },
  { key: 'bang-dien', icon: <FundOutlined />, label: 'Bảng điện tỷ giá', el: Board },
  { key: 'bieu-do', icon: <LineChartOutlined />, label: 'Biểu đồ', el: ChartPage, hist: true },
  { key: 'bao-cao', icon: <FileTextOutlined />, label: 'Báo cáo', el: ReportPage, hist: true },
  { key: 'du-bao', icon: <RiseOutlined />, label: 'Dự báo', el: ForecastPage, hist: true },
  { key: 'tin-tuc', icon: <ReadOutlined />, label: 'Tin tức', el: NewsPage },
  { key: 'so-sanh', icon: <BarChartOutlined />, label: 'So sánh kế hoạch', el: Compare },
  { key: 'ke-hoach', icon: <CalendarOutlined />, label: 'Tỷ giá kế hoạch', el: Plan },
  { key: 'canh-bao', icon: <BellOutlined />, label: 'Cảnh báo và nhập tay', el: Alerts, badge: true },
  { key: 'doi-chieu', icon: <DiffOutlined />, label: 'Đối chiếu chạy song song', el: Recon },
];
// Đường dẫn cũ #thi-truong/<mã> chuyển sang trang Biểu đồ của đúng thị trường.
function OldMarket() {
  const { param } = useStore();
  useEffect(() => { window.location.replace('#bieu-do/' + (param || 'vn')); }, [param]);
  return null;
}
// Màn kiểm tra nguồn đã chuyển vào Quản trị › Nguồn và bot; link cũ chuyển hướng tới đó.
function ToLiveCheck() { useEffect(() => { window.location.replace('#qt-nguon/kiem-tra'); }, []); return null; }
const HIDDEN: Record<string, PageDef> = { 'thi-truong': { key: 'thi-truong', el: OldMarket, menu: 'bieu-do' }, 'nguon-that': { key: 'nguon-that', el: ToLiveCheck, menu: 'qt-nguon' } };
const ADM: PageDef[] = [
  { key: 'qt-tong-quan', icon: <AppstoreOutlined />, label: 'Bảng điều khiển', el: AdminDash },
  { key: 'qt-thi-truong', icon: <GlobalOutlined />, label: 'Thị trường', el: Markets },
  { key: 'qt-nguon', icon: <ApiOutlined />, label: 'Nguồn và bot', el: Sources },
  { key: 'qt-lich', icon: <ScheduleOutlined />, label: 'Lịch chạy và ngày nghỉ', el: Schedule },
  { key: 'qt-nguong', icon: <AlertOutlined />, label: 'Ngưỡng cảnh báo', el: Thresholds },
  { key: 'qt-tham-so', icon: <ControlOutlined />, label: 'Tham số hệ thống', el: Params },
  { key: 'qt-nguoi-dung', icon: <TeamOutlined />, label: 'Người dùng và quyền', el: Users },
  { key: 'qt-nhat-ky', icon: <FileSearchOutlined />, label: 'Nhật ký thao tác', el: Audit },
  { key: 'qt-du-lieu', icon: <DatabaseOutlined />, label: 'Dữ liệu lịch sử', el: History },
];
const ALL: Record<string, PageDef> = { ...Object.fromEntries([...BIZ, ...ADM].map(r => [r.key, r])), ...HIDDEN };

// đường dẫn dạng #trang hoặc #trang/tham-so, ví dụ #bieu-do/vn
function useHash(guest: boolean) {
  const get = (): [string, string | null] => { const [h, p] = window.location.hash.slice(1).split('/'); return ALL[h] ? [h, p || null] : [guest ? 'bang-dien' : 'tong-quan', null]; };
  const [h, setH] = useState(get);
  useEffect(() => { const f = () => setH(get()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  return h;
}
function initDark() {
  const t = document.documentElement.dataset.theme;
  if (t) return t === 'dark';
  return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

// Trang cần cả chuỗi lịch sử (Biểu đồ, Báo cáo, Dự báo): chờ tải phần lịch sử cũ rồi mới vẽ
function HistGate() {
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => { setErr(null); loadHistory().catch((e: Error) => setErr(e.message)); }, []);
  useEffect(load, [load]);
  return err ? <Result status="warning" title="Chưa tải được dữ liệu lịch sử" subTitle={err} extra={<Button onClick={load}>Thử lại</Button>} />
    : <Flex vertical align="center" justify="center" gap={12} style={{ minHeight: 320 }}><Spin size="large" /><Typography.Text type="secondary">Đang tải dữ liệu lịch sử…</Typography.Text></Flex>;
}

// Người xem không đăng nhập: quyền như Người xem, không sửa được gì (máy chủ cũng chỉ mở API public/*).
const GUEST_ME: Me = { id: 0, name: 'Khách', email: '', unit: '', role: 'viewer' };

function Shell({ onLogout, onLogin, guest }: RootProps) {
  const [route, param] = useHash(guest);
  const me = S.me || GUEST_ME, role = me.role;
  const [dark, setDark] = useState(initDark);
  // Màn hẹp hơn CFG.ui.menuCollapseMax (laptop 1366, 1440): thu gọn menu trái để bảng điện đủ cột. Người dùng vẫn mở lại được.
  // Điện thoại (≤ CFG.ui.mobileMax): menu trái ẩn vào nút ☰, bảng hiện thành thẻ.
  const narrow = useMedia(MQ.narrow), mobile = useMedia(MQ.mobile);
  const [collapsed, setCollapsed] = useState(narrow);
  useEffect(() => { setCollapsed(narrow); }, [narrow]);
  useEffect(() => { document.documentElement.classList.toggle('is-mobile', mobile); }, [mobile]);
  const [, setTick] = useState(0);
  const bump = useCallback(() => setTick(t => t + 1), []);
  // tải lại dữ liệu từ máy chủ sau thao tác ghi rồi vẽ lại
  const reload = useCallback(async () => { await refresh(); resetFc(); setTick(t => t + 1); }, []);
  // lịch sử tỷ giá cũ tải xong: tính lại dự báo và vẽ lại
  useEffect(() => { const off = onHistory(() => { resetFc(); setTick(t => t + 1); }); return () => { off(); }; }, []);
  const isAdm = route.startsWith('qt-');
  const ctx = useMemo(() => ({ role, me, dark, bump, reload, route, param, onLogout, onLogin, guest }), [role, dark, bump, reload, route, param, onLogout, onLogin, guest]);
  // trang nội bộ khi chưa đăng nhập: chuyển sang màn đăng nhập (đăng nhập xong mở đúng trang này)
  const locked = guest && !PUBLIC_PAGES.includes(route);
  useEffect(() => { if (locked) onLogin(); }, [locked, onLogin]);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  useEffect(() => { window.scrollTo(0, 0); }, [route, param]);
  return (
    <Ctx.Provider value={{ ...ctx, setDark }}>
      <ConfigProvider theme={{
        algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm, token: { colorPrimary: isAdm ? '#722ed1' : '#1677ff', borderRadius: 8 },
        // điểm nhấn đỏ Viettel ở khu nghiệp vụ: chỉ mục menu đang chọn; nền trắng vẫn là chính
        components: isAdm ? undefined : { Menu: { itemSelectedColor: BRAND_RED, itemSelectedBg: 'rgba(238,0,51,.07)', darkItemSelectedBg: 'rgba(255,77,109,.18)', darkItemSelectedColor: '#fff' } },
      }}>
        <AntApp>{locked ? null : <Frame collapsed={collapsed} setCollapsed={setCollapsed} mobile={mobile} />}</AntApp>
      </ConfigProvider>
    </Ctx.Provider>
  );
}

function Frame({ collapsed, setCollapsed, mobile }: { collapsed: boolean; setCollapsed: (v: boolean) => void; mobile: boolean }) {
  const { role, me, dark, route, param, setDark, onLogout, onLogin, guest } = useStore();
  const [pwOpen, setPwOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => { setNavOpen(false); }, [route, param]);
  const logout = async () => { try { await post('auth/logout'); } finally { window.location.hash = ''; onLogout(); } };
  const { token } = theme.useToken();
  const isAdm = route.startsWith('qt-');
  const items = guest ? BIZ.filter(r => PUBLIC_PAGES.includes(r.key)) : isAdm ? ADM : BIZ;
  const openAlerts = S.alerts.filter(a => a.open).length;
  const Page = ALL[route].el;
  const darkNav = dark || isAdm;
  const navBg = isAdm ? '#1d1233' : undefined;
  const accent = isAdm ? '#722ed1' : '#1677ff';

  const menuItems = items.map(r => ({
    key: r.key, icon: r.icon,
    label: r.badge && openAlerts ? <Flex justify="space-between" align="center">{r.label}<Badge count={openAlerts} size="small" /></Flex>
      : r.tag ? <Flex justify="space-between" align="center">{r.label}<Tag color="purple" style={{ marginInlineEnd: 0, fontSize: 10, lineHeight: '16px' }}>Thử</Tag></Flex> : r.label,
  }));
  // Một menu, một bộ điều khiển: máy tính đặt ở menu trái và thanh trên; điện thoại đặt trong menu ẩn (Drawer).
  // Tên hệ thống dưới logo; khu Quản trị ghi thêm để biết đang ở khu nào.
  const sub = isAdm ? 'Quản trị' : undefined;
  const brand = (small: boolean) => <Brand dark={darkNav} small={small} sub={sub} />;
  const nav = (
    <Menu mode="inline" theme={darkNav ? 'dark' : 'light'} selectedKeys={[ALL[route].menu || route]} items={menuItems} onClick={e => go(isMktPage(e.key) && isMktPage(route) && param ? e.key + '/' + param : e.key)}
      style={{ borderInlineEnd: 'none', background: navBg }} />
  );
  const area = guest ? (
    <Tooltip title="Đăng nhập để xem báo cáo, dự báo, kế hoạch và các phần nội bộ"><Tag icon={<LockOutlined />} variant="filled" style={mobile ? { whiteSpace: 'normal', marginInlineEnd: 0 } : undefined}>Đang xem không đăng nhập</Tag></Tooltip>
  ) : role === 'admin' ? (
    <Segmented value={isAdm ? 'adm' : 'biz'} onChange={v => go(v === 'adm' ? 'qt-tong-quan' : 'tong-quan')} block={mobile}
      options={[{ value: 'biz', label: 'Nghiệp vụ', icon: <LineChartOutlined /> }, { value: 'adm', label: 'Quản trị', icon: <SettingOutlined /> }]} />
  ) : (
    <Tag icon={<LockOutlined />} variant="filled" style={mobile ? { whiteSpace: 'normal', marginInlineEnd: 0 } : undefined}>Khu Quản trị chỉ dành cho vai trò Quản trị</Tag>
  );
  const envTag = S.env && S.env !== 'production' ? <Tooltip title="Môi trường thử, số liệu có thể là dữ liệu mẫu"><Tag color={S.env === 'uat' ? 'gold' : 'cyan'} style={{ marginInlineEnd: 0 }}>{S.env.toUpperCase()}</Tag></Tooltip> : null;
  const themeBtn = (
    <Tooltip title={dark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'}>
      <Button icon={dark ? <SunOutlined /> : <MoonOutlined />} onClick={() => setDark(!dark)} aria-label={dark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'} />
    </Tooltip>
  );
  const loginBtn = <Button type="primary" icon={<UserOutlined />} onClick={() => onLogin()} block={mobile}>Đăng nhập</Button>;
  const who = (
    <Flex align="center" gap={8}>
      <Avatar style={{ background: accent }} icon={<UserOutlined />} />
      <div style={{ lineHeight: 1.2 }}>
        <div style={{ fontWeight: 600 }}>{me.name}</div>
        <div style={{ fontSize: 12, color: darkNav && mobile ? 'rgba(255,255,255,.65)' : token.colorTextSecondary }}>{RN[role]}</div>
      </div>
    </Flex>
  );
  const pwModal = (
    <Modal open={pwOpen} onCancel={() => setPwOpen(false)} footer={null} title="Đổi mật khẩu" destroyOnHidden>
      <ChangePasswordForm onDone={() => { setPwOpen(false); }} onCancel={() => setPwOpen(false)} />
    </Modal>
  );
  const headerStyle: React.CSSProperties = { background: token.colorBgContainer, borderTop: '2px solid ' + (dark ? BRAND_RED_DARK : BRAND_RED), padding: mobile ? '0 12px' : '0 20px', borderBottom: '1px solid ' + token.colorBorderSecondary, position: 'sticky', top: 0, zIndex: 100, height: 'auto', lineHeight: 'normal', paddingBlock: mobile ? 8 : 10 };

  return (
        <Layout style={{ minHeight: '100vh' }}>
          {!mobile && (
            <Layout.Sider className={isAdm ? 'vt-sider' : 'vt-sider vt-biz'} collapsible collapsed={collapsed} onCollapse={setCollapsed} width={244} theme={darkNav ? 'dark' : 'light'}
              style={{ borderRight: darkNav ? 'none' : '1px solid ' + token.colorBorderSecondary, background: navBg }}>
              {brand(collapsed)}
              {nav}
            </Layout.Sider>
          )}
          {mobile && (
            <Drawer placement="left" open={navOpen} onClose={() => setNavOpen(false)} size={288} closable={false}
              styles={{ body: { padding: 0, background: navBg || (dark ? '#001529' : token.colorBgContainer) }, header: { display: 'none' } }}>
              {brand(false)}
              <Flex vertical gap={10} style={{ padding: '0 16px 14px', color: darkNav ? '#fff' : undefined }}>
                {guest ? loginBtn : <>
                  {who}
                  <Flex gap={8} wrap>
                    <Button size="small" icon={<KeyOutlined />} onClick={() => { setNavOpen(false); setPwOpen(true); }}>Đổi mật khẩu</Button>
                    <Button size="small" icon={<LogoutOutlined />} onClick={logout}>Đăng xuất</Button>
                  </Flex>
                </>}
                {area}
              </Flex>
              {nav}
            </Drawer>
          )}
          <Layout>
            <Layout.Header style={headerStyle}>
              {mobile ? (
                <Flex justify="space-between" align="center" gap={8}>
                  <Flex align="center" gap={8} style={{ minWidth: 0 }}>
                    <Button type="text" icon={<MenuOutlined />} onClick={() => setNavOpen(true)} aria-label="Mở menu" />
                    <div style={{ lineHeight: 1.2, minWidth: 0 }}>
                      <div style={{ fontWeight: 700 }}>{APP_NAME}</div>
                      <div style={{ fontSize: 12, color: token.colorTextSecondary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{guest ? 'Tỷ giá công bố' : isAdm ? 'Quản trị' : 'Nghiệp vụ'} · {dmy(TODAY)}{CFG.isPast ? ' (ngày cũ)' : ''}</div>
                    </div>
                  </Flex>
                  <Flex align="center" gap={6}>
                    {envTag}
                    {themeBtn}
                    {guest ? <Button type="primary" icon={<UserOutlined />} onClick={() => onLogin()} aria-label="Đăng nhập" />
                      : <Avatar style={{ background: accent, cursor: 'pointer' }} icon={<UserOutlined />} onClick={() => setNavOpen(true)} />}
                  </Flex>
                </Flex>
              ) : (
                <Flex justify="space-between" align="center" wrap gap={12}>
                  <Flex align="center" gap={12} wrap>
                    {area}
                    <Typography.Text type="secondary">{WD[TODAY.getDay()]}, {dmy(TODAY)}{CFG.isPast ? ' (đang xem lại ngày cũ)' : ''}</Typography.Text>
                    {envTag}
                  </Flex>
                  <Flex align="center" gap={10} wrap>
                    {themeBtn}
                    {guest ? loginBtn : (
                      <Dropdown trigger={['click']} menu={{ items: [{ key: 'pw', icon: <KeyOutlined />, label: 'Đổi mật khẩu' }, { key: 'out', icon: <LogoutOutlined />, label: 'Đăng xuất' }], onClick: e => (e.key === 'out' ? logout() : setPwOpen(true)) }}>
                        <div style={{ cursor: 'pointer' }} role="button" aria-label="Tài khoản">{who}</div>
                      </Dropdown>
                    )}
                  </Flex>
                </Flex>
              )}
              {!guest && pwModal}
            </Layout.Header>
            <Layout.Content style={{ padding: mobile ? 12 : 20 }}>
              {isAdm && role !== 'admin' ? (
                <Result status="403" title="Không có quyền vào khu Quản trị"
                  subTitle={'Vai trò hiện tại là ' + RN[role] + '. Khu Quản trị (nguồn, lịch chạy, ngưỡng, người dùng, nhật ký) chỉ dành cho Quản trị P.KTCN.'}
                  extra={<Button type="primary" onClick={() => go('tong-quan')}>Về khu nghiệp vụ</Button>} />
              ) : ALL[route].hist && !historyReady() ? <HistGate key={route} /> : <Page key={route + '/' + (param || '')} />}
            </Layout.Content>
          </Layout>
        </Layout>
  );
}

interface RootProps { onLogout: () => void; onLogin: () => void; guest: boolean }
export default function Root(p: RootProps) {
  return (
    <ConfigProvider locale={viVN}>
      <Shell {...p} />
    </ConfigProvider>
  );
}
