# Kiểm tra chức năng và độ mượt — 14/12/2026

Kiểm tra trên bản production chạy tại localhost, dùng Chrome headless và camera tổng hợp 1920 × 1440, 30 fps. Android/iPhone dùng UA, viewport, DPR và touch giả lập; không phải Safari hay thiết bị vật lý. Các phép đo FPS chạy riêng, không đồng thời với bộ kiểm tra chức năng.

## Chức năng

| Nhóm | PC | Android giả lập | iPhone giả lập |
| --- | --- | --- | --- |
| Quyền camera, fallback GPU, đếm riêng 5 giây, tạm dừng | Đạt | Đạt | Đạt |
| Duyệt, giữ, chụp lại, bấm lặp, ngắt/nối lại camera, rời tab | Đạt | Đạt | Đạt |
| Đủ bốn ảnh khác nhau; từng PNG và ZIP giữ nguyên dữ liệu ảnh | Đạt | Đạt | Đạt |
| Frame 1/2/3, đổi khi chụp/duyệt/hoàn tất, đổi nhanh | Đạt | Đạt | Đạt |
| Meme đủ tám ô; cố định bốn meme; lỗi tải/ghép và thử lại | Đạt | Đạt | Đạt |
| PNG đúng preview; bản in dùng cùng PNG; PDF A4 một trang | Đạt | Đạt | Đạt |
| Bật/tắt màu khi đếm và duyệt, ảnh cũ không bị xử lý lại | Đạt | Đạt | Đạt |
| Không tràn ngang, không lỗi JavaScript hoặc upload ảnh trong các lượt thử | Đạt | Đạt | Đạt |

12 lượt kiểm tra đạt: `test-photobooth`, `test-frame-options`, `test-meme-mode`, `test-beauty-preview` trên ba cấu hình. Chụp thường vẫn dùng SVG xem trước/xuất cũ trên PC; điện thoại dùng PNG đã ghép. Từng ô thành phẩm được đối chiếu với ảnh nguồn, không chỉ kiểm tra file có tải được.

Các kiểm tra riêng về preset trắng đen, Beauty, hạt ảnh, thư viện meme, shader trắng đen và xuất ảnh trên thiết bị giới hạn Canvas đều đạt. Công thức màu, độ nét, crop, mirror, khung và độ phân giải không thay đổi.

Kiểm tra thêm Worker thật, thiếu OffscreenCanvas và Worker trả lỗi đều giữ ảnh đúng recipe: sai lệch tại các điểm đối chiếu 0, trắng đen 1380 × 1035 và màu 1920 × 1440. Khi Worker bị từ chối hoàn toàn, bộ xử lý dự phòng giữ đúng ảnh ở thời điểm chụp nhưng có thể chặn giao diện lâu hơn; lượt thử màu ghi nhận khoảng 651 ms ở đường dự phòng này.

## Khựng khung hình

Phép đo điện thoại dùng CPU slowdown 4× để tạo áp lực; không tương ứng cố định với hiệu năng một mẫu điện thoại thật. Thống kê dưới đây là kết quả quan sát trong lượt chạy, không phải bảo đảm tốc độ mọi thiết bị.

| Cấu hình | Bộ màu | FPS preview khi đếm | Ngắt timer giao diện lớn nhất lúc xử lý ảnh |
| --- | --- | ---: | ---: |
| PC, CPU bình thường | Trắng đen | 30,11 | 246 ms |
| PC, CPU bình thường | Màu | 30,11 | 59 ms |
| Android giả lập, CPU 4× | Trắng đen | 29,89 | 139 ms |
| Android giả lập, CPU 4× | Màu | 29,68 | 134 ms |
| iPhone giả lập, CPU 4× | Trắng đen | 29,89 | 126 ms |
| iPhone giả lập, CPU 4× | Màu | 27,74 | 241 ms |

Trong lúc xem/đếm, preview bám sát nguồn hình; không thấy tác vụ dài hơn 50 ms trong các cửa sổ đo này. Khi hết đếm, ảnh trắng đen trên điện thoại trước đây vẫn lọc trên luồng giao diện: ngắt timer 718 ms ở Android giả lập và 386 ms ở iPhone giả lập.

Đã chuyển riêng việc xử lý ảnh trắng đen trên điện thoại sang Worker sẵn có. Recipe, seed, pixel và kích thước giữ nguyên; PC trắng đen giữ đường xử lý cũ theo yêu cầu. Sau chỉnh, ngắt timer giảm xuống 139/126 ms; khoảng trống giữa hai khung preview lúc chụp giảm từ 742/438 ms xuống khoảng 104 ms ở hai cấu hình.

Vẫn có ngắt ngắn tại bước lấy pixel, mã hóa/hiển thị kết quả. PC trắng đen còn tác vụ khoảng 245 ms ngay lúc xử lý ảnh; chưa sửa vì yêu cầu giữ luồng PC. Chờ xử lý ảnh màu sau đếm có thể khoảng 1,5–1,6 giây trong lượt đo, dù preview vẫn chuyển động. Hình đứng trong màn duyệt là trạng thái chờ giữ/chụp lại theo nghiệp vụ.

## Tái chạy và bằng chứng

Chạy ứng dụng production trong terminal riêng, rồi đặt `TEST_URL` trỏ tới ứng dụng:

```powershell
$env:TEST_URL='http://localhost:3001'
npm run test:devices
# Đo riêng, sau khi các bài trình duyệt khác kết thúc:
npm run test:cadence
```

Có thể dùng `TEST_DEVICE=desktop`, `android`, `iphone` cho từng script. Helper giữ nguyên `isMobile` và `hasTouch` khi đổi viewport để Puppeteer không tải lại trang, làm mất phiên chụp trong bài kiểm tra. Bài đổi frame trên mobile giữ tác vụ ghép tới khi chủ động cho tiếp tục, tránh phụ thuộc vào tốc độ máy thử.

Artifact nằm trong `.hallmark/test-results/` và không đưa vào Git:

- `all-devices/final-results.json`: tổng hợp 12 lượt; log chi tiết trong cùng thư mục.
- `results.json`, `frames/`, `memes/`, `beauty/`: kết quả PC.
- `android/`, `iphone/`: các kết quả tương ứng cho mô phỏng điện thoại.
- `cadence/before.json`, `cadence/after.json`: FPS, khoảng trống khung, tác vụ dài, khoảng ngắt timer và độ trễ trả ảnh trước/sau.
- `mobile-export/results.json`, `preview-results.json`: chống mất ô ảnh khi SVG lỗi/Canvas giới hạn và renderer trắng đen.
- `android/beauty/bw-performance.json`, `beauty/color-performance.json`: ba đường Worker và đối chiếu pixel/độ phân giải.

Chưa kiểm tra camera vật lý, GPU điện thoại, Safari/WebKit bản địa, hộp thoại lưu vào Ảnh hoặc máy in vật lý. FPS thực tế còn phụ thuộc nguồn camera, ánh sáng và thiết bị. Bản sửa hiện ở workspace; kiểm tra này không xác nhận bản Vercel đã cập nhật.
