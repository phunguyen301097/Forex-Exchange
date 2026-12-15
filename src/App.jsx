import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { ConfigProvider, theme, Layout, Menu, Segmented, Button, Result, Flex, Typography, Avatar, Tooltip, Tag, App as AntApp, Badge, Dropdown, Modal, Spin } from 'antd';
import viVN from 'antd/locale/vi_VN';
import {
  DashboardOutlined, FundOutlined, LineChartOutlined, BarChartOutlined, CalendarOutlined, RiseOutlined, BellOutlined,
  DiffOutlined, ApiOutlined, FileTextOutlined, ScheduleOutlined, AlertOutlined, TeamOutlined, FileSearchOutlined, DatabaseOutlined,
  SunOutlined, MoonOutlined, SettingOutlined, AppstoreOutlined, UserOutlined, LockOutlined, ControlOutlined, ReadOutlined, LogoutOutlined, KeyOutlined,
} from '@ant-design/icons';
import { Ctx, go } from './ui.jsx';
import { RN, S, WD, refresh, historyReady, loadHistory, onHistory } from './data.js';
import { CFG, TODAY, dmy } from './config.js';
import { post } from './api.js';
import { resetFc } from './fcStore.js';
import { ChangePasswordForm } from './pages/login.jsx';
import { Overview, Compare, Plan, Alerts, Recon } from './pages/biz.jsx';
import ChartPage from './pages/chart.jsx';
import { ReportPage, ForecastPage } from './pages/mpages.jsx';
import { isMktPage } from './pages/mhead.jsx';
import Board from './pages/board.jsx';
import NewsPage from './pages/news.jsx';
import { AdminDash, Sources, Schedule, Thresholds, Params, Users, Audit, History } from './pages/admin.jsx';

const BIZ = [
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
  const { param } = React.useContext(Ctx);
  useEffect(() => { window.location.replace('#bieu-do/' + (param || 'vn')); }, [param]);
  return null;
}
// Màn kiểm tra nguồn đã chuyển vào Quản trị › Nguồn và bot; link cũ chuyển hướng tới đó.
function ToLiveCheck() { useEffect(() => { window.location.replace('#qt-nguon/kiem-tra'); }, []); return null; }
const HIDDEN = { 'thi-truong': { key: 'thi-truong', el: OldMarket, menu: 'bieu-do' }, 'nguon-that': { key: 'nguon-that', el: ToLiveCheck, menu: 'qt-nguon' } };
const ADM = [
  { key: 'qt-tong-quan', icon: <AppstoreOutlined />, label: 'Bảng điều khiển', el: AdminDash },
  { key: 'qt-nguon', icon: <ApiOutlined />, label: 'Nguồn và bot', el: Sources },
  { key: 'qt-lich', icon: <ScheduleOutlined />, label: 'Lịch chạy và ngày nghỉ', el: Schedule },
  { key: 'qt-nguong', icon: <AlertOutlined />, label: 'Ngưỡng cảnh báo', el: Thresholds },
  { key: 'qt-tham-so', icon: <ControlOutlined />, label: 'Tham số hệ thống', el: Params },
  { key: 'qt-nguoi-dung', icon: <TeamOutlined />, label: 'Người dùng và quyền', el: Users },
  { key: 'qt-nhat-ky', icon: <FileSearchOutlined />, label: 'Nhật ký thao tác', el: Audit },
  { key: 'qt-du-lieu', icon: <DatabaseOutlined />, label: 'Dữ liệu lịch sử', el: History },
];
const ALL = { ...Object.fromEntries([...BIZ, ...ADM].map(r => [r.key, r])), ...HIDDEN };

// đường dẫn dạng #trang hoặc #trang/tham-so, ví dụ #bieu-do/vn
function useHash() {
  const get = () => { const [h, p] = window.location.hash.slice(1).split('/'); return ALL[h] ? [h, p || null] : ['tong-quan', null]; };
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
  const [err, setErr] = useState(null);
  const load = useCallback(() => { setErr(null); loadHistory().catch(e => setErr(e.message)); }, []);
  useEffect(load, [load]);
  return err ? <Result status="warning" title="Chưa tải được dữ liệu lịch sử" subTitle={err} extra={<Button onClick={load}>Thử lại</Button>} />
    : <Flex vertical align="center" justify="center" gap={12} style={{ minHeight: 320 }}><Spin size="large" /><Typography.Text type="secondary">Đang tải dữ liệu lịch sử…</Typography.Text></Flex>;
}

function Shell({ onLogout }) {
  const [route, param] = useHash();
  const role = S.me.role;
  const [dark, setDark] = useState(initDark);
  const [collapsed, setCollapsed] = useState(false);
  const [, setTick] = useState(0);
  const bump = useCallback(() => setTick(t => t + 1), []);
  // tải lại dữ liệu từ máy chủ sau thao tác ghi rồi vẽ lại
  const reload = useCallback(async () => { await refresh(); resetFc(); setTick(t => t + 1); }, []);
  // lịch sử tỷ giá cũ tải xong: tính lại dự báo và vẽ lại
  useEffect(() => onHistory(() => { resetFc(); setTick(t => t + 1); }), []);
  const isAdm = route.startsWith('qt-');
  const ctx = useMemo(() => ({ role, me: S.me, dark, bump, reload, route, param, onLogout }), [role, dark, bump, reload, route, param, onLogout]);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  useEffect(() => { window.scrollTo(0, 0); }, [route, param]);
  return (
    <Ctx.Provider value={{ ...ctx, setDark }}>
      <ConfigProvider theme={{ algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm, token: { colorPrimary: isAdm ? '#722ed1' : '#1677ff', borderRadius: 8 } }}>
        <AntApp><Frame collapsed={collapsed} setCollapsed={setCollapsed} /></AntApp>
      </ConfigProvider>
    </Ctx.Provider>
  );
}

function Frame({ collapsed, setCollapsed }) {
  const { role, me, dark, route, param, setDark, onLogout } = React.useContext(Ctx);
  const [pwOpen, setPwOpen] = useState(false);
  const logout = async () => { try { await post('auth/logout'); } finally { window.location.hash = ''; onLogout(); } };
  const { token } = theme.useToken();
  const isAdm = route.startsWith('qt-');
  const items = isAdm ? ADM : BIZ;
  const openAlerts = S.alerts.filter(a => a.open).length;
  const Page = ALL[route].el;

  const menuItems = items.map(r => ({
    key: r.key, icon: r.icon,
    label: r.badge && openAlerts ? <Flex justify="space-between" align="center">{r.label}<Badge count={openAlerts} size="small" /></Flex>
      : r.tag ? <Flex justify="space-between" align="center">{r.label}<Tag color="purple" style={{ marginInlineEnd: 0, fontSize: 10, lineHeight: '16px' }}>Thử</Tag></Flex> : r.label,
  }));

  return (
        <Layout style={{ minHeight: '100vh' }}>
          <Layout.Sider collapsible collapsed={collapsed} onCollapse={setCollapsed} width={244} breakpoint="lg" theme={dark || isAdm ? 'dark' : 'light'}
            style={{ borderRight: dark || isAdm ? 'none' : '1px solid ' + token.colorBorderSecondary, background: isAdm ? '#1d1233' : undefined }}>
            <div style={{ padding: collapsed ? '18px 8px' : '18px 20px', color: dark || isAdm ? '#fff' : token.colorText }}>
              <div style={{ fontWeight: 700, fontSize: collapsed ? 13 : 17 }}>{collapsed ? 'TG' : 'Hệ thống tỷ giá'}</div>
              {!collapsed && <div style={{ fontSize: 12, opacity: .65 }}>{isAdm ? 'Khu Quản trị · P.KTCN' : 'Khu nghiệp vụ · P.ĐTTC'}</div>}
            </div>
            <Menu mode="inline" theme={dark || isAdm ? 'dark' : 'light'} selectedKeys={[ALL[route].menu || route]} items={menuItems} onClick={e => go(isMktPage(e.key) && isMktPage(route) && param ? e.key + '/' + param : e.key)}
              style={{ borderInlineEnd: 'none', background: isAdm ? '#1d1233' : undefined }} />
          </Layout.Sider>
          <Layout>
            <Layout.Header style={{ background: token.colorBgContainer, padding: '0 20px', borderBottom: '1px solid ' + token.colorBorderSecondary, position: 'sticky', top: 0, zIndex: 10, height: 'auto', lineHeight: 'normal', paddingBlock: 10 }}>
              <Flex justify="space-between" align="center" wrap gap={12}>
                <Flex align="center" gap={12} wrap>
                  {role === 'admin' ? (
                    <Segmented value={isAdm ? 'adm' : 'biz'} onChange={v => go(v === 'adm' ? 'qt-tong-quan' : 'tong-quan')}
                      options={[{ value: 'biz', label: 'Nghiệp vụ', icon: <LineChartOutlined /> }, { value: 'adm', label: 'Quản trị', icon: <SettingOutlined /> }]} />
                  ) : (
                    <Tag icon={<LockOutlined />} variant="filled">Khu Quản trị chỉ dành cho vai trò Quản trị</Tag>
                  )}
                  <Typography.Text type="secondary">{WD[TODAY.getDay()]}, {dmy(TODAY)}{CFG.isPast ? ' (đang xem lại ngày cũ)' : ''}</Typography.Text>
                  {S.env && S.env !== 'production' && <Tooltip title="Môi trường thử, số liệu có thể là dữ liệu mẫu"><Tag color={S.env === 'uat' ? 'gold' : 'cyan'}>{S.env.toUpperCase()}</Tag></Tooltip>}
                </Flex>
                <Flex align="center" gap={10} wrap>
                  <Tooltip title={dark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'}>
                    <Button icon={dark ? <SunOutlined /> : <MoonOutlined />} onClick={() => setDark(!dark)} />
                  </Tooltip>
                  <Dropdown trigger={['click']} menu={{ items: [{ key: 'pw', icon: <KeyOutlined />, label: 'Đổi mật khẩu' }, { key: 'out', icon: <LogoutOutlined />, label: 'Đăng xuất' }], onClick: e => (e.key === 'out' ? logout() : setPwOpen(true)) }}>
                    <Flex align="center" gap={8} style={{ cursor: 'pointer' }} role="button" aria-label="Tài khoản">
                      <Avatar style={{ background: isAdm ? '#722ed1' : '#1677ff' }} icon={<UserOutlined />} />
                      <div style={{ lineHeight: 1.2 }}>
                        <div style={{ fontWeight: 600 }}>{me.name}</div>
                        <div style={{ fontSize: 12, color: token.colorTextSecondary }}>{RN[role]}</div>
                      </div>
                    </Flex>
                  </Dropdown>
                  <Modal open={pwOpen} onCancel={() => setPwOpen(false)} footer={null} title="Đổi mật khẩu" destroyOnHidden>
                    <ChangePasswordForm onDone={() => { setPwOpen(false); }} onCancel={() => setPwOpen(false)} />
                  </Modal>
                </Flex>
              </Flex>
            </Layout.Header>
            <Layout.Content style={{ padding: 20 }}>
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

export default function Root({ onLogout }) {
  return (
    <ConfigProvider locale={viVN}>
      <Shell onLogout={onLogout} />
    </ConfigProvider>
  );
}
