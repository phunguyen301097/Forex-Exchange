# Hệ thống tỷ giá – bản demo giao diện

Bản demo bấm thử được của hệ thống tự động lấy, so sánh và dự báo tỷ giá USD cho 9 thị trường (P.KTCN làm cho P.ĐTTC). Toàn bộ số liệu là **dữ liệu mẫu giả lập**, không phải tỷ giá thật; các ngưỡng, giờ chạy và lịch nghỉ là giả định chờ P.ĐTTC chốt.

## Stack

| Thành phần | Phiên bản |
|---|---|
| React | 19.3.1 |
| Ant Design | 6.7.3 (kèm @ant-design/icons 6.3.4) |
| Recharts | 3.11.3 |
| dayjs | 1.11.23 |
| Vite | 8.4.2 |

## Chạy thử

```bash
npm install
npx vite          # chạy dev
npm run build     # build ra thư mục dist (đường dẫn tương đối, mở được như trang tĩnh)
```

## Cấu trúc

- `src/data.js`: dữ liệu mẫu (9 thị trường, lịch sử từ 01/01/2016, kế hoạch, dự báo, cảnh báo, người dùng).
- `src/App.jsx`: khung app, điều hướng bằng hash, đổi vai trò, chặn quyền vào khu Quản trị.
- `src/pages/biz.jsx`, `src/pages/board.jsx`: khu nghiệp vụ.
- `src/pages/admin.jsx`: khu Quản trị.

## Màn hình

**Khu nghiệp vụ (P.ĐTTC, người xem):** Tổng quan · Bảng điện tỷ giá (trực tiếp và phát lại) · Biểu đồ và báo cáo · So sánh kế hoạch · Tỷ giá kế hoạch · Dự báo · Cảnh báo và nhập tay · Đối chiếu chạy song song.

**Khu Quản trị (chỉ vai trò Quản trị P.KTCN):** Bảng điều khiển · Nguồn và bot · Lịch chạy và ngày nghỉ · Ngưỡng cảnh báo · Người dùng và quyền · Nhật ký thao tác · Dữ liệu lịch sử.

Ba vai trò: Người xem, Chuyên viên P.ĐTTC, Quản trị P.KTCN. Quản trị xem được khu nghiệp vụ nhưng không sửa số liệu.
