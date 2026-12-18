# Kokobooth

Web photobooth Giáng sinh dùng Next.js App Router, TypeScript, Tailwind CSS, SVG, WebGL và Canvas 2D. Chụp bốn ảnh riêng, mỗi ảnh đếm ngược 5 giây rồi được xem lại trước khi giữ; tải dải PNG có khung, từng ảnh riêng hoặc trọn bộ ZIP.

## Chạy trên máy

Môi trường đã dùng: Node.js 24.21.0 và npm 11.19.0. Phiên bản thư viện được khóa trong `package-lock.json`.

```powershell
npm ci
npm run dev
```

Mở [localhost:3000](http://localhost:3000), bấm **Bật camera** và cho trình duyệt quyền dùng camera. Bấm **Chụp ảnh đầu tiên** để bắt đầu. Sau mỗi ảnh, chọn **Chụp lại** hoặc **Giữ & chụp tiếp**; ảnh thứ tư dùng **Giữ & hoàn tất**. Khi đủ bốn ảnh đã giữ, **Lưu dải ảnh** tải PNG 1800 × 5400 pixel có khung; bốn nút ảnh riêng tải PNG gốc đã xử lý. **Lưu tất cả (.zip)** tải một file gồm dải ảnh và bốn ảnh riêng.

Website công khai cần HTTPS để dùng camera. Địa chỉ HTTP trong mạng nội bộ không thay thế cho HTTPS khi thử camera trên điện thoại.

## Chụp cùng bạn bè từ xa

Nút **Chụp cùng bạn bè từ xa** mở `/remote`: người đầu chụp bốn ảnh bên trái, chọn frame/filter dùng chung, rồi tạo link mời người thứ hai chụp bốn ảnh bên phải. Cả hai tải/in cùng thành phẩm tám ô; người đầu dùng **Cập nhật ảnh** để xem kết quả. Người chụp không cần tài khoản; chủ website cấu hình Supabase một lần. Lượt và link hết hạn sau 48 giờ, có tác vụ dọn ảnh tự động cần cài khi triển khai.

Đây là chế độ duy nhất tải ảnh camera lên kho riêng tư; chụp thường và meme tiếp tục ở trên thiết bị. Đọc [thiết kế đã duyệt](docs/remote-photobooth-design.md) và [cấu hình Supabase/Vercel](docs/remote-deployment.md). Thiếu cấu hình backend, chế độ từ xa báo chưa sẵn sàng; các chế độ cũ vẫn hoạt động.

## Hành vi chính

- Bốn ảnh được giữ sau các lần lấy hình độc lập, mỗi lần đếm đủ 5 giây. Mỗi ảnh phải được duyệt trước khi sang lượt kế tiếp; chụp lại chỉ thay ảnh đang duyệt.
- Xem trước như gương; ảnh xuất giữ cùng hướng và vùng cắt 4:3.
- Mặc định ảnh chụp chuyển trắng đen; dây đèn, nơ, cây thông và viền giữ màu.
- Preset mặc định **Vintage B&W Film** xử lý trắng đen hơi ấm theo ảnh tham chiếu: giữ chi tiết vùng tối, highlight dịu, grain mịn, glow và vignette nhẹ. Bản cập nhật giảm làm mềm ảnh, giảm grain/glow và tăng chi tiết có giới hạn để nét mặt rõ hơn. Preset trắng đen cổ điển được giữ nguyên.
- Nút **Bật màu** mặc định tắt. Bật để chụp tông studio sạch theo ảnh mẫu mới: da kem đào sáng nhẹ, đen sâu gần trung tính, highlight mềm và hạt rất mịn. Làm mịn có chọn lọc và tăng nét hai mức chi tiết giữ khuôn mặt tự nhiên. Ảnh Beauty riêng giữ độ phân giải vùng cắt gốc của camera. Có thể đổi nút trong lúc đếm; ảnh đã chụp giữ nguyên. Xem [cách dùng và giới hạn](docs/korean-soft-beauty.md).
- Preview dùng WebGL theo khung hình mới từ camera, không đọc pixel về CPU. Trắng đen giữ trần 960 px/1.5× DPR; **Bật màu** dùng kích thước CSS, tối đa 720 px, tự giảm tải khi bỏ lỡ khung hình và phục hồi sau khi ổn định. Nếu GPU không khả dụng, dùng video gốc với CSS filter.
- Preview và ảnh lưu dùng chung recipe màu; hiệu ứng không khớp từng pixel với ảnh tĩnh. Ảnh màu chụp được xử lý một lần ở độ phân giải đầy đủ trong Web Worker, giữ giao diện tiếp tục chạy. Nếu thiếu OffscreenCanvas, worker trả pixel đã lọc để mã hóa PNG; chỉ khi Worker không dùng được mới quay về xử lý trên luồng chính.
- Camera ưu tiên 1920 × 1440 ở 30 khung hình/giây, bật lấy nét, phơi sáng và cân bằng trắng liên tục nếu thiết bị hỗ trợ. Các tùy chọn không hỗ trợ hoặc bị driver từ chối không chặn mở camera.
- Tạm dừng hoặc rời tab sẽ hủy lượt đếm đang dở; tiếp tục bằng một lượt đủ 5 giây.
- Nếu camera ngắt, giữ các ảnh đã chụp trong phiên và cho kết nối lại để chụp các ảnh còn thiếu.
- Camera được dừng sau khi giữ ảnh thứ tư hoặc khi rời ứng dụng. Ảnh đang duyệt vẫn được giữ khi camera ngắt và có thể chấp nhận trước khi kết nối lại.
- Tải riêng từng PNG không mã hóa hay lọc lại. ZIP dùng `fflate`, chỉ được tải vào khi cần lưu trọn bộ; toàn bộ thao tác ở trên thiết bị.
- Chụp lại cần xác nhận trước khi xóa ảnh trong phiên hiện tại.
- Ba nút **Frame 1 / Frame 2 / Frame 3** chọn khung Noel, giấy trắng ngà hoặc giấy đỏ burgundy. Frame 2/3 có viền gọn hơn: PNG thường 1560 × 4575, meme 3000 × 4575; độ phân giải mỗi ô ảnh giữ nguyên. Đổi trước/sau khi chụp đều giữ ảnh và bộ meme; PNG, ZIP và bản in dùng đúng frame đang chọn. [Hướng dẫn frame](docs/frame-styles.md).
- **Chụp cùng Meme** chọn bốn meme cố định cho mỗi lượt, ghép với bốn ảnh chụp thành hai cột × bốn hàng. Lưu PNG hoặc **In ảnh** đều dùng cùng thành phẩm đủ tám ô (Frame 1: 3240 × 5400). Bấm chế độ này trước khi chụp; xem [cách dùng và quản lý meme](docs/meme-mode.md).
- Ảnh được xử lý trên thiết bị, không có API upload, cơ sở dữ liệu hoặc dịch vụ Python. Font được phục vụ cùng ứng dụng.

Ảnh tạm không được lưu bền vững: tải lại hoặc đóng trang có thể làm mất ảnh chưa tải về. Trên điện thoại, file được lưu theo luồng tải/lưu mà trình duyệt hỗ trợ.

Độ mượt thực tế phụ thuộc tốc độ camera, thiết bị và ánh sáng. Tăng nét bằng phần mềm giúp làm rõ chi tiết đã ghi được; không khôi phục chi tiết mà camera chưa thu được.

## Cấu trúc

| Đường dẫn | Vai trò |
| --- | --- |
| `src/app/` | Trang, layout, metadata, token thiết kế và CSS. |
| `src/components/photobooth.tsx` | Giao diện camera, lượt chụp, thành phẩm và tải file. |
| `src/hooks/use-photobooth.ts` | Camera, đếm ngược, tạm dừng và tiếp tục. |
| `src/hooks/use-filtered-preview.ts` | Cập nhật preview theo khung hình camera, dừng khi tab bị ẩn và giải phóng GPU. |
| `src/lib/photo-preview.ts` | Renderer WebGL, dùng chung đường cong tông màu với ảnh chụp. |
| `src/lib/camera-quality.ts` | Bật các chế độ tự động mà camera hỗ trợ, có phương án dự phòng khi driver từ chối. |
| `src/lib/frame.ts` | Artwork SVG dùng chung cho bản xem/ảnh xuất, xử lý trắng đen và tạo PNG. |
| `src/lib/photo-processing.ts` | Registry preset, xử lý classic/vintage và cắt ảnh theo độ phân giải nguồn. |
| `src/lib/photo-download.ts` | Gói dải ảnh và bốn PNG gốc đã xử lý vào một ZIP trên thiết bị. |
| `scripts/test-photobooth.mjs` | Kiểm thử bằng camera giả lập của Chromium. |
| `docs/` | Thiết kế tổng thể và tài liệu frontend/backend riêng. |
| `.hallmark/` | Preflight, quyết định thiết kế và kết quả kiểm tra. |

## Kiểm tra

```powershell
npm run lint
npm run typecheck
npm run test:image
npm run test:beauty
npm run test:beauty-grain
npm run test:memes
npm run test:remote-client
npm run test:remote-backend
npm run build
```

Để chạy kiểm thử luồng chụp, mở dev server trong một terminal khác và chạy:

```powershell
npm run test:e2e
npm run test:preview
npm run test:beauty-preview
npm run test:color-performance
npm run test:memes-browser
npm run test:frames
npm run test:mobile-export
npm run test:devices
npm run test:cadence
npm run test:remote
```

Kiểm thử cần Google Chrome tại vị trí mặc định trên Windows. Nếu ở vị trí khác, đặt `CHROME_PATH` trỏ đến Chrome. Có thể đặt `TEST_URL` nếu dùng cổng khác. Kiểm thử dùng camera giả lập, không dùng camera thật. Ảnh kiểm tra, PNG tải về và báo cáo được lưu trong `.hallmark/test-results/` và không đưa vào Git.

`test:remote` kiểm tra hai người ở hai browser context với API/kho ảnh mô phỏng; có thể chạy thêm với `TEST_DEVICE=android` hoặc `iphone`. Đây là giả lập Chromium, không thay cho Supabase thật hoặc Safari/điện thoại thật. Xem [kết quả và giới hạn](docs/remote-verification.md).

Các bài kiểm tra tập trung vào bốn lượt chụp riêng, thời gian đếm, tạm dừng, lỗi quyền camera, mất kết nối, nội dung PNG và renderer preview. Camera vật lý, tốc độ khung hình thực tế và thao tác lưu vào ứng dụng Ảnh trên iPhone/Android cần kiểm tra trên thiết bị thật.

Kiểm tra quyền camera và fallback dùng thiết bị giả lập của Chromium. Chuỗi chụp dài dùng video tổng hợp từ `canvas.captureStream(30)` để tránh nguồn fake-device tự ngắt giữa bài kiểm tra; helper này chỉ được nạp trong môi trường test, không nằm trong website.

`test:devices` chạy luồng thường, ba frame, meme và ảnh màu trên PC, Android/iPhone giả lập; báo cáo tách theo thiết bị trong `.hallmark/test-results/`. `test:cadence` đo riêng FPS, khoảng ngắt và tác vụ chặn giao diện; điện thoại dùng CPU slowdown 4×. Chạy phép đo FPS riêng, không đồng thời với các bài trình duyệt khác. Các mô phỏng không thay thế kiểm tra camera, Safari hoặc lưu/in trên điện thoại thật.

## Chạy bản production

```powershell
npm run build
npm start
```

## Tài liệu

- [Thiết kế tổng thể](docs/photobooth-christmas-design.md).
- [Frontend](docs/frontend.md).
- [Backend và hạ tầng](docs/backend.md).
- [Korean Soft Beauty: cách dùng, pipeline và file thay đổi](docs/korean-soft-beauty.md).
- [Chụp cùng Meme: thư viện, tải PNG và in](docs/meme-mode.md).
- [Ba kiểu frame và cách lưu/in](docs/frame-styles.md).

Giao diện ban đầu được xây bằng [Hallmark](C:/Users/Admin/.agents/skills/hallmark/SKILL.md), sau đó được trau chuốt theo hướng Noel cổ điển bằng [Impeccable](C:/Users/Admin/.agents/skills/impeccable/SKILL.md). Lượt chỉnh giao diện giữ nguyên xử lý ảnh và khung PNG. Các ô trống chờ ảnh thật từ camera; không dùng ảnh minh họa.
