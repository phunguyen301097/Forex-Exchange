# Hệ thống tỷ giá

Hệ thống tự động lấy, lưu, so sánh và dự báo tỷ giá USD cho 9 thị trường (P.KTCN làm cho P.ĐTTC): bot đọc tỷ giá và tin tức, cơ sở dữ liệu PostgreSQL, đăng nhập và phân quyền ba vai trò, nhật ký thao tác không sửa được.

## Nhánh và môi trường

| Nhánh | Môi trường | Ghi chú |
|---|---|---|
| `main` | Production (forex-exchange-sable.vercel.app) | Hiện là bản mockup giao diện, giữ để tham khảo; chỉ cập nhật khi UAT đạt |
| `uat` | UAT (forex-exchange-uat.vercel.app) | Bản đưa người dùng nghiệm thu |
| `dev` | Dev (forex-exchange-dev.vercel.app) | Bản tích hợp mới nhất |

Quy trình: làm trên nhánh tính năng → `dev` (CI xanh, smoke test đạt) → `uat` (người dùng nghiệm thu theo `docs/uat-test-plan.md`) → `main`.

## Kiến trúc tóm tắt

- **Giao diện:** React 19 + Ant Design 6 + Recharts + TanStack Query, TypeScript, build bằng Vite. Mỗi màn một thư mục trong `src/features/`. Điều hướng bằng hash `#<trang>/<mã thị trường>`.
- **API:** một hàm Node trên Vercel (`api/index.js`), mã TypeScript ở `server/` chia 14 module (modular monolith, Clean/Hexagonal, CQRS nhẹ), nối ở `server/main/container.ts`. Chi tiết: `docs/architecture.md`.
- **CSDL:** PostgreSQL (Neon hoặc bất kỳ Postgres nào qua `DATABASE_URL`); máy cá nhân và kiểm thử dùng PGlite (Postgres chạy trong Node). Lược đồ ở `server/kernel/db/migrations/*.sql`, tự chạy khi khởi động.
- **Bot:** `server/modules/sources` (tỷ giá) và `server/modules/news` (tin tức). Mỗi lượt (`/api/cron/tick`) chỉ đọc những nguồn đã đến giờ, thử lại theo cấu hình từng nguồn, mở cảnh báo nghiệp vụ khi hết lượt thử. Khi chưa có lịch chạy ngoài, bot tự chạy lúc có người mở ứng dụng.
- **Bảo mật:** mật khẩu băm scrypt, cookie phiên HttpOnly (chỉ lưu băm của mã phiên), chống CSRF bằng tiêu đề riêng, khoá tài khoản khi sai nhiều lần, buộc đổi mật khẩu lần đầu, máy chủ kiểm tra quyền trên từng API.

Chi tiết: `docs/architecture.md`. Vận hành: `docs/runbook.md`.

## Chạy trên máy cá nhân

```bash
npm install
cp .env.example .env      # sửa ADMIN_EMAIL, ADMIN_PASSWORD
npm run dev               # API ở :3001 (dữ liệu PGlite trong .data/), giao diện ở :5173
```

Đăng nhập bằng tài khoản trong `.env`, đổi mật khẩu, rồi vào Quản trị › Dữ liệu lịch sử › **Nạp dữ liệu mẫu** để có số liệu thử.

## Kiểm thử

```bash
npm test                  # kiểm thử API trên PGlite
DATABASE_URL=postgres://... npm test   # trên PostgreSQL thật
npm run e2e               # smoke test giao diện bằng Playwright (tự bật API và Vite)
```

CI (`.github/workflows/ci.yml`) chạy build và kiểm thử trên PGlite và PostgreSQL 16 mỗi lần đẩy lên `dev`, `uat`.

## Biến môi trường

| Biến | Bắt buộc | Ý nghĩa |
|---|---|---|
| `DATABASE_URL` hoặc `POSTGRES_URL` | Có (trên Vercel) | Chuỗi kết nối PostgreSQL |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Lần đầu | Tạo tài khoản Quản trị đầu tiên khi CSDL chưa có ai; phải đổi mật khẩu ở lần đăng nhập đầu |
| `CRON_SECRET` | Nên có | Khoá để lịch chạy ngoài gọi `/api/cron/tick` |
| `APP_ENV` | Nên có | `dev`, `uat` hoặc `production`; production không cho nạp dữ liệu mẫu |
| `PGLITE_DIR` | Không | Thư mục dữ liệu PGlite trên máy cá nhân (mặc định `.data/pglite`) |
| `BOT_CONTACT_URL` | Không | Địa chỉ liên hệ ghi trong User-Agent của bot |

Không đưa bí mật vào mã nguồn; đặt trên Vercel (Project › Settings › Environment Variables) theo từng nhánh.
