# Nối Neon cho dev và uat

Mục tiêu: một project Neon (gói miễn phí), hai nhánh dữ liệu cố định `dev` và `uat`, mỗi nhánh Git của Vercel dùng đúng nhánh dữ liệu của nó. Production (`main`) không đụng tới.

Mã đã sẵn sàng: lần gọi API đầu tiên sau khi có `DATABASE_URL` sẽ tự tạo bảng (migration), nạp danh mục 9 thị trường, 13 nguồn, ngày nghỉ, tham số mặc định và tạo Quản trị đầu tiên. Nhiều hàm khởi động cùng lúc vẫn chỉ chạy một lần (có khoá trong CSDL). Hàm API chạy ở vùng Singapore (`sin1`, đặt trong `vercel.json`) để gần CSDL.

## 1. Cài Neon (bạn tự bấm, vì mở tài khoản và chấp nhận điều khoản)

1. Vercel › dự án **forex-exchange** › **Storage** › **Create Database** › **Neon**.
2. Chọn gói **Free**, vùng **Singapore (aws-ap-southeast-1)**.
3. Ở bước nối vào dự án, chỉ tích **Preview** (bỏ **Production** để không đổi gì trên `main`; **Development** tuỳ chọn).
4. Nếu có tuỳ chọn tạo nhánh CSDL cho từng bản preview, **tắt** đi: dev và uat cần dữ liệu cố định, không tạo mới mỗi lần đẩy mã.

Neon sẽ tự thêm một loạt biến (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `POSTGRES_URL`…) cho Preview, trỏ vào nhánh `main` của Neon. Bước 3 dưới đây ghi đè `DATABASE_URL` riêng cho `dev` và `uat`.

## 2. Tạo hai nhánh dữ liệu trong Neon

Vercel › Storage › (CSDL vừa tạo) › **Open in Neon** › **Branches** › **New branch**:

- Tên `dev`, tách từ `main`.
- Tên `uat`, tách từ `main`.

Mỗi nhánh: bấm **Connect**, bật **Connection pooling**, sao chép chuỗi kết nối (máy chủ có chữ `-pooler`, cuối chuỗi có `sslmode=require`).

## 3. Biến môi trường bạn cần tự nhập

Vercel › forex-exchange › Settings › Environment Variables. Mỗi dòng: chọn môi trường **Preview**, rồi chọn đúng **nhánh Git** (`dev` hoặc `uat`). Biến gắn nhánh sẽ thắng biến Preview chung do Neon thêm.

| Biến | Nhánh `dev` | Nhánh `uat` |
|---|---|---|
| `DATABASE_URL` | chuỗi kết nối (pooled) của nhánh Neon `dev` | chuỗi kết nối (pooled) của nhánh Neon `uat` |
| `ADMIN_EMAIL` | email Quản trị đầu tiên | email Quản trị đầu tiên |
| `ADMIN_PASSWORD` | mật khẩu tạm, từ 10 ký tự | mật khẩu tạm khác, từ 10 ký tự |
| `CRON_SECRET` | chuỗi ngẫu nhiên dài (`openssl rand -hex 32`) | một chuỗi khác |
| `APP_ENV` | `dev` | `uat` |

Đánh dấu `DATABASE_URL`, `ADMIN_PASSWORD`, `CRON_SECRET` là **Sensitive**. `ADMIN_*` chỉ dùng khi CSDL chưa có Quản trị nào; đăng nhập lần đầu hệ thống bắt đổi mật khẩu.

## 4. Áp dụng

Vercel › Deployments › bản mới nhất của nhánh `dev` › **Redeploy** (biến mới chỉ có hiệu lực với bản build mới). Làm tương tự với `uat` khi muốn mở UAT.

## 5. Kiểm tra

- Mở địa chỉ của nhánh dev, đăng nhập bằng `ADMIN_EMAIL` / `ADMIN_PASSWORD`, đổi mật khẩu.
- Quản trị › Bảng điều khiển: mục Cơ sở dữ liệu ghi PostgreSQL; Bảng điều khiển có 13 nguồn.
- Dev và uat: Quản trị › Dữ liệu lịch sử › Nạp dữ liệu mẫu (hoặc nạp file lịch sử thật).

## Ghi chú

- Các nhánh preview khác (ví dụ `claude/...`) dùng biến Preview chung, tức nhánh `main` của Neon. Không dùng nhánh đó cho dữ liệu cần giữ.
- Gói miễn phí của Neon tự ngủ khi không có truy cập; lần mở đầu sau khi ngủ có thể chậm vài giây.
