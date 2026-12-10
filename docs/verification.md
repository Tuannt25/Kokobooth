# Kiểm tra Kokobooth

Ngày: 10/12/2026 (Asia/Saigon).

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

