import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { ConfigProvider, theme, Layout, Menu, Segmented, Select, Button, Alert, Result, Flex, Typography, Avatar, Tooltip, Tag, App as AntApp, Badge, Drawer } from 'antd';
import viVN from 'antd/locale/vi_VN';
import {
  DashboardOutlined, FundOutlined, LineChartOutlined, BarChartOutlined, CalendarOutlined, RiseOutlined, BellOutlined,
  DiffOutlined, ApiOutlined, FileTextOutlined, ScheduleOutlined, AlertOutlined, TeamOutlined, FileSearchOutlined, DatabaseOutlined,
  SunOutlined, MoonOutlined, ExperimentOutlined, SettingOutlined, AppstoreOutlined, UserOutlined, LockOutlined, ControlOutlined, ReadOutlined, MenuOutlined,
} from '@ant-design/icons';
import { Ctx, go, MQ, useMedia } from './ui.jsx';
import { Brand, BRAND_RED, BRAND_RED_DARK, APP_NAME } from './brand/Brand.jsx';
import { RN, ME, S, WD } from './data.js';
import { CFG, TODAY, dmy } from './config.js';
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
  { key: 'bieu-do', icon: <LineChartOutlined />, label: 'Biểu đồ', el: ChartPage },
  { key: 'bao-cao', icon: <FileTextOutlined />, label: 'Báo cáo', el: ReportPage },
  { key: 'du-bao', icon: <RiseOutlined />, label: 'Dự báo', el: ForecastPage },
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

function Shell() {
  const [route, param] = useHash();
  const [role, setRole] = useState('cv');
  const [dark, setDark] = useState(initDark);
  // Màn hẹp hơn CFG.ui.menuCollapseMax (laptop 1366, 1440): thu gọn menu trái để bảng điện đủ cột, không phải cuộn ngang. Người dùng vẫn mở lại được.
  const narrow = useMedia(MQ.narrow), mobile = useMedia(MQ.mobile);
  const [collapsed, setCollapsed] = useState(narrow);
  useEffect(() => { setCollapsed(narrow); }, [narrow]);
  useEffect(() => { document.documentElement.classList.toggle('is-mobile', mobile); }, [mobile]);
  const [, setTick] = useState(0);
  const bump = useCallback(() => setTick(t => t + 1), []);
  const isAdm = route.startsWith('qt-');
  const ctx = useMemo(() => ({ role, dark, bump, route, param, mobile }), [role, dark, bump, route, param, mobile]);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  useEffect(() => { window.scrollTo(0, 0); }, [route, param]);
  return (
    <Ctx.Provider value={{ ...ctx, setDark, setRole }}>
      <ConfigProvider theme={{ algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm, token: { colorPrimary: isAdm ? '#722ed1' : '#1677ff', borderRadius: 8 },
        components: isAdm ? undefined : { Menu: { itemSelectedColor: BRAND_RED, itemSelectedBg: 'rgba(238,0,51,.07)', darkItemSelectedBg: 'rgba(255,77,109,.18)', darkItemSelectedColor: '#fff' } } }}>
        <AntApp><Frame collapsed={collapsed} setCollapsed={setCollapsed} /></AntApp>
      </ConfigProvider>
    </Ctx.Provider>
  );
}

function Frame({ collapsed, setCollapsed }) {
  const { role, dark, route, param, setDark, setRole, mobile } = React.useContext(Ctx);
  const { token } = theme.useToken();
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => { setNavOpen(false); }, [route, param]);
  const isAdm = route.startsWith('qt-');
  const items = isAdm ? ADM : BIZ;
  const openAlerts = S.alerts.filter(a => a.open).length;
  const Page = ALL[route].el;
  const darkNav = dark || isAdm;
  const navBg = isAdm ? '#1d1233' : undefined;

  const menuItems = items.map(r => ({
    key: r.key, icon: r.icon,
    label: r.badge && openAlerts ? <Flex justify="space-between" align="center">{r.label}<Badge count={openAlerts} size="small" /></Flex>
      : r.tag ? <Flex justify="space-between" align="center">{r.label}<Tag color="purple" style={{ marginInlineEnd: 0, fontSize: 10, lineHeight: '16px' }}>Thử</Tag></Flex> : r.label,
  }));
  // Một menu, một bộ điều khiển: máy tính đặt ở menu trái và thanh trên, điện thoại đặt trong menu ẩn (Drawer).
  const brand = small => <Brand dark={darkNav} small={small} sub={isAdm ? 'Quản trị' : undefined} />;
  const nav = (
    <Menu mode="inline" theme={darkNav ? 'dark' : 'light'} selectedKeys={[ALL[route].menu || route]} items={menuItems} onClick={e => go(isMktPage(e.key) && isMktPage(route) && param ? e.key + '/' + param : e.key)}
      style={{ borderInlineEnd: 'none', background: navBg }} />
  );
  const area = role === 'admin' ? (
    <Segmented value={isAdm ? 'adm' : 'biz'} onChange={v => go(v === 'adm' ? 'qt-tong-quan' : 'tong-quan')} block={mobile}
      options={[{ value: 'biz', label: 'Nghiệp vụ', icon: <LineChartOutlined /> }, { value: 'adm', label: 'Quản trị', icon: <SettingOutlined /> }]} />
  ) : (
    <Tag icon={<LockOutlined />} variant="filled" style={mobile ? { whiteSpace: 'normal', marginInlineEnd: 0 } : undefined}>Khu Quản trị chỉ dành cho vai trò Quản trị</Tag>
  );
  const dateTxt = <Typography.Text type="secondary">{WD[TODAY.getDay()]}, {dmy(TODAY)}{CFG.asOfIsDemo ? ' (ngày của dữ liệu mẫu)' : ''}</Typography.Text>;
  const roleSel = <Select value={role} onChange={setRole} style={{ width: mobile ? '100%' : 210 }} options={Object.entries(RN).map(([value, label]) => ({ value, label: 'Vai trò: ' + label }))} />;
  const themeBtn = (
    <Tooltip title={dark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'}>
      <Button icon={dark ? <SunOutlined /> : <MoonOutlined />} onClick={() => setDark(!dark)} aria-label={dark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'} />
    </Tooltip>
  );
  const who = (
    <Flex align="center" gap={8}>
      <Avatar style={{ background: isAdm ? '#722ed1' : '#1677ff' }} icon={<UserOutlined />} />
      <div style={{ lineHeight: 1.2 }}>
        <div style={{ fontWeight: 600 }}>{ME[role]}</div>
        <div style={{ fontSize: 12, color: darkNav && mobile ? 'rgba(255,255,255,.65)' : token.colorTextSecondary }}>{RN[role]}</div>
      </div>
    </Flex>
  );
  const headerStyle = { background: token.colorBgContainer, borderTop: '2px solid ' + (dark ? BRAND_RED_DARK : BRAND_RED), padding: mobile ? '0 12px' : '0 20px', borderBottom: '1px solid ' + token.colorBorderSecondary, position: 'sticky', top: 0, zIndex: 10, height: 'auto', lineHeight: 'normal', paddingBlock: mobile ? 8 : 10 };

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
                {who}
                {roleSel}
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
                      <div style={{ fontSize: 12, color: token.colorTextSecondary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{isAdm ? 'Quản trị' : 'Nghiệp vụ'} · {dmy(TODAY)}</div>
                    </div>
                  </Flex>
                  <Flex align="center" gap={6}>
                    {themeBtn}
                    <Avatar style={{ background: isAdm ? '#722ed1' : '#1677ff', cursor: 'pointer' }} icon={<UserOutlined />} onClick={() => setNavOpen(true)} />
                  </Flex>
                </Flex>
              ) : (
                <Flex justify="space-between" align="center" wrap gap={12}>
                  <Flex align="center" gap={12} wrap>
                    {area}
                    {dateTxt}
                  </Flex>
                  <Flex align="center" gap={10} wrap>
                    {roleSel}
                    {themeBtn}
                    {who}
                  </Flex>
                </Flex>
              )}
            </Layout.Header>
            <Layout.Content style={{ padding: mobile ? 12 : 20 }}>
              <Alert type="info" showIcon closable style={{ marginBottom: 16 }}
                title="Bản demo dùng dữ liệu mẫu giả lập; riêng Bảng điện ở chế độ Số thật lấy số từ nguồn công khai. Đổi vai trò ở góc trên (điện thoại: trong menu) để xem quyền khác nhau; khu Quản trị chỉ mở cho vai trò Quản trị." />
              {isAdm && role !== 'admin' ? (
                <Result status="403" title="Không có quyền vào khu Quản trị"
                  subTitle={'Vai trò hiện tại là ' + RN[role] + '. Khu Quản trị (nguồn, lịch chạy, ngưỡng, người dùng, nhật ký) chỉ dành cho Quản trị P.KTCN.'}
                  extra={<Flex gap={8} justify="center" wrap><Button type="primary" onClick={() => go('tong-quan')}>Về khu nghiệp vụ</Button><Button onClick={() => setRole('admin')}>Đổi sang vai trò Quản trị</Button></Flex>} />
              ) : <Page key={route + '/' + (param || '')} />}
            </Layout.Content>
          </Layout>
        </Layout>
  );
}

export default function Root() {
  return (
    <ConfigProvider locale={viVN}>
      <Shell />
    </ConfigProvider>
  );
}
