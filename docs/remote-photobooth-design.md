# Chụp cùng bạn bè từ xa — thiết kế đã duyệt

Ngày: 18/12/2026. Người dùng đã xác nhận luồng và hai đề xuất: lưu 48 giờ, frame/filter do người đầu chọn dùng chung.

## Yêu cầu

- Mọi người dùng mở website và chụp mà không cần tài khoản.
- A chụp bốn ảnh ở cột trái, mỗi ảnh đếm 5 giây và duyệt/chụp lại bằng nghiệp vụ hiện có.
- Sau khi bốn ảnh được lưu thành công, A nhận link mời B và link riêng để quay lại lượt của mình.
- B mở link, thấy bốn ảnh A và chụp bốn ảnh bên phải với cùng frame/filter. B chỉ lưu phần bên phải.
- Thành phẩm là hai cột × bốn hàng; cả hai tải PNG và in đủ tám ảnh cùng khung.
- A bấm Cập nhật ảnh để đọc kết quả mới, không tải lại toàn bộ trang hay mất lượt đang chờ.
- Các cặp có lượt độc lập. Giữ nguyên chụp thường, meme, ảnh màu, trắng đen, crop, kích thước ô ảnh và bộ xuất PC/điện thoại hiện có.
- Lượt đã lưu mở lại bằng link; hết hạn sau 48 giờ kể từ khi tạo lượt. Quá hạn không thể đọc/ghi thêm.

## Kiến trúc và ranh giới dữ liệu

Next.js trên Vercel tiếp tục được triển khai qua GitHub. Các Route Handler cung cấp API tạo/đọc lượt, cấp quyền tải lên và xác nhận đủ bốn ảnh. Supabase Postgres giữ trạng thái/metadata, Storage bucket riêng tư giữ PNG đã xử lý. Không lưu ảnh vào GitHub, public, bộ nhớ tiến trình Vercel hay thư mục tạm.

Ảnh được xử lý bằng filter hiện có trên thiết bị; chỉ chế độ từ xa gửi bốn PNG đã giữ lên kho. Tải trực tiếp qua signed upload URL để không đi qua giới hạn body của Vercel. Máy chủ kiểm tra ảnh thực tế trước khi công nhận một phía hoàn tất. Ảnh được tải về data URL rồi dùng lại renderer hai cột và bộ xuất desktop/mobile; không lọc lại ảnh. Link thành phẩm là trang kết quả có thể mở trên thiết bị khác, không phải Blob URL cục bộ.

Ba link phân quyền: owner, invite và viewer. Bí mật nằm trong fragment; client chuyển token trong Authorization header. Kho riêng tư; API ký URL đọc ngắn hạn không quá thời hạn phòng. Khóa dịch vụ chỉ nằm ở server. Link là quyền truy cập: người giữ link có quyền của link đó, không có danh tính tài khoản.

Hoàn tất mỗi phía là thao tác nguyên tử, chỉ ghi một lần; không cho B ghi bên trái hay thay ảnh khi đã hoàn tất. Tác vụ định kỳ xóa đối tượng đã hết hạn bằng Storage API trước khi xóa metadata. Phải cài lịch dọn dẹp khi cấu hình Supabase; chỉ xóa hàng SQL sẽ không xóa file.

## Hiệu suất, ổn định và vận hành

- Mục tiêu ban đầu: nhóm nhỏ, khoảng 10 người đồng thời; đây là mục tiêu kiểm thử, không cam kết năng lực gói miễn phí.
- Không streaming camera, không cần WebRTC/Python. Tải ảnh sau khi hoàn tất bốn tấm, không chặn vòng lặp preview bằng mạng.
- Upload lỗi giữ bốn ảnh trong tab để thử lại. Response xác nhận bị mất được đọc lại thay vì ghi đè.
- Lượt đã lưu có thể khôi phục bằng link trước khi hết hạn. Ảnh chưa lưu và tab đã đóng không thuộc cam kết khôi phục.
- Không tự nhận đã cấu hình backend hoặc đã xóa dữ liệu nếu chưa có tài khoản/kết nối/lịch chạy thật.
- Chủ website sở hữu Supabase/Vercel và theo dõi dung lượng/lưu lượng, cấu hình biến môi trường và lịch dọn dẹp theo hướng dẫn triển khai.

## Nhật ký quyết định

| Quyết định | Phương án cân nhắc | Lý do |
|---|---|---|
| Chụp nối lượt qua link | Gọi video/chụp đồng thời | Đúng nghiệp vụ được duyệt, không phụ thuộc hai người online cùng lúc. |
| Supabase DB + private Storage | Vercel Blob + DB riêng; chỉ bộ nhớ/ổ đĩa Vercel | Dùng một dịch vụ quản lý trạng thái và ảnh; dữ liệu bền vững qua deploy. |
| Không yêu cầu tài khoản người chụp | Đăng nhập cho mọi người | Link bí mật theo vai trò phù hợp trải nghiệm được duyệt. |
| Tồn tại 48 giờ, tự dọn | Lưu vô thời hạn | Được người dùng xác nhận; giới hạn dữ liệu và dung lượng. |
| A chọn frame/filter chung | Hai người tự chọn sau | Được xác nhận; thành phẩm đồng nhất. |
| Dùng lại bộ xuất hiện có | Viết lại khung/filter; ghép ảnh nặng trên server | Giữ giao diện và chất lượng, sử dụng bản sửa điện thoại đã có. |
| Cập nhật thủ công | Polling liên tục/WebSocket | Đúng nút reload người dùng yêu cầu, giảm request và thành phần vận hành. |

## Kiểm chứng

Kiểm tra quyền từng vai trò, room tách biệt, thời hạn 48h, dữ liệu ảnh thật, tranh chấp upload và retry. Trình duyệt chạy hai người ở hai context độc lập, link mở lại, đủ tám ảnh trong preview/download/print, cả ba frame, các cấu hình PC/Android/iPhone. Backend mô phỏng không thay cho kiểm thử trên Supabase thật; Chrome giả lập điện thoại không thay cho Safari/iPhone/Android thật.
