# Bật màu — Korean Soft Beauty

Cập nhật: 11/12/2026. Preset `koreanSoftBeauty` được chỉnh theo ảnh studio Life4Cuts mới, giữ camera, crop, khung và luồng lưu ảnh hiện có.

## Cách dùng

Bấm **Bật màu** phía trên bên phải camera. Mặc định **Tắt**, dùng Vintage B&W Film. Khi bật, preview và ảnh chụp mới dùng bộ màu studio sạch. Có thể đổi trong lúc đếm; lựa chọn tại lúc lấy hình quyết định bộ lọc. Đổi nút không xử lý lại ảnh đang duyệt hoặc đã giữ; chụp lại để áp dụng recipe mới.

Ảnh riêng, dải ảnh, ZIP và chế độ Meme tái sử dụng PNG đã duyệt. Màu và hạt không bị áp lại khi tải hoặc in.

## Phân tích ảnh tham chiếu

Nguồn `codex-clipboard-272bc07f-0302-4560-bb98-5198516a9b46.png`, 735 × 985 PNG, 730.731 byte; SHA-256 `36c07661f9a8344376605820b883ada80755f9bda357a9965bd239f3773fa22c`. Ảnh gốc được giữ nguyên, không đưa vào `public/` hoặc upload.

| Vùng được lấy mẫu riêng | Đặc điểm |
| --- | --- |
| Nền navy | RGB khoảng [27–32, 41–46, 68–73], tối và còn sắc xanh. |
| Áo đen | Khoảng [15–18, 15–17, 19–22], sâu, gần trung tính, hơi lạnh nhẹ. |
| Tóc | Trung vị khoảng [26, 26, 29], vẫn tách sợi và vùng phản sáng. |
| Da | Má khoảng [222, 183, 165], cánh tay [203, 174, 155], trán [241, 201, 178]: đào/kem ấm tự nhiên, không phủ hồng toàn ảnh. |
| Vải xám | Khoảng [99, 98, 102], gần trung tính. |
| Chất liệu | Rất sạch; highpass RMS các mảng nền phẳng chỉ khoảng 0.14–0.20 trên ảnh tham chiếu đã thu nhỏ. |

Viền kem thuộc khung, nền navy thuộc cảnh thật: không lấy hai vùng đó để phủ vàng hoặc nhuộm xanh toàn ảnh webcam. Không thay nền, chuyển bố cục hai cột hoặc thêm chữ Life4Cuts vào website. Chỉ dùng mẫu làm hướng màu và texture.

Không có cặp ảnh camera thô và ảnh mẫu sau xử lý, nên đây là recipe theo phong cách tham chiếu, không phải phép hiệu chuẩn để mọi webcam cho cùng RGB. Ánh sáng/phông thật tiếp tục ảnh hưởng kết quả.

## Recipe hiện tại

| Tham số | Giá trị |
| --- | --- |
| Exposure / contrast | 1.035 / 1.04 |
| Saturation / skin saturation | 0.96 / 0.90 |
| Shadow lift | 0.004 |
| Skin brightening | 7.5%, giảm ở highlight và cạnh mạnh |
| Shadow / midtone tint | [0, 0, 0], bỏ ám plum/rose của bản cũ |
| Skin cream tint | [0.004, 0.003, -0.001], rất nhẹ |
| Soft toe | 0.035, nối trơn bằng đường cong mũ để giữ chi tiết gần đen |
| Highlight shoulder | Bắt đầu 0.80, compression 1.6 |
| Glow | 0.3%, không thêm blur toàn ảnh |
| Làm mịn | Trộn tối đa 38% theo mặt nạ màu da và bảo vệ cạnh |
| Tăng nét | Hai dải 0.65 / 0.35, tổng bù tối đa 7/255, giới hạn theo cực trị nguồn |
| Hạt thành phẩm | RMS danh định 1.1/255, giới hạn ±3/255, kích thước 0.8 px tại bề rộng 920 px |

Màu được xử lý tại cùng tọa độ pixel; cố ý thay RGB, giữ alpha và kích thước. Không dựng lại khuôn mặt, tóc, kính, cơ thể, tư thế hoặc biểu cảm. Lượt làm sáng/mịn tự nhiên chỉ tăng hệ số sáng da 4.5% → 7.5% và trộn mịn 28% → 38%; giữ nguyên vùng nhận diện da, bảo vệ cạnh/highlight, bão hòa da, độ nét và hạt. CPU, GPU và worker cùng đọc settings này, không thêm lượt xử lý hoặc tăng số mẫu shader.

Mặt nạ da là heuristic màu/độ tương phản, không phải phân vùng khuôn mặt. Vật thể có màu gần da có thể nhận một phần xử lý tương tự. Không dùng AI tạo sinh, nhận diện danh tính hoặc biến dạng ảnh.

## Preview, ảnh chụp và tải file

`photo-processing.ts` và `korean-beauty-shader.ts` dùng cùng settings và công thức, gồm soft toe mới. Preview WebGL chạy theo camera, không đọc pixel về CPU. Khi không có GPU, video CSS gần đúng brightness/contrast/saturation; PNG vẫn dùng đủ bộ xử lý.

Camera lấy hình từ video nguồn, crop 4:3 và mirror một lần. Beauty giữ độ phân giải vùng cắt gốc (ví dụ 1920 × 1440), không phóng lớn nguồn thấp. Bộ lọc chạy một lần trước mã hóa PNG; hạt rất nhẹ được thêm sau tăng nét, chỉ trong ảnh chụp. Preview không thêm hạt chuyển động.

### Giảm khựng khi chuyển động và sau khi chụp

- Preview màu dùng bề rộng CSS tối đa 720 px, không nhân theo DPR. Khi mất hơn khoảng 15% callback hoặc mất trung bình trên 10 ms để gửi/lệnh vẽ một frame, giảm hệ số độ phân giải từng bước 1 → 0.8 → 0.6 (sàn 320 px). Kiểm tra theo cửa sổ ít nhất 1.2 giây; chỉ tăng lại một bước sau 10 giây ổn định. Recipe shader vẫn nguyên; PNG không bị giảm kích thước.
- Hook đăng ký callback tiếp theo trước khi vẽ, không lọc callback video bằng `currentTime` đã làm tròn. Dùng `mediaTime`/`presentedFrames` để theo dõi frame theo [tài liệu requestVideoFrameCallback](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback); camera nguồn chậm mà không bỏ callback không bị hiểu nhầm là GPU quá tải.
- `photo-worker.ts` gửi ArrayBuffer bằng transfer sang `photo-processing.worker.ts`. Worker chạy chính `applyPhotoFilter` cũ với preset/seed tại lúc chụp, rồi xuất PNG bằng OffscreenCanvas. Trình duyệt thiếu OffscreenCanvas vẫn lọc trong worker, trả pixel đã xử lý để mã hóa PNG trên giao diện, không lọc lần hai.
- Khi Worker lỗi hoặc không hỗ trợ, dùng lại canvas nguồn đã đóng băng lúc bấm chụp; không lấy một frame camera muộn hơn. Đường dự phòng này vẫn có thể đứng một nhịp do xử lý CPU trên luồng chính. Worker được tái sử dụng giữa các ảnh; mỗi yêu cầu có ID/timeout riêng.
- `test:color-performance` dùng camera tổng hợp 1920 × 1440, kiểm tra nhịp preview, giảm/phục hồi độ phân giải bằng metadata bỏ frame giả lập, worker thật, thiếu OffscreenCanvas và worker từ chối buffer đã transfer. Không dùng webcam thật; không bảo đảm cùng FPS trên mọi camera/điện thoại.

Hạt có seed cố định theo timestamp mỗi lần chụp, cộng cùng một offset nguyên vào ba kênh RGB và giới hạn headroom chung. Chênh lệch RGB, alpha và tọa độ giữ nguyên trong bước hạt. Hai preset trắng đen giữ nguyên hash; khung thường, khung meme, kích thước ô và export không đổi.

## File liên quan

- `src/lib/photo-processing.ts`: recipe màu, soft toe và mức hạt thành phẩm.
- `src/lib/korean-beauty-shader.ts`: công thức soft toe tương ứng cho GPU; renderer, crop và mirror giữ nguyên.
- `src/lib/frame.ts`: có sẵn cờ bật hạt chỉ khi chụp, không sửa trong lượt chỉnh màu này.
- `scripts/test-korean-beauty.mjs`: palette sạch, navy, da, tone ramp, geometry, tăng nét và hash preset cũ.
- `scripts/test-beauty-grain.mjs`: mức texture nhẹ, tính trung tính, seed và texture khi thu vào khung.
- `scripts/test-beauty-preview.mjs`: CPU/GPU, chụp, duyệt, tải PNG/ZIP và fallback bằng video tổng hợp.

## Kiểm tra

```powershell
npm run test:beauty
npm run test:beauty-grain
npm run test:image
npm run lint
npm run typecheck
npm run build
# Khi ứng dụng đang chạy:
npm run test:beauty-preview
npm run test:color-performance
```

Kiểm tra màu/texture gồm 18 nhóm: đen trung tính có phân biệt mức sáng, da đào nhẹ, highlight còn headroom, nền navy giữ sắc và độ sâu; vị trí cạnh, alpha, độ phân giải và preset trắng đen giữ nguyên. Trên mẫu tổng hợp, hạt RMS 1.13, tối đa 3/255, dịch sáng trung bình -0.001/255; sau thu vào khung RMS khoảng 1.05. Đường biên mạnh giữ nguyên vị trí và tương phản.

Ảnh so sánh kiểm tra gồm cùng một patch tham chiếu qua recipe cũ/mới, giữ cùng kích thước và seed, chỉ dùng để xem texture/cạnh. Vì patch đã được xử lý sẵn, không xem đó là minh chứng hiệu chuẩn từ camera thô. File nguồn, output, kích thước, byte và SHA-256 có trong báo cáo lineage tại `.hallmark/test-results/beauty/clean-recipe-comparison.json`.

Báo cáo máy và ảnh thử nằm trong `.hallmark/test-results/` và bị loại khỏi Git. Chi tiết kết quả tích hợp cuối xem [verification.md](./verification.md). Không dùng webcam thật trong kiểm tra; Safari/iPhone, camera vật lý và thao tác lưu vào ứng dụng Ảnh vẫn cần thử trên thiết bị. Phần mềm giữ chi tiết đã ghi được, không khôi phục chi tiết chưa có từ camera.
