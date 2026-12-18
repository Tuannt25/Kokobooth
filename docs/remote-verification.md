# Kiểm tra chụp cùng bạn bè từ xa

`scripts/test-remote-mode.mjs` kiểm tra giao diện Next.js thật bằng Puppeteer, camera tổng hợp 1920 × 1440/30 fps và hai browser context độc lập. API phòng chụp cùng kho ảnh được thay bằng một dịch vụ giả lập trong bộ nhớ, dùng chung cho hai người.

## Chạy kiểm tra

Khởi động website đã build ở một terminal riêng. Dùng PowerShell tại thư mục dự án:

```powershell
$env:TEST_URL = 'http://localhost:3000'
$env:TEST_DEVICE = 'desktop'
node scripts/test-remote-mode.mjs
$env:TEST_DEVICE = 'android'
node scripts/test-remote-mode.mjs
$env:TEST_DEVICE = 'iphone'
node scripts/test-remote-mode.mjs
```

Đặt `CHROME_PATH` nếu Chrome không nằm tại `C:\Program Files\Google\Chrome\Application\chrome.exe`. Mỗi lượt chạy có ít nhất chín lần đếm ngược thật 5 giây; không chạy cùng các bộ đo hiệu suất camera vì tải máy sẽ làm sai số đo.

Có thể kiểm tra riêng điều hướng bàn phím, không mở camera, bằng `$env:REMOTE_TEST_SCOPE = 'skip-link'` rồi chạy cùng script. Nhánh này lưu vào `skip-link-results.json`, không ghi đè báo cáo luồng chụp đầy đủ. Xóa biến `REMOTE_TEST_SCOPE` trước khi chạy lại luồng đầy đủ.

## Phạm vi tự động

- A chọn Frame 2 và Bật màu, chụp bốn ảnh khác nhau với bốn lần đếm ngược; chụp lại một ảnh có thêm một lần đếm ngược.
- Không có request tạo phòng/upload/commit trong lúc A hoặc B mở camera, đếm ngược và duyệt ảnh; chỉ gửi sau khi đã giữ đủ bốn ảnh và bấm gửi. GET kiểm tra cấu hình/mở lượt chụp vẫn được phép.
- Giả lập một lần upload thất bại. Thử lại giữ đúng bốn PNG đã duyệt, không đổi filter, không tạo phòng mới và không mở tải/in khi chưa đủ ảnh.
- Link mời, link của chủ lượt và link thành phẩm có quyền riêng. Token nằm trong URL fragment và header Authorization của API, không đưa vào query hay JSON body.
- B mở link trong browser context khác, giữ frame/filter của A, chụp bốn ảnh còn lại. Bộ kiểm tra so byte ảnh tải lên với đúng PNG đã duyệt.
- A cập nhật kết quả bằng fetch, không tải lại document. Mở lại link của A khôi phục đủ ảnh đã lưu.
- Đối chiếu pixel đủ tám ô của cả ba frame ở đúng cột/hàng, giữ nguyên kích thước PNG: Frame 1 là 3240 × 5400, Frame 2/3 là 3000 × 4575.
- File tải về khớp byte PNG đang xem; bản in dùng cùng PNG. Frame 2 xuất PDF một trang chứa ảnh đủ độ phân giải.
- Link xem không cho chụp/sửa ảnh; kiểm tra màn hình rộng 320, 390 và 768 px không tràn ngang.
- Phản hồi hết hạn, chưa cấu hình và xung đột hiển thị lỗi, không cho tải/in ảnh thiếu.
- Preflight cấu hình thất bại được giải thích trước khi cho mở camera. Trên PC, kiểm tra thêm một thành phẩm đang mở hết hạn thật: ảnh xem trước và ảnh ẩn dùng để in bị gỡ, không tiếp tục tải/in được.
- Không xuất hiện lỗi JavaScript; giao diện không yêu cầu email/mật khẩu.

Kết quả, PNG, ảnh màn hình và PDF được lưu vào `.hallmark/test-results/remote/`, `.hallmark/test-results/android/remote/` hoặc `.hallmark/test-results/iphone/remote/`. Các artifact này thuộc thư mục đã ẩn khỏi Git. `results.json` chỉ có `passed: true` khi toàn bộ lượt chạy hoàn tất thành công; lỗi giữa chừng được lưu cùng các bước đã đạt.

## Giới hạn và kiểm tra triển khai thật

Bộ kiểm tra trên không dùng Supabase thật và không chứng minh phân quyền SQL/Storage, giới hạn dung lượng, cron xóa dữ liệu sau 48 giờ hay cấu hình Vercel hoạt động. Profile Android/iPhone vẫn chạy bằng Chromium, không phải Safari bản địa hoặc điện thoại thật.

Trước khi đưa tính năng vào sử dụng, cần chạy thêm hai thiết bị trên hai mạng với deployment HTTPS thật: tạo lượt → gửi link → tải đủ bốn ảnh từng bên → tắt/mở lại link → tải/in thành phẩm. Kiểm tra cả ba frame, chế độ màu/trắng đen, mất mạng/thử lại, quyền xem không ghi được, link sai/hết hạn, ảnh không truy cập công khai, và xác nhận tác vụ dọn dữ liệu xóa cả object ảnh lẫn bản ghi hết hạn. Thiết bị thật cần kiểm tra Camera, Photos/Downloads, hộp thoại chia sẻ và hộp thoại in riêng.

## Trạng thái

Ngày 18/12/2026, cả ba lượt cuối cùng hoàn tất thành công:

| Profile | Nhóm tình huống đạt | Lỗi JavaScript | Báo cáo |
|---|---:|---:|---|
| PC / Chromium | 9 | 0 | `.hallmark/test-results/remote/results.json` |
| Android giả lập / Chromium | 8 | 0 | `.hallmark/test-results/android/remote/results.json` |
| iPhone giả lập / Chromium | 8 | 0 | `.hallmark/test-results/iphone/remote/results.json` |

Tổng cộng 25 nhóm tình huống đạt. Kiểm tra hết hạn khi thành phẩm đang mở được chạy thêm ở profile PC. Mỗi profile đều chạy thật toàn bộ lượt A và B trong hai browser context độc lập, với Frame 2 và Bật màu; Frame 1/3 được kiểm tra bằng lượt hoàn tất có sẵn với tám nguồn ảnh phân biệt.

25 nhóm trên chạy với server Next.js dev đã ổn định ở `localhost:3000`. Sau bản production build, chạy thêm hai tình huống ở `localhost:3001`: người chủ lượt và người xem dùng bàn phím Enter vào liên kết bỏ qua đầu trang. Cả hai giữ nguyên token trong fragment, đưa focus đến `main` mà không tải lại trang; bấm cập nhật vẫn lấy được đủ tám ảnh, PNG không đổi. Hai tình huống này đạt, không lỗi JavaScript; báo cáo riêng `.hallmark/test-results/remote/skip-link-results.json`.

Đối chiếu tám ô của ảnh chụp Frame 2: sai lệch trung bình theo ô trên PC khoảng 0,39–0,56 mức/255; cả hai profile mobile là 0. Các fixture Frame 1/3 lệch dưới 0,10 mức/255 ở PC và bằng 0 ở mobile. PNG tải xuống khớp byte với PNG xem trước; cả A, B và lượt mở lại dùng cùng dữ liệu thành phẩm. PDF có đúng một trang, chứa raster Frame 2 đủ 3000 × 4575 px. Viewport 320/390/768 px không tràn ngang.

Đây là kết quả trên API/kho ảnh giả lập và camera tổng hợp. Chưa xác minh bằng tài khoản Supabase thật, deployment HTTPS thật, Safari bản địa, điện thoại vật lý hoặc máy in. Các giới hạn này không được thay thế bằng kết quả PASS của Chromium.

## Kiểm tra mã và hồi quy

- `npm run test:remote-backend`: 9 nhóm đạt, gồm quyền theo phòng/vai trò, giải mã PNG thật, đủ bốn ảnh, ghi một lần, hai lượt hoàn tất cạnh tranh, hết hạn trong khi commit, upload nháp và dọn lại file tải lên muộn. Repository/Storage giả lập; SDK signed-upload được đối chiếu wire contract bằng HTTP mock.
- `npm run test:remote-client`: 7 nhóm đạt, gồm gửi bearer trong header, PNG gốc không đổi, thứ tự upload/commit, khôi phục response bị mất, báo xung đột khi tab khác đã lưu, viewer chỉ đọc và link fragment.
- `npm run lint`, `npm run typecheck`, `npm run build`, `git diff --check`: đạt. Production build có đủ các route từ xa, chọn Node 24.x theo major đang kiểm thử. Không tìm thấy tên biến khóa server trong client bundle `.next/static`.
- Trên production localhost:3001, `npm run test:e2e` đạt toàn bộ 14 tình huống chụp thường, PNG riêng/dải ảnh/ZIP, camera gián đoạn và preview GPU. `npm run test:memes-browser` đạt 3 nhóm: chọn cố định bốn meme, chụp/duyệt/thử lại, đủ tám ô, tải PNG và in cùng dữ liệu.
- Ở môi trường chưa có biến Supabase thật, `/api/remote/status` trả `configured:false`; API phòng từ chối bằng 503 và `REMOTE_NOT_CONFIGURED`, có `Cache-Control: private, no-store`. Giao diện chặn mở camera từ xa và hướng về chế độ hiện có. `.env.local` và artifact thử nghiệm được gitignore; `.env.example` được phép đưa vào Git.
