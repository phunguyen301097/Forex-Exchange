# Kiến trúc hệ thống tỷ giá

## 1. Bối cảnh (C4 mức 1)

- **Người dùng:** Người xem, Chuyên viên P.ĐTTC (nhập tay, kế hoạch, dự báo), Quản trị P.KTCN (cấu hình, người dùng, nhật ký).
- **Hệ thống tỷ giá** đọc tỷ giá từ trang ngân hàng trung ương, ngân hàng thương mại của 9 thị trường, giá tự do từ Binance P2P, tin tức từ GDELT và trang ngân hàng trung ương.
- **Lịch chạy ngoài** (GitHub Actions hoặc dịch vụ cron) gọi `/api/cron/tick` theo chu kỳ.

## 2. Thành phần (C4 mức 2)

```
Trình duyệt (React + antd)
   │  HTTPS, cookie phiên tg_sid
   ▼
Vercel ── trang tĩnh (dist/)
      └─ hàm Node api/index.js ── server/app.js ── routes/{auth,biz,admin,cron}
                                      │
                                      ├─ server/bots/* (đọc nguồn ngoài)
                                      ├─ server/jobs.js (tick, khoá job, tự chốt dự báo)
                                      ▼
                                 PostgreSQL (Neon)
```

Mọi API đi qua một hàm duy nhất để nằm trong giới hạn số hàm của gói Vercel miễn phí. `vercel.json` chuyển `/api/:path*` về `/api/index?p=:path*`.

## 3. Mô hình dữ liệu

| Bảng | Nội dung |
|---|---|
| `app_user`, `user_session` | Người dùng, vai trò, mật khẩu băm scrypt; phiên đăng nhập (chỉ lưu băm SHA-256 của mã phiên) |
| `audit_log` | Nhật ký thao tác; trigger chặn UPDATE và DELETE |
| `setting` | Tham số hệ thống (`params`) và ngưỡng (`thr`) dạng JSON |
| `market`, `source`, `holiday` | Danh mục thị trường (múi giờ, lãi suất, lạm phát), nguồn và cấu hình bot, ngày nghỉ (lặp hằng năm hoặc theo ngày) |
| `rate` | Tỷ giá theo ngày: thị trường, loại (niêm yết / tự do), mua, bán, trung bình, cờ `auto` / `manual` / `history` |
| `rate_tick`, `rate_edit` | Các lần cập nhật trong ngày (dựng nến, chốt phiên); lịch sử sửa số |
| `bot_run`, `bot_result`, `job_lock` | Lượt chạy bot, kết quả từng nguồn, khoá chống chạy chồng |
| `alert` | Cảnh báo nghiệp vụ (thiếu số, biến động lớn), duy nhất theo thị trường, loại, ngày |
| `news_item` | Tin tức, duy nhất theo đường dẫn |
| `plan_version`, `forecast_version`, `forecast_run` | Kế hoạch theo phiên bản, kế hoạch dự báo đã chốt, lịch sử chạy dự báo |
| `parallel_entry`, `import_batch` | Số nhập song song để đối chiếu (ĐX2), các lần nạp dữ liệu lịch sử |

## 4. Quy tắc nghiệp vụ chính

- **QT06:** ngày nguồn không công bố (cuối tuần, ngày lễ nước sở tại) lấy bằng số của ngày công bố gần nhất trước đó, gắn nhãn không niêm yết.
- Bot không ghi đè số do chuyên viên nhập tay hay số lịch sử đã nạp.
- Hết số lần thử của một nguồn thì mở cảnh báo "Chưa có số" cho chuyên viên; lý do kỹ thuật chỉ hiện ở khu Quản trị.
- Nhập tay lệch quá 20% so với ngày có số liền trước phải xác nhận lần hai.
- Đầu mỗi tháng hệ thống tự chốt một phiên bản dự báo từ dữ liệu trong CSDL.

## 5. Quyết định kiến trúc (ADR)

### ADR-01 Một hàm Vercel cho toàn bộ API
- **Bối cảnh:** gói Hobby giới hạn số hàm; API có khoảng 50 điểm cuối.
- **Quyết định:** một hàm `api/index.js`, tự định tuyến trong `server/app.js`.
- **Hệ quả:** khởi động lạnh một lần cho mọi API; dễ chạy cùng mã trên máy cá nhân (`server/dev.js`).

### ADR-02 PostgreSQL, PGlite cho máy cá nhân và kiểm thử
- **Bối cảnh:** cần CSDL quan hệ miễn phí, có ràng buộc và trigger cho nhật ký bất biến.
- **Quyết định:** PostgreSQL (đề xuất Neon gói miễn phí, có nhánh CSDL cho dev và uat); PGlite chạy Postgres trong Node khi không có `DATABASE_URL`.
- **Hệ quả:** cùng một bộ migration SQL; kiểm thử chạy cả hai (CI).

### ADR-03 Tự xây đăng nhập thay vì dịch vụ ngoài
- **Bối cảnh:** chưa có SSO công ty; không muốn thêm tài khoản dịch vụ trả phí.
- **Quyết định:** email và mật khẩu, scrypt, cookie HttpOnly SameSite=Lax, khoá khi sai nhiều lần, mật khẩu tạm buộc đổi.
- **Hệ quả:** khi có SSO, thêm một luồng đăng nhập mới, giữ nguyên bảng người dùng và vai trò.

### ADR-04 Lịch chạy bot: gọi từ ngoài, kèm tự chạy khi có người dùng
- **Bối cảnh:** Vercel Cron chỉ chạy trên production; lịch GitHub Actions chỉ chạy từ nhánh mặc định (main), mà main đang giữ bản mockup.
- **Quyết định:** điểm cuối `/api/cron/tick` có khoá `CRON_SECRET`; khi chưa có lịch ngoài, bootstrap và bảng điện tự gọi tick nếu lượt gần nhất đã cũ. Bản nháp lịch GitHub ở `docs/ops/bot-cron.yml`.
- **Hệ quả:** dev và uat vẫn có số khi có người dùng; muốn đều đặn thì cần bật lịch ngoài (chờ victor duyệt).

### ADR-05 Dự báo chạy trong trình duyệt, chốt trên máy chủ
- **Quyết định:** sáu mô hình chạy trong Web Worker để phản hồi nhanh; bản chốt hằng tháng chạy cùng mã trên máy chủ và lưu vào `forecast_version`.

### ADR-06 Tham số không viết cứng
- **Quyết định:** giờ chốt phiên, chu kỳ bot, số năm dự báo, ngưỡng, lãi suất và lạm phát USD, chính sách mật khẩu lưu ở bảng `setting`, sửa ở Quản trị › Tham số hệ thống; năm, tháng, quý tính từ ngày dữ liệu.

## 6. Bảo mật (rà soát theo OWASP Top 10)

| Hạng mục | Cách xử lý |
|---|---|
| Kiểm soát truy cập | Ma trận quyền ở `server/auth.js`; mỗi route khai báo quyền; giao diện chỉ ẩn nút |
| Mật mã | scrypt có salt; mã phiên ngẫu nhiên 32 byte, chỉ lưu băm; cookie Secure trên HTTPS |
| Chèn mã | Mọi truy vấn dùng tham số; JSON truyền qua `$n::text::jsonb` |
| Thiết kế | Nhật ký bất biến bằng trigger; giữ ít nhất một Quản trị hoạt động |
| Cấu hình | Tiêu đề bảo mật trong `vercel.json`; bí mật chỉ ở biến môi trường |
| Thành phần | `npm audit --omit=dev`: 0 lỗ hổng (15/12/2026) |
| Xác thực | Khoá tài khoản sau N lần sai; đổi mật khẩu đăng xuất các phiên khác |
| Toàn vẹn | Chống CSRF bằng tiêu đề `x-requested-with`; SameSite=Lax |
| Ghi log | Đăng nhập, sửa số, cấu hình, xuất file đều ghi `audit_log` |
| SSRF | Bot chỉ gọi địa chỉ cố định trong mã, không nhận địa chỉ từ người dùng |
