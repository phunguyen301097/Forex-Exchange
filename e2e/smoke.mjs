// Kiểm tra nhanh giao diện (smoke test) trên máy cá nhân: tự bật API (PGlite trong bộ nhớ) và Vite,
// đăng nhập Quản trị, nạp dữ liệu mẫu, mở mọi màn, rồi đăng nhập Chuyên viên để nhập tay và ban hành kế hoạch.
// Chạy: npm run e2e   (cần Playwright và Chromium: npm i -D playwright && npx playwright install chromium)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const OUT = process.env.E2E_OUT || 'test-results/e2e';
const API_PORT = 3101, WEB_PORT = 5199, B = `http://localhost:${WEB_PORT}/`;
const ADMIN = { email: 'admin@e2e.local', pw: 'E2e-Admin-Pass-1', pw2: 'E2e-Admin-Pass-2' };
mkdirSync(OUT, { recursive: true });

let chromium;
try { ({ chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'))); } catch { console.error('Chưa có Playwright: npm i -D playwright && npx playwright install chromium'); process.exit(2); }

const kids = [];
const run = (cmd, args, env) => { const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); kids.push(p); return p; };
const waitFor = async (url, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if ((await fetch(url)).status < 500) return; } catch { /* chưa lên */ } await new Promise(r => setTimeout(r, 300)); } throw new Error('Không bật được ' + url); };
const stop = () => kids.forEach(k => k.kill());
process.on('exit', stop);

run('node', ['--import', 'tsx', 'server/dev.ts'], { API_PORT: String(API_PORT), PGLITE_DIR: 'memory', ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.pw, APP_ENV: 'e2e' });
run('npx', ['vite', '--port', String(WEB_PORT), '--strictPort'], { API_PORT: String(API_PORT) });
await waitFor(`http://localhost:${API_PORT}/api/health`);
await waitFor(B);

const errs = [];
const br = await chromium.launch();
const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
const pg = await ctx.newPage();
pg.on('pageerror', e => errs.push(`[lỗi trang ${pg.url()}] ${e.message}`));
const wait = ms => pg.waitForTimeout(ms);
const login = async (email, pw) => { await pg.goto(B); await pg.getByLabel(/email/i).fill(email); await pg.getByLabel(/mật khẩu/i).first().fill(pw); await pg.getByRole('button', { name: /đăng nhập/i }).click(); await wait(1500); };
const changePw = async (oldPw, newPw) => {
  const pw = pg.locator('input[type=password]'); const n = await pw.count();
  if (n < 2) return;
  for (let i = 0; i < n; i++) await pw.nth(i).fill(i === 0 && n === 3 ? oldPw : newPw);
  await pg.getByRole('button', { name: /đổi mật khẩu|lưu|xác nhận/i }).first().click(); await wait(2500);
};
const step = async (name, fn) => { try { await fn(); console.log('✓', name); } catch (e) { errs.push(`[${name}] ${e.message.split('\n')[0]}`); console.log('✗', name); await pg.screenshot({ path: `${OUT}/loi-${name.replace(/\W+/g, '-')}.png` }).catch(() => {}); } };

await step('Quản trị đăng nhập và đổi mật khẩu lần đầu', async () => { await login(ADMIN.email, ADMIN.pw); await changePw(ADMIN.pw, ADMIN.pw2); await pg.getByRole('heading', { name: 'Tổng quan', level: 3 }).waitFor({ timeout: 10000 }); });
await step('Nạp dữ liệu mẫu', async () => {
  await pg.goto(B + '#qt-du-lieu'); await wait(1500);
  await pg.getByRole('button', { name: 'Nạp dữ liệu mẫu' }).click(); await pg.getByRole('button', { name: 'Nạp', exact: true }).click();
  await pg.locator('.ant-message-notice', { hasText: 'Đã nạp' }).waitFor({ timeout: 120000 });
  await pg.reload(); await wait(2500);
});
for (const r of ['tong-quan', 'bang-dien', 'bieu-do/la', 'bao-cao/vn', 'du-bao/vn', 'tin-tuc', 'so-sanh', 'ke-hoach', 'canh-bao', 'doi-chieu',
  'qt-tong-quan', 'qt-nguon', 'qt-nguon/kiem-tra', 'qt-nguon/tin-tuc', 'qt-lich', 'qt-nguong', 'qt-tham-so', 'qt-nguoi-dung', 'qt-nhat-ky', 'qt-du-lieu', 'qt-du-lieu/du-lieu', 'qt-du-lieu/lan-nap', 'qt-du-lieu/thung-rac']) {
  await step('Mở #' + r, async () => {
    await pg.goto(B + '#' + r); await wait(r.startsWith('du-bao') || r === 'so-sanh' || r === 'ke-hoach' ? 5000 : 1500);
    const bad = await pg.locator('.ant-result-error, .ant-alert-error').allInnerTexts();
    if (bad.length) throw new Error(bad.join(' | ').slice(0, 300));
    await pg.screenshot({ path: `${OUT}/${r.replace(/\//g, '_')}.png` });
  });
}
await step('Quản trị sửa một dòng số, xoá vào thùng rác rồi khôi phục', async () => {
  await pg.goto(B + '#qt-du-lieu/du-lieu'); await wait(2000);
  const row = () => pg.locator('.ant-table-tbody tr.ant-table-row').first();
  await row().getByRole('button', { name: 'Sửa' }).click();
  await pg.getByRole('dialog').getByLabel('Lý do').fill('Kiểm thử e2e sửa số'); await pg.getByRole('dialog').getByRole('button', { name: 'Lưu' }).click();
  await pg.locator('.ant-message-notice', { hasText: 'Đã sửa số' }).waitFor({ timeout: 10000 });
  await row().locator('input[type=checkbox]').check();
  await pg.getByRole('button', { name: /Xoá 1 dòng đã chọn/ }).click();
  await pg.getByRole('dialog').getByLabel('Lý do').fill('Kiểm thử e2e xoá'); await pg.getByRole('dialog').getByRole('button', { name: 'Xoá' }).click();
  await pg.locator('.ant-message-notice', { hasText: 'vào thùng rác' }).waitFor({ timeout: 10000 });
  await pg.goto(B + '#qt-du-lieu/thung-rac'); await wait(2000);
  await pg.locator('.ant-table-tbody tr.ant-table-row').first().locator('input[type=checkbox]').check();
  await pg.getByRole('button', { name: /Khôi phục 1 dòng/ }).click();
  await pg.locator('.ant-message-notice', { hasText: 'Đã khôi phục 1 dòng' }).waitFor({ timeout: 10000 });
});
let cv = null;
await step('Quản trị thêm Chuyên viên', async () => {
  await pg.goto(B + '#qt-nguoi-dung'); await wait(1500);
  await pg.getByRole('button', { name: 'Thêm người dùng' }).click();
  const d = pg.locator('.ant-modal').last();
  cv = { email: `cv${Date.now()}@e2e.local` };
  await d.getByLabel('Họ tên').fill('Chuyên viên E2E'); await d.getByLabel('Email công ty').fill(cv.email); await d.getByLabel('Đơn vị').fill('P.ĐTTC');
  await d.locator('.ant-select').click(); await pg.locator('.ant-select-item-option', { hasText: 'Chuyên viên P.ĐTTC' }).click();
  await d.getByRole('button', { name: 'Thêm' }).click(); await wait(1500);
  cv.temp = (await pg.locator('.ant-modal code').first().innerText()).trim();
});
await step('Chuyên viên đăng nhập, đổi mật khẩu', async () => { await ctx.clearCookies(); await login(cv.email, cv.temp); await changePw(cv.temp, 'E2e-Cv-Pass-1'); await pg.getByRole('heading', { name: 'Tổng quan', level: 3 }).waitFor({ timeout: 10000 }); });
await step('Nhập tay tỷ giá niêm yết', async () => {
  await pg.goto(B + '#canh-bao'); await wait(1500);
  await pg.locator('tr', { hasText: 'Việt Nam · niêm yết' }).getByRole('button').click();
  const m = pg.locator('.ant-modal').last(); await m.locator('textarea').fill('Kiểm thử tự động'); await m.getByRole('button', { name: 'Lưu' }).click();
  await pg.locator('.ant-message-notice', { hasText: 'Đã lưu' }).waitFor({ timeout: 10000 });
});
await step('Số lệch lớn phải hỏi xác nhận', async () => {
  await pg.locator('tr', { hasText: 'Peru · niêm yết' }).getByRole('button').click();
  const m = pg.locator('.ant-modal').last(); await m.getByLabel('Mua').fill('9'); await m.getByLabel('Bán').fill('9.1'); await m.locator('textarea').fill('Kiểm thử số lệch lớn');
  await m.getByRole('button', { name: 'Lưu' }).click();
  await pg.getByRole('button', { name: 'Đúng, lưu số này' }).click();
  await pg.locator('.ant-message-notice', { hasText: 'Đã lưu' }).waitFor({ timeout: 10000 });
});
await step('Ban hành kế hoạch điều chỉnh', async () => {
  await pg.goto(B + '#ke-hoach'); await wait(3000);
  await pg.getByRole('button', { name: 'Tạo phiên bản mới' }).click(); await wait(400);
  const m = pg.locator('.ant-modal').last(); await m.locator('textarea').fill('Kiểm thử tự động'); await m.getByLabel(/^Điều chỉnh so với bản đang áp dụng/).fill('1');
  await m.getByRole('button', { name: 'Ban hành' }).click();
  await pg.locator('.ant-message-notice', { hasText: 'Đã ban hành' }).waitFor({ timeout: 10000 });
});
await step('Chuyên viên không vào được khu Quản trị', async () => { await pg.goto(B + '#qt-nguoi-dung'); await pg.getByText('Không có quyền vào khu Quản trị').waitFor({ timeout: 5000 }); });

await br.close(); stop();
console.log(errs.length ? '\nLỗi:\n' + errs.join('\n') : `\nKhông có lỗi. Ảnh chụp ở ${OUT}/`);
process.exit(errs.length ? 1 : 0);
