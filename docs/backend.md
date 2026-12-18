# Backend — Phạm vi máy chủ cho Photobooth Giáng sinh

> Cập nhật 18/12/2026: phần dưới mô tả phạm vi ban đầu, vẫn áp dụng cho chụp thường và meme. Chế độ **Chụp cùng bạn bè từ xa** bổ sung Next.js API + Supabase DB/Storage riêng tư, lưu PNG đã xử lý trong 48 giờ. Xem [thiết kế](./remote-photobooth-design.md) và [cấu hình triển khai](./remote-deployment.md). Không còn áp dụng cam kết “không upload” cho chế độ từ xa.

Ngày cập nhật: 10/12/2026 (Asia/Saigon).

Trạng thái: Ứng dụng Next.js đã được triển khai trong repo và chạy cục bộ; bản đầu chưa có backend nghiệp vụ hoặc dịch vụ xử lý ảnh riêng. Chưa triển khai hosting công khai.

Đọc cùng [thiết kế tổng thể](./photobooth-christmas-design.md) và [đặc tả frontend](./frontend.md).

## 1. Quyết định kiến trúc

Stack ứng dụng dùng **Next.js App Router + TypeScript**. Phần camera, đếm ngược, chuyển trắng đen, ghép khung và tạo PNG chạy trong trình duyệt.

Việc tách tài liệu frontend/backend phục vụ bàn giao trách nhiệm. Bản đầu chưa yêu cầu hai ứng dụng hoặc hai dịch vụ triển khai riêng.

Next.js có phần render phía máy chủ tùy cách triển khai. Điều đó không đồng nghĩa phải tạo API nhận và xử lý ảnh camera. Cách tổ chức Server/Client Components được mô tả trong [tài liệu Next.js](https://nextjs.org/docs/app/getting-started/server-and-client-components).

## 2. Trách nhiệm phía máy chủ và hosting

| Trách nhiệm | Phạm vi bản đầu |
| --- | --- |
| Phân phối website | Cung cấp trang và tài nguyên của ứng dụng Next.js theo cách triển khai được chọn. |
| Tài nguyên giao diện | Phân phối JavaScript, CSS, font và tài nguyên SVG/khung. |
| HTTPS | Website công khai dùng HTTPS để đáp ứng điều kiện truy cập camera. |
| Xử lý ảnh camera | Không có; ảnh được xử lý trên thiết bị. |
| API nghiệp vụ | Chưa cần. |
| Cơ sở dữ liệu và kho ảnh | Chưa cần. |
| Dịch vụ Python | Chưa cần. |

Camera cần môi trường an toàn và quyền do người dùng cấp, theo [tài liệu `getUserMedia()`](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia). Chỉ xin quyền video, không xin microphone.

Chưa chọn nhà cung cấp hosting hoặc cấu hình triển khai Next.js cụ thể. Quyết định này thuộc bước triển khai sau khi đã xác định cấu trúc ứng dụng.

## 3. Ranh giới dữ liệu

Luồng trao đổi với website: **trình duyệt tải trang và tài nguyên khung → người dùng chụp/xử lý trong trình duyệt → tạo PNG trên thiết bị → người dùng lưu file**.

- Không gửi ảnh gốc, ảnh trắng đen hoặc thành phẩm lên máy chủ.
- Không có endpoint upload ảnh hoặc API ghép ảnh trong phạm vi bản đầu.
- Không lưu ảnh vào cơ sở dữ liệu, kho tệp, nhật ký hoặc công cụ phân tích.
- Việc giữ ảnh đã chụp trong phiên khi camera bị lỗi là trách nhiệm của frontend.
- Không có yêu cầu khôi phục ảnh từ máy chủ sau khi tải lại hoặc đóng trang.

Nhật ký hosting chỉ phục vụ vận hành thông thường; không bổ sung nội dung ảnh vào dữ liệu ghi nhận.

## 4. Tài nguyên khung và khả năng xuất ảnh

Ưu tiên phân phối tài nguyên khung cùng website. Nếu dùng nguồn khác, cần cấu hình quyền truy cập tài nguyên phù hợp để ảnh có thể được ghép và xuất từ Canvas.

Canvas có thể bị chặn đọc/xuất nếu chứa tài nguyên ảnh khác nguồn không có quyền CORS; xem [tài liệu MDN](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Pixel_manipulation_with_canvas).

Frontend chỉ bắt đầu phiên sau khi tài nguyên bắt buộc đã sẵn sàng. Khi tải tài nguyên thất bại, hiển thị trạng thái thử lại; không chuyển sang dùng máy chủ ghép ảnh như một phương án ngầm.

## 5. Độ ổn định và bảo trì

- Camera và thao tác xuất PNG không phụ thuộc một API xử lý ảnh từ xa.
- Khả năng tải trang, font và tài nguyên khung phụ thuộc hosting; cần kiểm tra tài nguyên trước khi chụp.
- Quy mô hiện tại là sử dụng cá nhân/nhóm nhỏ; chưa có yêu cầu tải đồng thời hoặc cam kết độ sẵn sàng cụ thể.
- Không thêm cơ sở dữ liệu, hàng đợi xử lý hoặc dịch vụ Python khi chưa có yêu cầu mới được xác nhận.
- Nếu sau này cần backend nghiệp vụ, cập nhật đặc tả và ranh giới dữ liệu trước khi triển khai, giữ rõ sự thay đổi so với cam kết xử lý trên thiết bị.

## 6. Tiêu chí kiểm tra phía máy chủ và triển khai

1. Website công khai truy cập được qua HTTPS và có thể xin quyền camera trên trình duyệt mục tiêu.
2. Tải được đầy đủ JavaScript, CSS, font và tài nguyên khung.
3. Tài nguyên khung ghép vào Canvas và xuất PNG được, không gặp lỗi quyền truy cập khác nguồn.
4. Kiểm tra mạng xác nhận quá trình chụp, ghép và tải ảnh không gửi nội dung ảnh lên máy chủ.
5. Kiểm tra nhật ký và cấu hình công cụ phân tích để xác nhận không thu thập ảnh camera.

Các tiêu chí về tài nguyên và không upload ảnh đã được kiểm tra ở môi trường cục bộ; xem [kết quả kiểm tra](./verification.md). HTTPS trên hosting công khai chưa được kiểm chứng vì chưa triển khai website ra ngoài.

## 7. Cấu hình hiện có

`next.config.ts` cấu hình quyền camera cùng nguồn, tắt quyền microphone, `X-Content-Type-Options: nosniff` và `Referrer-Policy: strict-origin-when-cross-origin`. Ứng dụng không có API nhận ảnh, cơ sở dữ liệu hay dịch vụ Python.

Phông chữ và tài nguyên khung được phục vụ cùng ứng dụng. Next.js chịu trách nhiệm phân phối trang và tài nguyên; nội dung ảnh camera ở lại trong trình duyệt.
