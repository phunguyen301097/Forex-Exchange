# Sổ tay vận hành

## Dựng một môi trường (dev hoặc uat) trên Vercel

1. **CSDL:** tạo một PostgreSQL (đề xuất Neon gói miễn phí qua Vercel Marketplace; mỗi môi trường một nhánh CSDL riêng). Lấy chuỗi kết nối có `sslmode=require`.
2. **Biến môi trường** (Vercel › Project › Settings › Environment Variables, phạm vi *Preview*, chọn đúng nhánh `dev` hoặc `uat`):
   - `DATABASE_URL`: chuỗi kết nối của môi trường đó
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`: tài khoản Quản trị đầu tiên (chỉ dùng khi CSDL chưa có người dùng)
   - `CRON_SECRET`: chuỗi ngẫu nhiên dài (ví dụ `openssl rand -hex 32`)
   - `APP_ENV`: `dev` hoặc `uat`
3. **Tên miền cố định:** Project › Settings › Domains, thêm `forex-exchange-dev.vercel.app` gắn nhánh `dev`, `forex-exchange-uat.vercel.app` gắn nhánh `uat` (tên miền gắn dự án nên không bị chặn bởi Vercel Authentication của bản preview).
4. Đẩy mã lên nhánh; Vercel tự build. Lần gọi API đầu tiên tự chạy migration và tạo dữ liệu danh mục.
5. Đăng nhập bằng `ADMIN_EMAIL`, đổi mật khẩu. Với dev/uat: Quản trị › Dữ liệu lịch sử › Nạp dữ liệu mẫu, hoặc nạp file lịch sử thật.

## Lịch chạy bot

- Có lịch ngoài: gọi `GET https://<miền>/api/cron/tick` với tiêu đề `Authorization: Bearer <CRON_SECRET>` mỗi 30 phút. Lịch GitHub Actions ở `.github/workflows/bot-cron.yml` trên nhánh `main` (GitHub chỉ chạy lịch từ nhánh mặc định), cần secret `CRON_SECRET_DEV`, `CRON_SECRET_UAT`.
- Chưa có lịch ngoài: bot tự chạy khi có người mở ứng dụng nếu lượt trước đã quá chu kỳ trong Tham số hệ thống.
- Chạy tay: Quản trị › Nguồn và bot › Chạy ngay (từng nguồn hoặc tất cả).

## Kiểm tra sức khoẻ

- `GET /api/health` trả `{ ok, db }`, không cần đăng nhập.
- Quản trị › Bảng điều khiển: nguồn lỗi, lượt bot gần nhất, dung lượng CSDL, cảnh báo đang mở.
- Log máy chủ: Vercel › Deployments › Functions › Logs.

### Đo tốc độ

- Mỗi câu trả lời API có tiêu đề `Server-Timing` (xem ở DevTools › Network › chọn yêu cầu › Timing):
  `ready` (kiểm tra CSDL khi hàm khởi động mới), `auth` (đọc phiên đăng nhập), `app` (xử lý), `db` (tổng thời gian chờ CSDL; `n` số câu, `min` câu nhanh nhất ≈ độ trễ mạng hàm ↔ CSDL), `total`, và `cold` khi hàm vừa khởi động.
- Log hàm Vercel có một dòng `[timing] GET rates/today 200 total=… db=… n=… min=…` cho mỗi yêu cầu.
- Câu có tham số tốn 2 lượt đi về CSDL, câu không tham số 1 lượt (thư viện postgres.js khi tắt câu lệnh chuẩn bị sẵn để chạy qua pgbouncer). Viết API mới thì gộp câu, chạy song song các câu độc lập.
- Số kết nối CSDL mỗi phiên bản hàm: biến `DB_POOL_MAX` (mặc định 5).
- Mở ứng dụng chỉ tải tỷ giá `bootYears` năm gần nhất (Quản trị › Tham số hệ thống); phần cũ hơn tải khi mở Biểu đồ, Báo cáo, Dự báo hoặc khi trình duyệt rảnh.

## Sự cố thường gặp

| Hiện tượng | Kiểm tra | Xử lý |
|---|---|---|
| Trang báo "Hệ thống chưa được nối cơ sở dữ liệu" (503) | Thiếu `DATABASE_URL` trên nhánh đó | Đặt biến rồi Redeploy |
| Một nguồn liên tục "Bị chặn" hoặc "Lỗi định dạng" | Quản trị › Nguồn và bot › Cấu hình › Nhật ký chạy | Trang nguồn đổi giao diện: sửa bộ đọc trong `server/modules/sources/infrastructure/rate-readers.tsReaders.js`; trong lúc chờ, chuyên viên nhập tay |
| Bot không chạy đều | Bảng điều khiển › Lượt bot gần nhất | Bật lịch ngoài, kiểm tra `CRON_SECRET` hai phía trùng nhau |
| Quên mật khẩu Quản trị duy nhất | — | Một Quản trị khác đặt lại. Nếu không còn Quản trị nào đăng nhập được: trên CSDL chạy `update app_user set role = 'viewer' where role = 'admin'`, đặt `ADMIN_EMAIL`, `ADMIN_PASSWORD` mới rồi Redeploy để hệ thống tạo Quản trị mới; sau đó trả vai trò cho tài khoản cũ và ghi lại lý do |
| Tài khoản bị khoá do sai mật khẩu | Quản trị › Người dùng (nhãn Đang bị khoá) | Bấm Mở khoá, hoặc chờ hết thời gian khoá |

## Sao lưu

Neon giữ lịch sử để khôi phục theo thời điểm (gói miễn phí giới hạn số ngày). Trước khi đưa lên production nên đặt sao lưu định kỳ `pg_dump` ra kho riêng.

## Đưa bản mới lên

`dev` → (CI xanh, `npm run e2e` đạt) → hợp nhất vào `uat` → người dùng nghiệm thu → hợp nhất vào `main` (chỉ khi victor duyệt). Migration mới chỉ thêm, không sửa file migration đã chạy.
