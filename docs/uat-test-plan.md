# Kế hoạch kiểm thử nghiệm thu (UAT)

**Môi trường:** forex-exchange-uat.vercel.app (nhánh `uat`). **Người kiểm thử:** P.ĐTTC (Người xem, Chuyên viên), P.KTCN (Quản trị). **Dữ liệu:** dữ liệu mẫu hoặc file lịch sử thật do P.ĐTTC cung cấp.

Ghi kết quả từng ca: Đạt / Không đạt (kèm ảnh chụp, bước tái hiện).

## A. Đăng nhập và phân quyền (TN15)

| Mã | Vai trò | Bước | Kết quả mong đợi |
|---|---|---|---|
| A1 | Quản trị | Đăng nhập bằng tài khoản được cấp lần đầu | Bắt đổi mật khẩu; mật khẩu ngắn hơn quy định bị từ chối |
| A2 | Quản trị | Thêm người dùng Chuyên viên | Hiện mật khẩu tạm một lần; nhật ký ghi "Thêm người dùng" |
| A3 | Bất kỳ | Nhập sai mật khẩu quá số lần quy định | Tài khoản bị khoá tạm; Quản trị thấy nhãn "Đang bị khoá" và mở khoá được |
| A4 | Người xem | Mở Cảnh báo và nhập tay, Tỷ giá kế hoạch | Thấy số; nút Nhập, Tạo phiên bản bị khoá |
| A5 | Chuyên viên | Mở `#qt-nguoi-dung` | Báo không có quyền vào khu Quản trị |
| A6 | Quản trị | Đổi vai trò hoặc khoá tài khoản một người đang đăng nhập | Người đó bị đăng xuất |
| A7 | Quản trị | Khoá chính mình khi là Quản trị duy nhất | Bị từ chối |
| A8 | Quản trị | Nhập tay một số, tạo phiên bản kế hoạch | Làm được như Chuyên viên (Quản trị là quyền cao nhất) |
| A9 | Chuyên viên | Mở `#qt-du-lieu/du-lieu` | Báo không có quyền; Chuyên viên chỉ thêm số qua nhập tay, không xoá |

## B. Tỷ giá và bảng điện (TN01–TN04, QT06)

| Mã | Bước | Kết quả mong đợi |
|---|---|---|
| B1 | Mở Bảng điện, chuyển giữa các phiên | Số theo giờ chốt phiên của nước sở tại; giờ quy đổi giờ VN đúng |
| B2 | Xem thị trường chưa công bố số hôm nay | Nhãn "Chờ công bố", giữ số ngày trước (mờ), không tính +/− |
| B3 | Xem ngày lễ của một nước (thêm ngày nghỉ ở Quản trị) | Nhãn "Không niêm yết", số bằng ngày công bố gần nhất |
| B4 | Mở Biểu đồ, Báo cáo cho từng thị trường | Đường dẫn ghi mã thị trường (`#bieu-do/la`); số khớp Bảng điện |
| B5 | Xuất Excel báo cáo | File mở được, số khớp màn hình; nhật ký ghi "Xuất file" |
| B6 | Người dùng nghiệp vụ | Không thấy mã lỗi, tên bot hay thông tin kỹ thuật ở bất kỳ màn nghiệp vụ nào |

## C. Nhập tay và cảnh báo (TN13, ĐX1)

| Mã | Bước | Kết quả mong đợi |
|---|---|---|
| C1 | Chuyên viên nhập tỷ giá cho thị trường "Chưa có số" | Lưu được; cảnh báo liên quan tự đóng; lịch sử sửa số có người, số cũ, số mới, lý do |
| C2 | Nhập số lệch hơn 20% so với ngày trước | Hỏi xác nhận; huỷ thì không lưu |
| C3 | Nhập giá bán thấp hơn giá mua | Bị từ chối |
| C4 | Bot đọc lại nguồn sau khi đã nhập tay, nguồn chưa đổi số (hoặc giờ công bố trước lúc nhập) | Số nhập tay giữ nguyên |
| C4b | Sau khi nhập tay, nguồn ra số mới (giờ công bố sau lúc nhập, hoặc số khác số bot đọc trước đó) | Bảng điện hiện số mới của bot; nến trong ngày khớp; Nhật ký có dòng "Bot thay số nhập tay" |
| C5 | Đóng cảnh báo bằng tay | Chuyển sang "Đã đóng" |

## D. Kế hoạch, so sánh, dự báo (TN05–TN12)

| Mã | Bước | Kết quả mong đợi |
|---|---|---|
| D1 | Tạo phiên bản kế hoạch, lưu nháp rồi ban hành | Phiên bản mới có ngày hiệu lực; số cũ giữ để đối chiếu |
| D2 | Lập kế hoạch năm sau | Chọn "Năm sau" thấy phiên bản vừa tạo |
| D3 | So sánh kế hoạch | Màu lệch theo ngưỡng ở Quản trị › Ngưỡng cảnh báo; đổi ngưỡng thì màn đổi theo |
| D4 | Dự báo: chạy lại, tải Excel | Có dải tin cậy 80%, 95%; lịch sử chạy ghi người chạy |
| D5 | Chốt dự báo làm kế hoạch dự báo | Phiên bản mới xuất hiện ở So sánh kế hoạch |

## E. Quản trị (TN14, TN15.3, TN04)

| Mã | Bước | Kết quả mong đợi |
|---|---|---|
| E1 | Sửa giờ chạy, số lần thử của một nguồn | Lưu được; nhật ký ghi trường thay đổi (số cũ, số mới) |
| E2 | Chạy ngay một nguồn | Hiện kết quả đọc; Nhật ký chạy của nguồn có dòng mới |
| E3 | Thêm, xoá ngày nghỉ (lặp hằng năm và theo ngày) | Bảng điện, nhập tay hằng ngày đổi theo |
| E4 | Đổi Tham số hệ thống (giờ chốt phiên, số năm dự báo) | Các màn dùng ngay tham số mới, không cần sửa mã |
| E5 | Nhật ký thao tác: lọc theo người, loại, ngày; xuất Excel | Kết quả đúng bộ lọc; không có nút sửa, xoá |
| E6 | Tải file mẫu, nạp file lịch sử có dòng lỗi | Báo từng dòng lỗi, chưa nạp; chọn bỏ qua dòng lỗi thì nạp phần đúng |
| E7 | Bot tin tức: Chạy ngay | Trang Tin tức có tin mới; không trùng tin |
| E8 | Dữ liệu tỷ giá › Dữ liệu: lọc theo thị trường, khoảng ngày, nguồn gốc, lần nạp; bật "Chỉ dòng đáng ngờ" | Đúng bộ lọc; cờ Nhảy giá, Mua > bán, Cuối tuần, Ngày nghỉ hiện đúng |
| E9 | Sửa một dòng (lệch hơn 20% so với ngày trước), rồi mở Lịch sử dòng | Hỏi xác nhận; lưu xong dòng thành Thủ công; lịch sử ghi số cũ, số mới, lý do, người sửa |
| E10 | Chọn vài dòng › Xoá; mở Thùng rác › Khôi phục | Dòng vào thùng rác kèm hạn xoá hẳn; khôi phục trả lại ngày còn trống, ngày đã có số mới thì giữ số mới |
| E11 | Nạp một file ghi đè số lịch sử, rồi Lần nạp › Chi tiết › Hoàn tác | Số cũ được trả lại, dòng mới vào thùng rác, dòng đã sửa sau khi nạp giữ nguyên; hoàn tác lần hai bị từ chối |
| E12 | Nạp file chế độ "Chỉ điền ngày còn trống" | Ngày đã có số giữ nguyên, chỉ thêm ngày thiếu |
| E13 | Nhân hệ số 1000 cho một khoảng; Xuất Excel theo bộ lọc | Số trong khoảng nhân đúng; file Excel đúng các dòng đang lọc |
| E14 | Sau khi sửa dữ liệu, mở Dự báo | Dự báo tính lại theo số mới; phiên bản dự báo đã chốt không đổi |

## G. Xem không cần đăng nhập

| Mã | Kiểm tra | Mong đợi |
|---|---|---|
| G1 | Công tắc đang tắt (mặc định), mở trang khi chưa đăng nhập | Chỉ thấy màn đăng nhập |
| G2 | Quản trị bật Tham số hệ thống › Xem không cần đăng nhập, lưu; mở trang ở trình duyệt ẩn danh | Thấy Bảng điện (có giá tự do), Biểu đồ, Tin tức, có nút Đăng nhập; menu không có màn khác; không có nút xuất Excel |
| G3 | Ở chế độ khách, gõ đường dẫn #tong-quan, #bao-cao/vn, #du-bao/vn, #ke-hoach, #canh-bao, #qt-tham-so | Chuyển sang màn đăng nhập; đăng nhập xong mở đúng màn đó |
| G4 | Ở chế độ khách, xem ô đã nhập tay trên Bảng điện và đầu trang Biểu đồ | Không có chữ Nhập tay, tên nguồn, người nhập; không có ô Cảnh báo và khung Diễn biến |
| G5 | Ở chế độ khách, mở Tin tức, chọn một thị trường | Thấy danh sách tin và lọc theo thị trường được |
| G6 | Mở và làm mới trang liên tục quá giới hạn mỗi phút | Báo "Bạn mở trang quá nhanh", người khác vẫn xem được |
| G7 | Tắt công tắc khi đang có người xem | Lần đọc tiếp theo đưa về màn đăng nhập |
| G8 | Thống kê lượt xem ở thẻ Xem không cần đăng nhập | Có số lượt mở, người xem theo ngày; nhật ký thao tác ghi người bật, tắt |

## F. Phi chức năng

| Mã | Kiểm tra | Mong đợi |
|---|---|---|
| F1 | Mở trên điện thoại | Bố cục không vỡ, bảng cuộn ngang |
| F2 | Thời gian mở Tổng quan | Dưới 5 giây sau khi đăng nhập |
| F3 | Chế độ tối | Đọc được mọi màn |

## Tiêu chí đạt UAT

Toàn bộ ca nhóm A, B, C đạt; không còn lỗi mức nghiêm trọng ở nhóm D, E; các điểm còn treo (giả định D2–D6, kênh email/SMS) được P.ĐTTC chấp nhận bằng văn bản.
