# Kiểm tra Kokobooth

Ngày: 10/12/2026 (Asia/Saigon).

## Kiểm tra toàn bộ PC/điện thoại và khựng khung hình — 14/12/2026

- Đạt 12 lượt kiểm tra chức năng trên PC, Android và iPhone giả lập: luồng chụp/duyệt/chụp lại/gián đoạn, ba frame, meme, lỗi và thử lại, PNG từng ảnh/dải/ZIP, bản in PDF và bộ màu.
- Phát hiện ảnh trắng đen trên điện thoại còn lọc trên luồng giao diện khi hết đếm. Chỉ chuyển nhánh này sang Worker sẵn có; PC trắng đen, recipe màu/độ nét, preview shader, crop, mirror và độ phân giải giữ nguyên.
- Trong mô phỏng CPU 4×, ngắt timer khi xử lý ảnh trắng đen giảm 718 → 139 ms ở Android và 386 → 126 ms ở iPhone. Preview khi đếm khoảng 28–30 fps và theo sát nguồn. PC trắng đen vẫn có tác vụ khoảng 245 ms lúc xử lý ảnh, giữ nguyên theo yêu cầu; không tuyên bố hết mọi khựng trên mọi máy.
- Ba đường Worker thật, thiếu OffscreenCanvas và Worker lỗi đều giữ đúng pixel đối chiếu (sai lệch 0) và độ phân giải của cả trắng đen/màu. Đường dự phòng khi Worker lỗi hoàn toàn vẫn có thể chặn giao diện lâu hơn, khoảng 651 ms cho màu trong fixture.
- Chi tiết phạm vi, số đo, giới hạn và artifact: [báo cáo kiểm tra toàn bộ](./device-audit-2026-12-14.md). Toàn bộ camera là tổng hợp; kiểm tra phone dùng Chrome giả lập, chưa xác nhận native Safari hoặc thiết bị thật.

## Sửa lỗi thành phẩm chỉ có khung trên điện thoại — 14/12/2026

- Theo yêu cầu tiếp theo, chỉ bật bản sửa trên iPhone/iPad/Android. PC giữ preview SVG thường và hàm xuất SVG → Canvas → PNG cũ; nhận diện theo thiết bị, không theo viewport. `test:mobile-export` đối chiếu byte với bộ ghép PC gốc dưới cùng mô phỏng lỗi, cùng các trường hợp Windows, Windows cảm ứng, Mac, Android, iPhone và iPad dùng UA máy tính.
- Trên thiết bị di động, thay bước vẽ một SVG chứa ảnh lồng bằng giải mã PNG/WebP rồi vẽ trực tiếp từng ô. SVG chỉ còn trang trí vector; texture giấy cũng được vẽ riêng. Canvas ghép từng dải 512 px với đệm 64 px mỗi phía, mã hóa PNG liên tục bằng `fflate`, giữ nguyên độ phân giải của cả ba frame.
- Trên điện thoại, chụp thường và meme dùng PNG đã ghép cho bản xem và tải; ZIP thường tái sử dụng chính PNG đó. Trong lúc ghép, chặn lưu/in; nếu lỗi vẫn giữ bốn ảnh và cho thử lại. Hủy tác vụ cũ khi đổi frame để tránh nhiều renderer giữ ảnh giải mã cùng lúc.
- `test:mobile-export` qua: mô phỏng SVG giải mã thành công nhưng bỏ toàn bộ ảnh, tái hiện PNG chỉ còn khung ở luồng cũ. Luồng mới giữ đúng từng nguồn ở tất cả 4/8 ô của ba frame, cả texture giấy, khi đồng thời giới hạn Canvas tối đa 4096 px mỗi cạnh và 16.777.216 pixel. PNG vẫn giữ đủ kích thước gốc; ảnh hỏng bị từ chối, hủy ghép dừng ở band kế tiếp và giải phóng Canvas.
- Sau khi tách thiết bị, `test:frames` qua trên PC với cả ba frame, chụp thường/meme: preview SVG thường giữ đủ ảnh, ZIP giữ bốn ảnh gốc và đúng frame; các ô ảnh không đổi giữa Frame 2/3. Đổi frame nhanh không trả thành phẩm meme cũ; in PDF Frame 2/3 một trang có đủ tám ô.
- `test:memes-browser` qua lỗi Canvas và HTTP 503, giữ ảnh và bộ meme cũ khi thử lại. Từng ô được đối chiếu với đúng nguồn; PNG tải khớp preview, bản in dùng cùng URL và PDF đủ 3240 × 5400 px.
- Luồng UI production được chụp bằng camera tổng hợp, giả lập UA/viewport/touch của Android và iPhone, đồng thời mô phỏng lỗi SVG và giới hạn Canvas. Cả hai hoàn tất bốn lượt riêng, hiện PNG đủ ảnh, tải đúng byte của preview, 1800 × 5400 px; các vùng đối chiếu của cả bốn ô khớp nguồn (sai lệch 0), không lỗi JavaScript. Báo cáo: `.hallmark/test-results/device-photo-flow/results.json`. Đây vẫn là Chrome giả lập thiết bị, không phải Safari bản địa.
- Lint, TypeScript và production build qua. Toàn bộ kiểm tra dùng Chrome với ảnh/camera tổng hợp; viewport nhỏ không thay thế kiểm tra Safari/iPhone và Android thật. Chưa xác minh hộp thoại lưu/in bản địa trên thiết bị vật lý. Báo cáo và ảnh trong `.hallmark/test-results/{mobile-export,frames,memes}/` và `results.json`, không đưa vào Git.

## Da sáng và mịn tự nhiên trong Bật màu — 11/12/2026

- Chỉnh đúng hai hệ số: sáng da 0.045 → 0.075, trộn mịn 0.28 → 0.38. Không đổi nhận diện da theo màu, bão hòa, highlight, công thức bảo vệ cạnh, tăng nét, hạt hoặc luồng worker/preview thích ứng; không thêm AI hay biến dạng khuôn mặt.
- So với snapshot trước chỉnh, mẫu da trung bình [188,139,117] đổi đầu ra [196,152,131] → [199,155,134]; da rất sáng [248,238,228] giữ [249,240,231]. Xám trung tính và nền navy không đổi trên fixture. Nhiễu da sau xử lý giảm RMS 4.260 → 4.014; vẫn còn texture. Lineage/settings hash và số đo: `.hallmark/test-results/beauty/natural-skin-comparison.json`.
- `test:beauty` qua: dải da tối–trung bình–sáng còn phân biệt mức sáng, giữ alpha/độ phân giải, cạnh tối ở nguyên tọa độ, halo giới hạn và cả hai hash trắng đen không đổi. Fixture CPU/GPU qua: màu phẳng khớp RGB, texture lệch tối đa 1/255, độ dốc cạnh khớp, không đọc pixel preview về CPU và phục hồi WebGL được.
- Lint và build production (gồm TypeScript) qua. Kết quả dựa trên ảnh/video tổng hợp, cần xem lại bằng ánh sáng webcam thật để đánh giá cảm giác da; heuristic màu có thể tác động nhẹ tới vật thể màu gần da.

## Giảm khựng preview màu và sau khi chụp — 11/12/2026

- Preview màu bỏ nhân DPR, trần 720 px theo CSS, tự giảm hệ số khi bỏ callback/chi phí gửi frame cao và phục hồi sau 10 giây ổn định. Đăng ký callback tiếp trước khi vẽ, không loại callback video do `currentTime` làm tròn. Không sửa công thức màu, làm mịn/tăng nét, camera constraints hoặc độ phân giải ảnh tĩnh.
- Xử lý ảnh màu và PNG chuyển sang Web Worker dùng buffer transfer; mỗi ảnh có ID/seed lúc chụp. Thiếu OffscreenCanvas vẫn lọc trong worker rồi trả pixel đã lọc để mã hóa; Worker lỗi hoàn toàn thì lấy canvas nguyên bản đã đóng băng để xử lý dự phòng. Không lấy nhầm frame camera sau đó, không lọc hai lần.
- `test:color-performance` qua: preview gần 29.91 fps khớp nguồn, giảm 640 → 512 khi giả lập callback bị bỏ và phục hồi 640 khi ổn định. Worker thật có 84 nhịp timer giao diện trong lúc xử lý, khoảng ngừng timer lớn nhất 79 ms; thiếu OffscreenCanvas 54.8 ms. Đường worker bị từ chối buộc xử lý CPU trên giao diện có khoảng ngừng 627.5 ms. Đây là số đo trên fixture/máy thử, không phải bảo đảm tốc độ mọi thiết bị.
- Ba đường xử lý đều xuất 1920 × 1440, điểm ảnh đối chiếu với recipe cũ có sai lệch 0. Đường dự phòng sau buffer đã transfer/detach vẫn giữ đúng màu/seed/alpha. Không có lỗi JavaScript.
- Đo preview riêng ở DPR 2 với camera tổng hợp: desktop 960 × 720 → 640 × 480 (giảm khoảng 56% pixel shader), điện thoại 528 × 396 → 384 × 288 (giảm khoảng 47%). Cả trước và sau trên máy thử khỏe đều gần 30 fps; không tái hiện được mức khựng từ webcam thật của người dùng. Kết quả nằm trong `cadence-baseline.json`, `cadence-after.json` dưới `.hallmark/test-results/beauty/`.
- `test:beauty-preview` xác nhận worker thật trên ứng dụng production, ảnh màu 1920 × 1440 khớp CPU đầy đủ (sai lệch 0), ảnh riêng/ZIP và dải khung giữ pixel; GPU/CPU texture lệch tối đa 1/255, preview không đọc pixel về CPU. `test:preview` trắng đen qua. Báo cáo: `beauty/results.json`, `beauty/color-performance.json`, `preview-results.json` dưới `.hallmark/test-results/`.
- Lint, typecheck trong build production và `git diff --check` qua. Công thức xử lý ảnh trong `photo-processing.ts` không thay đổi so với commit trước.

## Thu gọn viền Frame 2/3 — 11/12/2026

- Theo xác nhận của người dùng, giảm lề bên 140 → 60, trên 240 → 60, dưới 510 → 140 đơn vị SVG ở cả hai frame và cả hai chế độ. Mỗi ô vẫn 920 × 690 SVG / 1380 × 1035 PNG, giữ nguyên khoảng cách hàng/cột và hệ số xuất 1.5; chỉ cắt giấy dư. PNG mới: thường 1560 × 4575, meme 3000 × 4575. Frame 1 giữ nguyên.
- `test:frames` qua đủ luồng chụp bốn lần đếm, duyệt/giữ, đổi frame, PNG và ZIP. Các ô ảnh ở Frame 2/3 khớp toàn bộ pixel kể cả mép; vùng nội dung khớp Frame 1. Ảnh PNG riêng trong ZIP khớp byte với ảnh đã giữ. Đủ tám ô meme đúng nguồn; bốn meme cố định qua tải, in và đổi frame nhanh.
- Đã kiểm tra riêng cả Frame 2 và 3: bản in dùng chính URL của preview/download, giữ tỉ lệ 3000:4575, PDF A4 một trang chứa đủ ảnh 3000 × 4575. Chưa thử máy in vật lý.
- Đã xem ảnh render thường/meme trên máy tính và điện thoại; không có họa tiết lấn ảnh hoặc tràn ngang. Bốn viewport 320/390/768/1440 qua kiểm tra controls. Không có lỗi JavaScript. Lint, typecheck, build qua; bốn hash SVG Frame 1 trống/đầy thường/meme khớp bản trước khi thu gọn.
- Bằng chứng mới: `.hallmark/test-results/frames/results.json`, `compact-preservation.json`, các PNG `*frame-2*`/`*frame-3*` và hai PDF `meme-frame-2-print.pdf`, `meme-frame-3-print.pdf`.

## Frame 2 giấy trắng ngà — 11/12/2026

- Thay riêng nền Frame 2 theo mẫu giấy trắng ngà mới, thêm viền hồng nhạt và sao nhỏ ở lề trên/dưới. Texture WebP 1024 × 1024, 35.2 KiB, nhúng cùng dữ liệu vào preview và PNG. Mask họa tiết chừa mỗi ô ảnh/meme cộng 12 đơn vị SVG quanh mép.
- `test:frames` qua trên localhost với camera tổng hợp, không có lỗi JavaScript. Hash toàn bộ từng ô 1380 × 1035 pixel ở PNG, gồm cả mép, giống nhau giữa Frame 2 và 3 cho đủ bốn ảnh thường và tám ô meme; họa tiết không lấn nội dung. Kích thước PNG vẫn 1800 × 5400 và 3240 × 5400.
- PNG thường/ZIP giữ đúng frame; ảnh riêng khớp byte ảnh đã giữ. PNG meme Frame 2 khớp byte preview thành phẩm, không chọn lại meme khi đổi frame. Luồng in dùng cùng thành phẩm được kiểm tra hồi quy với Frame 3, gồm URL, CSS in và PDF A4 một trang; chưa thử máy in vật lý.
- Tám hash SVG Frame 1/3 trước và sau thay đổi khớp hoàn toàn, gồm trạng thái trống/đầy và hai chế độ. Không sửa pipeline màu, độ nét, crop hoặc camera.
- Đã xem ảnh render Frame 2 thường/meme trên desktop và điện thoại, gồm 320/390/1440 px; nhóm nút cũng qua kiểm tra 768 px. Review độc lập không phát hiện chồng ảnh hoặc tràn giao diện. `npm run lint`, `npm run typecheck`, `npm run build` và `git diff --check` qua.
- Bằng chứng: `.hallmark/test-results/frames/results.json`, `ivory-preservation.json` và `*frame-2-screen-*.png`; nguồn asset tại [frame-assets.md](./frame-assets.md).

## Bổ sung Korean Soft Beauty

- `test:beauty` qua sáu nhóm CPU: tông màu/da/highlight, giảm nhiễu theo vùng, bảo vệ cạnh, alpha/toạ độ, độ phân giải và preset cũ. Hash của `classic` và `vintage-bw-film` khớp đầu ra trước thay đổi trên mẫu cố định.
- `test:beauty-preview` qua kiểm tra GPU/CPU và tích hợp: tám vùng màu phẳng có sai lệch RGB lớn nhất 0; cùng crop/hướng gương, không đọc pixel preview về CPU, mất/khôi phục WebGL được xử lý.
- Nút mặc định tắt, hoạt động khi chờ, đếm ngược, duyệt và hoàn tất. Đổi OFF → ON trong lúc đếm dùng Beauty ở thời điểm chụp. PNG 1920 × 1440 khớp đúng một lần xử lý CPU; đổi nút không thay ảnh đang duyệt hoặc đã giữ.
- Duyệt/chụp lại và bốn ảnh trộn preset hoạt động. PNG riêng và PNG trong ZIP khớp byte với ảnh đã giữ; dải PNG vẫn 1800 × 5400, sai lệch tại các điểm đối chiếu là 0. Không có lỗi JavaScript hoặc upload ảnh trong lượt thử.
- Kiểm tra riêng khi GPU không có: video CSS tiếp tục chuyển động khoảng 31 khung/giây trên nguồn tổng hợp 30 fps, không có vòng xử lý pixel CPU trong preview. PNG vẫn 1920 × 1440 và khớp CPU Beauty trên các vùng tĩnh. CSS fallback chỉ gần đúng màu/độ sáng, chưa có làm mịn chọn lọc trong preview.
- `test:preview` trắng đen vẫn qua sau khi sửa thời điểm chờ video tổng hợp trong test. `test:e2e` cũ qua cả 14 nhóm trên production cổng riêng, gồm thời gian đếm, lỗi camera, duyệt/chụp lại, PNG/ZIP và fallback. Không dùng webcam thật.
- Nút được đo và xem render tại 320, 390, 640, 768, 881, 920, 1024 và 1440 px: không chạm ảnh, tiêu đề, Santa, tuần lộc/cây thông, nhãn thời gian hoặc controls; không tràn ngang. Nút nằm ngoài luồng bố cục, các phần camera/khung/nút cũ giữ nguyên hình học. `npm run lint` và `npm run build` cuối đều qua, bao gồm TypeScript.
- Chi tiết pipeline, file thay đổi và giới hạn mặt nạ da theo màu: [Korean Soft Beauty](./korean-soft-beauty.md). Báo cáo trong `.hallmark/test-results/beauty/` và `korean-beauty-results.json` (không đưa vào Git).

### Tinh chỉnh nâu ấm và tăng nét sau phản hồi

- Giảm mức nâng sáng toàn ảnh, nâng sáng da và glow; tăng chiều sâu vùng tối. Neutral RGB 128 → [141, 135, 127], thay cho [145, 142, 140]. Mẫu da [188, 139, 117] → [197, 150, 127], tránh mức nâng cũ [211, 162, 140]. Sắc nâu giảm một nửa trên vùng da được nhận diện.
- Tăng nét bằng hai dải chi tiết, bỏ dao động dưới ngưỡng và dùng gradient để hạn chế tăng nhiễu. Giới hạn theo cực trị nguồn ±1/255 để chặn viền gắt. Không thay crop, độ phân giải, khung, vòng đếm hoặc xử lý hai preset trắng đen.
- Mười nhóm CPU qua: cạnh mềm có độ dốc luminance 38.07 → 43.79 (khoảng +15% trên mẫu tổng hợp, đối chiếu cùng grade màu để tách tác động tăng nét); độ lệch chi tiết bổ sung lớn nhất khoảng 4.07/255. Cạnh bước giữ nguyên tọa độ, viền bổ sung chỉ 1/255.
- Nhiễu nhỏ ±2 trên xám giữ RMS 1.555; trên da giảm 1.555 → 1.393. Nhiễu da ±8 giảm RMS 4.85 → 4.22. Mười mức sáng da vẫn phân biệt, không kênh nào đạt 255; highlight còn khoảng trống. Hai hash preset trắng đen khớp bản cũ.
- Bốn nhóm browser qua trên production cổng riêng: sai lệch CPU/GPU trên texture/cạnh mềm lớn nhất 1 mức RGB, trung bình 0.000786; độ dốc cạnh mềm khớp 43.7874. Tám vùng màu phẳng vẫn có sai lệch 0. Preview 17 mẫu texture đạt khoảng 30.0 fps so với nguồn 30.5 fps trong lượt thử, không có đọc pixel preview về CPU.
- PNG Beauty 1920 × 1440 vẫn khớp một lần xử lý CPU; ảnh duyệt/ảnh giữ bất biến khi đổi nút, chụp lại và chọn preset lúc kết thúc đếm đều qua. Dải PNG 1800 × 5400 có sai lệch pixel lấy mẫu 0; tải riêng/ZIP khớp byte. Fallback native tiếp tục chuyển động, dùng CSS mới và chụp đủ hiệu ứng CPU. Không có lỗi JavaScript.
- CPU nguồn 1920 × 1440 đo khoảng 609 ms một lượt xử lý mới trên máy thử; bộ nhớ scratch vẫn khoảng 33 MB. Đây là bước sau khi lấy hình, không chạy cho từng frame preview. Thiết bị yếu hơn có thể cần chờ lâu hơn.
- `npm run test:image`, `npm run lint` và production `npm run build` qua. Các số đo trên mô tả mẫu kiểm tra, không thay thế đánh giá ảnh webcam thật.

### Tông theo ảnh tham chiếu mới và identity-safe-photo-retouching

- Phân tích nguồn 235 × 631 theo từng vùng, tách viền taupe và tường hồng khỏi da/áo/tóc. Tham chiếu SHA-256 `9d0e4070d355c7830e593241e6e07273118cce1625b58e368e75ef015f3ccf26`; không sửa, resize hoặc đưa ảnh tham chiếu vào website. Báo cáo lấy mẫu: `.hallmark/test-results/beauty/reference-palette.json`.
- Chỉ đổi cấu hình và công thức color grading: plum rất nhẹ trong shadow, rose gần trung tính ở midtone, cream trên da sáng, highlight dịu và màu ít bão hòa. Dùng phép tính RGB xác định, không AI tạo sinh hoặc chuyển bố cục. RGB thay đổi có chủ đích; cấu trúc khuôn mặt, hình học và vị trí pixel giữ nguyên.
- So sánh với bản sao code trước lượt chỉnh: toàn bộ hàm CPU làm mịn/tăng nét và phần GPU spatial/renderer giữ nguyên byte. Báo cáo `.hallmark/test-results/beauty/identity-safe-grade-audit.json` ghi hash trước/sau, không tuyên bố RGB ở vùng mặt giống bản nguồn.
- Mười hai nhóm CPU qua: tám anchor màu khớp recipe, xám 24 → [30, 26, 31], xám 128 → [134, 132, 133], da [188, 139, 117] → [195, 148, 126], tường rose [175, 137, 152] → [183, 146, 157]. Không thay nền xanh thành hồng; ramp da còn chi tiết và highlight headroom. Các vùng chuyển tông liên tục, mức đổi RGB lớn nhất 0.259/255 khi tăng đầu vào 1/1024. Thứ tự xử lý/vị trí không đổi kết quả hàm grade; alpha và tọa độ cạnh được giữ. Cạnh mềm có độ dốc 38 → 43 với grade mới, hard-edge halo 1 mức.
- Bốn nhóm browser qua trên production cổng riêng. CPU/GPU sai lệch lớn nhất 1 mức RGB trên vùng màu phẳng và texture; độ dốc cạnh mềm 43 khớp. Preview 30.49 fps so với nguồn 30.49 fps, không đọc pixel về CPU. PNG 1920 × 1440 khớp xử lý một lần; dải 1800 × 5400 có sai lệch pixel lấy mẫu 0; PNG riêng và ZIP khớp byte. Duyệt/chụp lại/đổi preset trong lúc đếm và ảnh đã giữ vẫn hoạt động, không có lỗi JavaScript.
- Video fallback vẫn chuyển động khoảng 31 fps; PNG dùng đủ grade CPU. Lint, TypeScript trong production build, test ảnh cũ và hai hash preset OFF đều qua. Màu trên camera thật còn phụ thuộc nguồn sáng/cân bằng trắng; các fixture xác nhận recipe và pipeline, không chứng minh khớp tuyệt đối một ảnh camera gốc chưa được cung cấp.

## Môi trường

- Next.js 16.5.1, Node.js 24.21.0, npm 11.19.0 trên Windows.
- Chrome headless với camera giả lập của Chromium; không dùng camera hoặc ảnh riêng của người dùng.
- Các phiên bản package cụ thể nằm trong `package-lock.json`.

## Kiểm thử chức năng

Lệnh chạy: `npm run test:e2e`, với ứng dụng đang chạy cục bộ.

| Nội dung | Kết quả |
| --- | --- |
| Từ chối quyền camera | Có thông báo thử lại, chưa bắt đầu chụp. |
| Tạm dừng giữa lượt đếm | Lượt đếm cũ bị hủy, không chụp ngầm sau khi dừng. |
| Bốn ảnh riêng biệt | Đúng bốn ảnh, nội dung các khung hình khác nhau. |
| Mỗi ảnh có lượt 5 giây riêng | Lượt kiểm tra sau tối ưu: 5363, 5381, 5338 và 5375 ms, gồm thời gian ghi/xử lý ảnh. |
| Giải phóng camera | Camera được dừng sau ảnh thứ tư. |
| PNG thành phẩm | Tải được file 1800 × 5400 pixel; bốn ảnh trung gian dùng PNG, giữ tông trắng đen nâu ấm và texture vintage; khung đỏ và nền giấy vẫn có trong file. |
| Rời tab và mất camera | Với các sự kiện gián đoạn được giả lập, ảnh đã chụp được giữ lại; kết nối lại và chụp đủ các lượt còn thiếu. |
| Chụp lại | Cần xác nhận trước khi xóa ảnh phiên hiện tại. |
| Riêng tư và runtime | Không phát hiện nội dung ảnh được gửi qua mạng hoặc lỗi JavaScript trong luồng đã kiểm tra. |
| Chiều ngang điện thoại | Không tràn ngang ở viewport kiểm tra. |

Báo cáo máy đọc được, ảnh chụp giao diện và PNG từ camera giả lập nằm trong `.hallmark/test-results/`. Các tệp này được loại khỏi Git và có thể tạo lại bằng lệnh kiểm thử.

## Kiểm tra thiết kế

Hallmark `sloplint --render --scope app` kiểm tra giao diện ở các chiều rộng từ 320 đến 1920 pixel và tạo ảnh chụp desktop/điện thoại. Có một lượt review độc lập theo skill, phát hiện độ tương phản trên hình camera sáng. Đã sửa bằng nền đậm cục bộ cho số đếm và các nhãn, sau đó reviewer xác nhận đã giải quyết.

Lượt sweep cuối trên bản production: **0 FAIL, 0 REFLEX, 0 WARN**. Có năm ảnh chụp từ render tier. Các lệnh `npm run lint`, `npm run typecheck` và `npm run build` đều thành công.

## Cập nhật chất ảnh theo tham chiếu

`npm run test:image` đã kiểm tra: RGB chuyển về cùng một kênh xám, giữ alpha, vùng đen sâu hơn, vùng sáng tách rõ, vùng giữa vẫn còn chi tiết, mặt phẳng không bị thêm họa tiết, tăng nét có giới hạn và không phóng lớn đầu vào thấp trước khi xử lý. Có kiểm tra vùng cắt cho camera ngang và dọc.

Lượt cập nhật classic trước đó đã qua sáu nhóm kiểm tra trên production, bao gồm ảnh chụp PNG và file thành phẩm 1800 × 5400. Các nguồn kiểm tra là camera giả lập và ảnh tổng hợp; chưa có ảnh màu gốc từ webcam thực tế để đối chiếu chất ảnh trên khuôn mặt người dùng.

Ảnh chụp ở `.hallmark/shots/`. Báo cáo sweep tại `.hallmark/lint-report.txt`.

## Preset Vintage B&W Film

- Bổ sung `vintage-bw-film` và đặt mặc định cho lượt chụp mới. Classic được kiểm tra đối chiếu từng pixel giữa hàm cũ và dispatcher mới, kết quả giống nhau.
- `npm run test:image` qua các kiểm tra: đường cong tăng đơn điệu, giữ phân biệt vùng tối, highlight còn headroom, tint nâu ấm giảm ở vùng trắng, grain trung tính có giới hạn, vignette nhẹ đối xứng, giữ cạnh/alpha/độ phân giải, seed lặp lại và bộ đệm preview khớp bộ xử lý ảnh tĩnh.
- Lượt bổ sung preset ban đầu đã qua **bảy nhóm** `npm run test:e2e`. Canvas preview có tint ấm; bốn ảnh khác nhau được ghi sau bốn lượt đếm riêng. PNG 1800 × 5400 giữ nguyên pixel ảnh đã xử lý tại các điểm lấy mẫu, sai lệch RGB lớn nhất **0**, cùng khung màu hiện có. File thử khoảng 10.5 MB; grain khiến PNG lớn hơn ảnh ít texture.
- Bài kiểm tra gián đoạn chấp nhận việc trình duyệt có thể giữ hoặc tự ngắt camera khi ẩn tab, rồi kiểm tra độc lập sự kiện track kết thúc và kết nối lại. Cả hai trường hợp đều phải giữ ảnh đã chụp và hoàn thành các lượt còn thiếu.
- `npm run lint`, `npm run typecheck` và `npm run build` thành công. Không đổi hình học SVG, vùng cắt hoặc kích thước xuất.
- Review thị giác độc lập đã đối chiếu ảnh thử cục bộ với tham chiếu: sắc trắng ngà/nâu đen, grain và độ mềm gần hướng mong muốn, không thấy ám vàng mạnh hoặc halo gắt. Ảnh thử khuôn mặt vốn đã trắng đen và có độ phân giải thấp, nên chỉ xác nhận hướng tông/texture, chưa xác nhận chất da từ webcam màu.
- Bộ xử lý CPU 640 × 480 ban đầu mất khoảng 18–22 ms mỗi ảnh sau warmup trong Chromium trên máy này. Giới hạn preview 12 fps của bản đó đã được bỏ trong cập nhật WebGL bên dưới; không thay đổi kích thước ảnh chụp hoặc PNG cuối.

## Cập nhật độ mượt và độ nét

- Preview chuyển sang WebGL và chạy theo khung hình mới của camera, không còn giới hạn 12 fps. Trong lượt kiểm tra Chromium cuối, preview đạt **19.99 fps**, đúng bằng nguồn camera giả lập **19.99 fps**; số lần đọc pixel Canvas về JavaScript trong lúc canh hình là **0**. Đây là tốc độ đo trên nguồn giả lập 20 fps, không phải cam kết FPS của webcam thật.
- `npm run test:preview` qua kiểm tra shader bằng video tổng hợp, vùng cắt, mirror đúng một lần, hướng trên/dưới, giới hạn preview trên mobile và phục hồi context GPU. Sai lệch lớn nhất giữa trung bình RGB các mảng màu CPU/GPU là **0.195/255**. Texture/glow trên GPU là bản xấp xỉ, không khớp từng pixel với ảnh tĩnh.
- `npm run test:image` kiểm tra bản vintage nét hơn: cạnh mờ có độ dốc 52.4375 thay vì 48.9375 ở baseline chỉ đổi tông, tăng khoảng **7.15% trên mẫu tổng hợp này**; overshoot tối đa khoảng **8.375/255**. Nhiễu đầu vào ±1 không bị khuếch đại trong mẫu kiểm tra. Vẫn giữ vị trí cạnh, chi tiết vùng đen/sáng, alpha và độ phân giải; classic không đổi.
- Camera ưu tiên 30 fps và thử autofocus/phơi sáng/cân bằng trắng liên tục khi được thiết bị công bố hỗ trợ. Mock đã kiểm tra driver từ chối, camera dừng, thiếu API và controls không hỗ trợ; các trường hợp đó không chặn mở camera.
- `npm run test:e2e` cuối qua **chín nhóm**, gồm video dự phòng khi không có GPU, tạm dừng trong lúc mã hóa PNG bất đồng bộ, bốn lượt riêng, gián đoạn/kết nối lại và tải PNG 1800 × 5400. File thử 10,035,733 byte; sai lệch pixel ảnh đã xử lý so với vùng tương ứng trong PNG là **0** tại các điểm lấy mẫu. Mọi vùng ảnh đều được đối chiếu với ảnh nguồn; hình fake-camera chuyển động có thể để một vùng lấy mẫu gần như đồng màu.
- `npm run lint`, `npm run typecheck` và `npm run build` thành công. Tông vintage, khung, crop và kích thước xuất được giữ; thay đổi chủ yếu là độ mượt preview, độ nét và mức blur/glow/grain.

## Tinh chỉnh giao diện với Impeccable

- Người dùng chọn hướng Noel cổ điển, ấm áp; giữ bảng màu kem–đỏ–xanh và chỉ chỉnh trình bày. Các file `photo-processing.ts`, `photo-preview.ts`, `frame.ts`, `use-photobooth.ts`, `use-filtered-preview.ts` được đối chiếu SHA-256 trước/sau và không đổi.
- Đã xem ảnh render tại 1440, 768, 390 và 320 px. Không tràn ngang; chiều rộng/cao vùng camera và dải ảnh bằng bản trước ở cả bốn kích thước. Nút chụp hiển thị trong viewport kiểm tra 1280 × 800, 390 × 844 và 320 × 800.
- Các cặp màu chữ được đo đạt ngưỡng AA: tiêu đề 6.37:1, nút chính 6.46:1, chữ trên thảm xanh 6.99:1, chữ phụ thấp nhất 5.06:1. Hướng dẫn mở/đóng bằng bàn phím và không vượt mép màn hình ở ba viewport kiểm tra.
- `npm run lint`, `npm run typecheck` và `npm run build` qua. `npm run test:e2e` qua chín nhóm trên production ở cổng kiểm tra riêng, bao gồm bốn lượt sau 5418, 5429, 5400 và 5404 ms; PNG 1800 × 5400 có sai lệch pixel lớn nhất 0 tại các điểm đối chiếu.
- Thiết bị giả lập Chromium tự kết thúc track trong hai lượt kiểm tra dài, kể cả trên production. Bài kiểm tra quyền và fallback vẫn dùng API/thiết bị giả gốc; chuỗi chụp dài chuyển sang video tổng hợp `canvas.captureStream(30)` qua helper chỉ dùng trong test. Không sửa logic camera hoặc xử lý ảnh của ứng dụng. Nguồn này không thay thế kiểm tra webcam vật lý.
- Ảnh giao diện và kết quả tương phản/bàn phím lưu trong `.impeccable/shots/`; nguồn camera kiểm tra vẫn hoàn toàn tổng hợp, không dùng camera hoặc ảnh riêng của người dùng.

## Giới hạn của kiểm chứng

- Chưa kiểm tra camera vật lý trên laptop, iPhone hoặc Android.
- Viewport điện thoại trong Chromium không thay thế cho kiểm tra Safari trên iPhone.
- Các sự kiện đổi visibility và mất camera được phát sinh có kiểm soát trong kiểm thử, chưa thay thế việc ngắt camera hoặc khóa màn hình thật.
- Chưa triển khai HTTPS trên hosting công khai.
- Hiệu năng trên điện thoại phổ thông và thao tác lưu vào ứng dụng Ảnh cần kiểm tra bằng thiết bị thật.

Không xem các kiểm tra tự động này là cam kết cho mọi trình duyệt hoặc mọi thiết bị.
## Kiểm tra bổ sung: trang trí cạnh trang Noel

- Đã kiểm tra render ở các bề rộng 1920, 1440, 1366, 1280, 1024, 880, 768, 640, 390 và 320 px bằng Chrome headless. Không sử dụng camera thật.
- Không tràn ngang, không có lỗi JavaScript; minh họa không chạm camera, controls, tiêu đề, nhãn vùng hoặc footer. Bật/tắt lớp trang trí không làm thay đổi tọa độ/kích thước của intro, camera, controls, dải ảnh hay footer.
- Menu “Cách chụp” vẫn mở và hiển thị trên các lớp nội dung. Trang trí có `aria-hidden`, alt rỗng, `pointer-events: none`, không có animation.
- `lint`, `typecheck` và production `build` đều đạt. SHA-256 của bộ xử lý ảnh, GPU preview, khung xuất, camera hook và preview hook khớp trước thay đổi.
- Ảnh render và báo cáo chi tiết: `.impeccable/shots/christmas-{width}.png`, `.impeccable/shots/christmas-checks.json` (không đưa vào Git).

### Santa bám góc và thêm tuyết

- Kiểm tra lại 11 bề rộng: 1920, 1440, 1366, 1280, 1120, 1024, 880, 768, 640, 390 và 320 px. So sánh với số đo đã lưu: camera, controls, dải ảnh, nút và footer giữ nguyên tọa độ/kích thước trên bốn viewport có baseline.
- Đối chiếu vị trí từng bông tuyết với camera (tính cả khoảng viền 8 px), thảm dải ảnh, nhãn, nút, thông báo và footer. Không giao nhau; Santa chỉ tựa trên viền và không che vùng preview.
- Mở preview GPU với nguồn camera tổng hợp tại 1440 và 320 px; camera hiển thị bình thường, nhãn trạng thái không lấn minh họa. Không dùng webcam thật.
- Báo cáo và ảnh: `.impeccable/shots/snow-corner-checks.json`, `snow-corner-{width}.png`, `snow-corner-live-{width}.png`. Các file xử lý ảnh/khung/camera vẫn giữ SHA-256 cũ. `lint` và production `build` qua (bao gồm kiểm tra TypeScript).

## Duyệt từng ảnh và tải ảnh riêng / trọn bộ

- `npm run lint` và production `npm run build` đạt, bao gồm TypeScript. Kiểm thử E2E chạy trên bản production ở cổng riêng bằng camera giả/tổng hợp; cả 14 nhóm đều qua.
- Giữ màn hình duyệt hơn 5 giây không chụp thêm, không đưa ảnh chưa duyệt vào dải. Chụp lại ảnh thứ hai không thay ảnh đầu đã giữ; bấm giữ/chụp lại hai lần liên tiếp không tạo ảnh hoặc chuỗi đếm trùng. Mỗi lượt chụp lại vẫn đếm đủ 5 giây.
- Ngắt camera trong lúc duyệt vẫn giữ đúng PNG đang xem. Giữ khi offline thêm ảnh đúng một lần, sau đó kết nối lại để tiếp tục. Gián đoạn lúc đếm và lúc mã hóa PNG không ghi ảnh đã hủy.
- Ảnh thứ tư vẫn ở màn duyệt và giữ camera để có thể chụp lại; chỉ sau khi giữ mới hoàn tất và giải phóng camera.
- Cả bốn file PNG tải riêng khớp byte với nguồn đã giữ, 1380 × 1035 px trên nguồn tổng hợp đang kiểm tra. Kích thước camera thật thấp hơn vẫn theo nguồn, không phóng lớn.
- Dải PNG vẫn 1800 × 5400 px, có đầy đủ khung màu; sai lệch pixel lớn nhất tại các điểm đối chiếu là 0. ZIP có đúng năm PNG: dải ảnh và bốn ảnh riêng khớp byte. Không có yêu cầu upload ảnh hoặc lỗi JavaScript.
- Màn hình duyệt và hoàn tất được đối chiếu thêm tại 320, 390, 768, 881, 920, 1024 và 1440 px: không tràn ngang hoặc che ảnh; các liên kết tải ảnh riêng cao 64–66 px, nút ZIP cao 48 px và nhãn không bị cắt. Hai nút quyết định cùng chiều cao khi chữ xuống dòng. Ảnh và số liệu: `.hallmark/test-results/{review,complete}-{desktop,mobile}.png`, `results.json`, `.impeccable/shots/review-responsive-check.json`. Webcam và thao tác lưu trên iPhone/Android vật lý chưa được kiểm chứng.
- Bộ lọc trong `photo-processing.ts`, shader `photo-preview.ts`, khung/xuất ảnh `frame.ts` và hook preview không thay đổi; chỉ thay vòng điều phối chụp, bổ sung UI duyệt và lưu file ZIP ở client.


## Ba lựa chọn Frame 1 / 2 / 3 (11/12/2026)

- Thay tiêu đề dải ảnh bằng nhóm ba nút 44 px, dùng được bằng bàn phím. Đã xem render 320, 390, 768 và 1440 px: không tràn ngang/chồng nút/bộ đếm. Camera và kích thước bản xem không đổi; hàng điều khiển cao thêm 20 px nên thảm khung dịch xuống tương ứng.
- Frame 1 giữ nguyên SVG cũ: renderer được đối chiếu bốn hash (trống/đầy, thường/meme). Frame 2 nền đen than `#2d2c27`; Frame 3 texture burgundy WebP thật, 1024 × 1024, khoảng 194.5 KiB. Nguồn ảnh được tạo riêng theo mẫu, có [prompt, lineage và hash](./frame-assets.md), nhúng data URL để preview/export dùng cùng chất liệu.
- `test:frames` qua ba nhóm E2E: hai lượt camera tổng hợp, mỗi lượt bốn ảnh với đếm đủ 5 giây; đổi frame trong đếm/duyệt/hoàn tất giữ nguyên PNG. PNG thường 1800 × 5400 có đúng nền, các vùng ảnh giữa khung 2/3 khớp; ZIP chứa dải đúng frame và bốn PNG nguồn nguyên byte. Frame 1 giữ hiệu ứng đèn cũ nên phép so sánh ảnh loại vùng glow ở sát mép.
- Meme giữ đúng bốn ID/URL riêng biệt qua mọi lựa chọn frame, không random lại. PNG 3240 × 5400 đủ tám ô; đổi nhanh 3 → 2 → 1 → 3 chờ đúng thành phẩm cuối, không lộ URL đã thu hồi. Tải PNG khớp byte với preview và print dùng cùng URL; PDF A4 một trang nhúng đủ độ phân giải. Số yêu cầu probe ảnh thêm trong bài test dùng để đối chiếu pixel, không phải web tải thêm bộ meme.
- Bài `test:memes-browser` cũ chạy lại qua cả ba nhóm, gồm lỗi HTTP 503, lỗi mã hóa composite và retry giữ ảnh/bộ meme. `test:memes`, `test:image`, lint, typecheck, production build và diff check qua.
- Review độc lập xác nhận renderer/UI và xử lý URL; bổ sung khóa tải/chụp lượt mới trong lúc mở print để không xóa ảnh khi chờ decode. Đã xem ảnh PNG thật và screenshot meme desktop/320 px, đủ tám ảnh và texture đúng hướng mẫu. Chưa thử máy in vật lý hoặc hộp thoại in trên điện thoại.
- Báo cáo/ảnh trong `.hallmark/test-results/frames/`, bị loại khỏi Git. Tài liệu cách dùng: [frame-styles.md](./frame-styles.md). Bộ màu, crop và các ô ảnh giữ nguyên theo lựa chọn người dùng.

## Bộ màu studio sạch theo ảnh Life4Cuts mới (11/12/2026)

- Tham chiếu `codex-clipboard-272bc07f-0302-4560-bb98-5198516a9b46.png` 735 × 985 được lấy mẫu riêng từng vùng, loại viền kem khỏi mục tiêu. Nền navy khoảng [27–32, 41–46, 68–73], da kem đào và áo đen gần trung tính. Texture nền rất sạch; giảm RMS hạt từ 6.2 xuống 1.1, giới hạn từ 16 xuống 3/255.
- Bỏ shadow/midtone tint plum/rose; exposure 1.035, contrast 1.04, skin brightening 0.045, saturation 0.96 (da 0.90). Toe 0.035 giữ chi tiết gần đen và highlight shoulder 0.80/1.6 giữ trắng mềm. CPU/GPU dùng chung recipe. Đối chiếu byte xác nhận bộ làm mịn/tăng nét, GPU crop/mirror và renderer giữ nguyên; không dựng lại danh tính.
- 18 nhóm `test:beauty` + `test:beauty-grain` đều qua, gồm hash hai preset trắng đen cũ, màu trung tính, da, navy, alpha, geometry, chi tiết và hạt. Mẫu tối 24 → [22,22,22], mẫu da [188,139,117] → [196,152,131], navy [29,43,70] → [28,42,68]. Hạt RMS 1.13, mean -0.001/255, sau thu khung RMS 1.05. Cạnh giữ nguyên tọa độ và tương phản.
- `test:beauty-preview` qua đủ bốn nhóm bằng camera tổng hợp: tám patch CPU/GPU sai lệch 0, texture tối đa 1/255; preview 29.99 fps bằng nguồn 29.99 fps, không CPU readback. PNG 1920 × 1440 khớp pipeline cùng seed, tải riêng/ZIP giữ byte và ảnh trong khung sai lệch 0 tại các điểm kiểm tra. Fallback không GPU dùng CSS mới và vẫn tạo PNG đủ recipe.
- Đã xem ba bản cùng patch ở kích thước gốc: tham chiếu, recipe cũ và recipe mới. Bản mới giảm hạt rõ, tóc/kính còn nét và da sáng nhẹ. Patch tham chiếu vốn đã được xử lý, chỉ dùng đối chiếu texture/cạnh, không xem là kiểm chứng hiệu chuẩn từ webcam thô. Nguồn, output, kích thước, byte và SHA-256 ghi trong `beauty/clean-recipe-comparison.json` và `beauty/identity-safe-clean-audit.json`.
- `test:image`, lint, typecheck và production build qua. Báo cáo trong `.hallmark/test-results/`; ảnh gốc giữ nguyên và không đưa vào public. Ánh sáng/phông thật vẫn ảnh hưởng kết quả; chưa dùng webcam vật lý để kiểm tra. Chi tiết recipe trong [korean-soft-beauty.md](./korean-soft-beauty.md).

## Film grain cho Bật màu (11/12/2026)

- Chỉ bật hạt ở bước chụp PNG của Korean Beauty, sau bộ xử lý màu/làm mịn/tăng nét. Đối chiếu với bản sao trước chỉnh: cấu hình màu, các hàm xử lý không gian và shader preview giữ nguyên byte; crop, mirror, khung và bộ xuất chỉ khác cờ bật grain. Hai preset trắng đen giữ nguyên hash.
- `test:beauty` qua 12 nhóm; `test:image` qua kiểm tra xử lý cũ. `test:beauty-grain` qua sáu nhóm: seed lặp lại/khác nhau, alpha/kích thước, hạt trung tính không đổi chênh lệch RGB, giới hạn ±16/255, vị trí cạnh và texture sau thu vào khung. RMS vùng giữa 6.14, mean 0.006; sau thu 1920 × 1440 → 1380 × 1035, RMS 5.46. Cạnh mạnh giữ cùng tọa độ, tương phản 122 → 121.40/255 trên mẫu tổng hợp.
- `test:beauty-preview` qua đủ bốn nhóm bằng camera tổng hợp. Preview khoảng 29.99 fps theo nguồn 29.99 fps, không CPU readback; PNG 1920 × 1440 khớp hoàn toàn với pipeline màu + hạt cùng seed. Ảnh riêng và ZIP giữ byte PNG gốc; vùng ảnh trong khung có sai lệch tối đa 0 ở các điểm đối chiếu. Fallback không GPU vẫn tạo PNG đủ xử lý.
- Đã mở phần crop 540 × 350 ở 100% từ PNG thực sự tải xuống, thấy hạt mịn có độ tương quan nhẹ và cạnh thẳng còn rõ. Không dùng webcam thật, ảnh khuôn mặt hoặc AI để tạo dữ liệu kiểm tra. Chất ảnh dưới ánh sáng camera vật lý vẫn cần người dùng chụp thử.
- Lint, typecheck, production build và diff check qua. Báo cáo: `.hallmark/test-results/beauty-grain-results.json`, `beauty/results.json`, `beauty/identity-safe-grain-audit.json`; ảnh kiểm tra và báo cáo không đưa vào Git. Tham chiếu 521 × 716 PNG được giữ nguyên, SHA-256 `cf23ae0818c9825ebf428f848638e230df5cfb5c988f38de89862c4711b0d471`, chỉ dùng định hướng texture.

## Chụp cùng Meme — giai đoạn 2 (11/12/2026)

Cập nhật theo yêu cầu tiếp theo: meme được co giãn toàn bộ vào ô 4:3 đồng đều, không cắt mép; ảnh nguồn và WebP giữ nguyên tỉ lệ gốc. Nút Meme đổi sang nền đỏ như nút camera, kích thước đo 160,5 × 44 px (nút camera desktop 200 × 56 px). Đã xem render 1440/320 px, không tràn ngang; lint, typecheck và kiểm thử trình duyệt meme qua lại, gồm PNG đủ tám ô và PDF A4 dùng chung thành phẩm. Sai lệch RGB trung bình của phép đối chiếu mới là 1,48/255 trên 72 mẫu.

- Kiểm tra và giải mã toàn bộ 14 JPG bằng Sharp; đối chiếu 14 cặp nguồn/WebP và xác nhận SHA-256 bản gốc không đổi. WebP quality 85–88 có tổng 442.752 byte so với 538.806 byte nguồn (giảm 17,8%), từng ảnh khoảng 12–64 KiB. Nguồn nhỏ nên không cần resize; không crop hoặc phóng lớn.
- `npm run test:memes` kiểm tra metadata, file thực tế, tỉ lệ và nguồn giữ nguyên; 100 lượt chọn thử đều có bốn ID khác nhau và không sửa thư viện.
- `npm run test:memes-browser` qua ba nhóm luồng trên production bằng camera tổng hợp. Chế độ thường không yêu cầu meme; bật chế độ chỉ tải bốn WebP được chọn. Bốn lượt độc lập đo được khoảng 5,44–5,59 giây; chụp lại vẫn đủ 5 giây và không đổi meme.
- PNG meme 3240 × 5400 có đủ bốn ảnh người dùng và bốn meme. Đối chiếu 72 điểm trên cả tám ô với nguồn: sai lệch RGB trung bình khoảng 0,81/255; lớn nhất 13,5/255 do nội suy khi đặt ảnh khác tỉ lệ. File tải khớp byte với Blob thành phẩm dùng để preview.
- Nút in dùng đúng URL thành phẩm, không chọn lại meme. CSS chỉ hiện PNG đủ khung; PDF A4 thử bằng Chrome có một trang và nhúng ảnh 3240 × 5400. Chưa kiểm tra máy in vật lý hoặc hộp thoại in trên điện thoại thật.
- Mô phỏng lỗi mã hóa composite giữ đủ bốn ảnh chụp và retry thành công. Mô phỏng HTTP 503 cho tải lại đúng bộ meme cũ. Không lỗi JavaScript. Bắt đầu dải mới chọn lại; trở về chế độ thường hoạt động.
- Đã xem thành phẩm ở desktop, 320, 390 và 768 px, không tràn ngang. So sánh chế độ thường trước/sau ở 1440, 768, 390 và 320 px: header, intro, camera, controls và nút chính giữ nguyên hình học; hàng nút Meme mới tăng phần dưới 52 px, đẩy footer và dải ảnh trên bố cục một cột xuống tương ứng. Khung thường giữ kích thước.
- `npm run test:e2e` chạy lại trên production ngày 11/12, qua đủ 14 nhóm. Bốn PNG riêng khớp byte nguồn; dải 1800 × 5400 có sai lệch pixel tối đa 0 ở các điểm đối chiếu; ZIP có đúng dải ảnh và bốn PNG riêng. Chụp/duyệt/chụp lại, gián đoạn, nối lại camera và preview vẫn qua.
- Production build, lint, typecheck, kiểm tra xử lý ảnh và 12 nhóm Beauty đã qua. Header thực tế của WebP tối ưu là `public, max-age=31536000, immutable`.
- Báo cáo và ảnh: `.hallmark/test-results/memes/`, hồi quy thường tại `.hallmark/test-results/results.json`, số đo UI tại `.impeccable/shots/meme-{before,after}-measurements.json`. Các artifact thử không đưa vào Git. Xem [cách dùng và file triển khai](./meme-mode.md).
