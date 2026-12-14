# Chọn Frame 1, 2, 3

Ba nút nằm ngay phía trên bản xem khung, thay cho tiêu đề dải ảnh. Frame 1 mặc định là mẫu Noel hiện tại; Frame 2 là giấy trắng ngà, viền hồng nhạt và vài ngôi sao nhỏ ở lề theo mẫu mới nhất; Frame 3 là giấy đỏ burgundy có texture theo ảnh tham chiếu. Frame 2 và 3 không thêm chữ hoặc dây đèn vào ảnh.

Người dùng đã chọn giữ kích thước ô ảnh, sau đó đồng ý thu gọn viền bao quanh Frame 2 và 3. Hai mẫu này giảm lề hai bên/trên xuống 60, lề dưới xuống 140 đơn vị SVG; mọi ô được dịch cùng khoảng để bỏ giấy dư, giữ nguyên kích thước và khoảng cách giữa các ô. Cả ba mẫu dùng cùng crop và bố cục: bốn ảnh dọc khi chụp thường, hai cột × bốn hàng khi chụp cùng meme. Màu ảnh không thay theo frame.

## Cách dùng

- Chọn frame trước, trong lúc chụp hoặc sau khi hoàn tất. Đổi frame không xóa hoặc xử lý lại PNG đã giữ, không thay ảnh đang duyệt và không chọn lại meme.
- Chụp thường: **Lưu dải ảnh** và **Lưu tất cả (.zip)** dùng frame đang chọn; tải từng ảnh riêng vẫn là PNG đã xử lý, không có khung.
- Trên điện thoại, cả hai chế độ chuẩn bị PNG sau khi giữ đủ bốn ảnh, dùng đúng ảnh đó cho preview và tải. Khi đang ghép, nút lưu chờ; nếu thất bại, giữ nguyên bốn ảnh và cho **Ghép lại ảnh**. Máy tính giữ preview SVG thường và cách ghép cũ khi bấm lưu; meme vẫn dùng PNG chung cho xem/tải/in như trước.
- Chụp cùng Meme: sau khi đổi frame, đợi ghép xong rồi tải hoặc in. Preview thành phẩm, tải PNG và in dùng cùng một Blob/object URL của frame hiện tại, đủ bốn ảnh người dùng + bốn meme.
- Trong lúc xuất file hoặc mở in, khóa nút frame để thao tác đang thực hiện giữ đúng mẫu. Có thể chọn lại khi xong.
- Bắt đầu dải mới giữ lựa chọn frame, còn bộ meme được chọn lại theo nghiệp vụ hiện có. Tải lại trang trở về Frame 1.

## Kích thước và dữ liệu

| Mục | Frame 1 | Frame 2 và 3 |
| --- | --- | --- |
| Ô ảnh SVG | 920 × 690, tỉ lệ 4:3 | Giữ nguyên |
| Ô ảnh trong PNG | 1380 × 1035 | Giữ nguyên |
| Bốn hàng SVG | y = 240, 960, 1680, 2400 | y = 60, 780, 1500, 2220 |
| Ảnh người dùng | x = 140 | x = 60 |
| Cột meme | x = 1100 | x = 1020 |
| Khung SVG thường | 1200 × 3600 | 1040 × 3050 |
| Khung SVG meme | 2160 × 3600 | 2000 × 3050 |
| PNG thường | 1800 × 5400 | 1560 × 4575 |
| PNG meme | 3240 × 5400 | 3000 × 4575 |

Meme vẫn co giãn đủ nội dung vào cùng ô theo yêu cầu trước. File Frame 2/3 nhỏ hơn do cắt bớt giấy, không giảm độ phân giải ảnh trong ô. Preview và bản in dùng cùng tỉ lệ mới, không kéo giãn thành kích thước Frame 1.

Frame 1 được đối chiếu byte SVG trước/sau ở trạng thái trống và đầy ảnh, cho cả hai chế độ. Camera, bộ lọc, mirror, đếm 5 giây và duyệt từng ảnh không thay đổi.

## Triển khai

- `src/lib/frame-style.ts`: danh sách và kiểu `FrameId`, nền giấy trắng ngà/đỏ dùng SVG pattern từ texture thật. Riêng họa tiết Frame 2 dùng mask chừa toàn bộ ô ảnh và khoảng cách 12 đơn vị SVG mỗi phía; họa tiết nằm dưới ảnh trong thứ tự vẽ.
- `src/generated/ivory-frame-texture.ts`, `public/frames/ivory-paper.webp`: texture trắng ngà 1024 × 1024, khoảng 35.2 KiB, nhúng data URL cho cùng kết quả preview/PNG/in. Viền hồng và sao bốn cánh là hình học SVG riêng, không được nhúng lên nội dung ảnh.
- `src/generated/frame-texture.ts`, `public/frames/burgundy-paper.webp`: cùng texture WebP 1024 × 1024, khoảng 194.5 KiB, nhúng data URL để preview và export tự chứa dữ liệu. Nguồn gốc/prompt/hash xem [frame-assets.md](./frame-assets.md).
- `src/lib/frame.ts`: `getStripLayout` trả kích thước khung và tọa độ ảnh theo frame/chế độ; PNG dùng đúng kích thước này với hệ số 1.5. `src/lib/meme-strip.ts` và `src/lib/photo-download.ts` tái sử dụng layout/exporter; không lọc lại ảnh.
- `src/lib/strip-raster.ts`: chỉ chạy trên thiết bị di động theo `photo-device.ts`; vẽ trực tiếp ảnh/texture PNG/WebP đã giải mã, ghép vector theo đúng lớp. Chia Canvas thành các dải nhỏ, mã hóa PNG liên tục để tránh giới hạn Canvas điện thoại mà giữ nguyên độ phân giải. Nhận `AbortSignal` để dừng tác vụ cũ.
- `src/hooks/use-strip-composite.ts`: tạo và quản lý PNG dùng chung cho preview/tải/ZIP thường trên điện thoại; thu hồi URL và hủy ghép khi thay frame hoặc kết thúc lượt. Không chạy trên PC.
- `src/hooks/use-meme-session.ts`: mỗi yêu cầu ghép có khóa riêng theo frame/ảnh/meme. Hủy kết quả cũ khi đổi lựa chọn, giải phóng URL không còn dùng; lượt A → B → A không đưa URL đã hủy trở lại màn hình. Không tải lại meme khi đổi frame.
- `src/components/photobooth.tsx`, `src/app/globals.css`: nhóm ba nút 44 px hỗ trợ bàn phím, `aria-pressed`, trạng thái chọn/hover/disabled, thông báo ghép và khóa tải/in khi thành phẩm chưa sẵn sàng.

```powershell
# Ứng dụng phải đang chạy trong terminal khác, dùng camera tổng hợp:
npm run test:frames
```

Kiểm thử và ảnh render nằm trong `.hallmark/test-results/frames/` và không đưa vào Git. Bản in được kiểm tra bằng Chrome PDF; máy in vật lý và hộp thoại in trên điện thoại thật vẫn cần thử bằng thiết bị.
