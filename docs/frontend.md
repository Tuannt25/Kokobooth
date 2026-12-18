# Frontend — Photobooth Giáng sinh

> Cập nhật 18/12/2026: thêm luồng `/remote` cho hai người chụp nối lượt qua link, dùng lại hook camera, filter và bộ xuất ảnh hiện có. Chỉ chế độ này lưu ảnh tạm trên mạng trong 48 giờ; xem [đặc tả](./remote-photobooth-design.md). Các mục dưới mô tả phần dùng chung và nghiệp vụ chụp ban đầu.

Ngày cập nhật: 10/12/2026 (Asia/Saigon).

Trạng thái: Đã triển khai bản đầu bằng Next.js + TypeScript với Hallmark. Code nằm trong `src/`; xem [hướng dẫn chạy](../README.md) và [kết quả kiểm tra](./verification.md).

Đọc cùng [thiết kế tổng thể](./photobooth-christmas-design.md) và [phạm vi backend](./backend.md). Yêu cầu sản phẩm và nhật ký quyết định được giữ trong thiết kế tổng thể.

## 1. Stack được chọn

| Công nghệ | Vai trò |
| --- | --- |
| Next.js App Router, dựa trên React | Trang, layout, giao diện và tổ chức thành phần. |
| TypeScript | Dữ liệu ảnh, cấu hình khung và trạng thái phiên chụp. |
| Tailwind CSS + CSS riêng | Bố cục, màu sắc, kích thước và giao diện trên laptop/điện thoại. |
| SVG | Dây đèn, cành thông, nơ và các họa tiết trang trí. |
| WebGL | Preview màu phim theo khung hình camera, không đọc pixel về CPU. |
| Canvas 2D | Xử lý trắng đen, ghép khung và xuất PNG. |

Next.js hỗ trợ TypeScript và Tailwind CSS trong cấu hình khởi tạo; xem [tài liệu cài đặt](https://nextjs.org/docs/app/getting-started/installation). Chi tiết sử dụng CSS được mô tả trong [tài liệu CSS của Next.js](https://nextjs.org/docs/app/getting-started/css).

Chưa cần thêm thư viện animation hoặc bộ giao diện có sẵn. Chưa có yêu cầu về hiệu ứng nhấp nháy cho bản đầu.

Phương án đã cân nhắc: React + Vite + TypeScript, gọn cho ứng dụng photobooth một trang. Quyết định dùng Next.js phù hợp hướng người dùng muốn theo, đồng thời có sẵn quy ước trang và layout. Vite có mẫu React + TypeScript trong [tài liệu chính thức](https://vite.dev/guide/).

## 2. Phân chia trách nhiệm trong Next.js

- Layout và nội dung giới thiệu có thể dùng Server Components.
- Khu vực photobooth tương tác dùng Client Components với ranh giới `use client` phù hợp.
- Camera, đếm ngược, ghi ảnh, Canvas và thao tác tải file hoạt động trong trình duyệt.
- Chỉ truy cập camera sau thao tác bật camera; tránh gọi API trình duyệt trong quá trình render trên máy chủ.
- Khi kết thúc sử dụng hoặc rời luồng chụp, dừng camera và giải phóng tài nguyên tạm không còn cần thiết.

Client Components có thể tham gia quá trình render ban đầu trên máy chủ, nên việc đánh dấu `use client` không thay thế cho việc đặt thao tác camera vào đúng thời điểm chạy trên trình duyệt. Xem [Server và Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components).

## 3. Trách nhiệm chức năng

| Thành phần logic | Trách nhiệm |
| --- | --- |
| Khu vực camera | Xin quyền video, hiển thị camera, xử lý trạng thái sẵn sàng hoặc lỗi. |
| Bộ điều phối phiên chụp | Mỗi lượt 5 giây rồi duyệt ảnh; giữ mới tăng số ảnh, chụp lại chỉ thay ảnh đang duyệt. |
| Bộ xử lý ảnh | Dùng preset trắng đen mặc định hoặc Korean Beauty do người dùng bật; giữ quy tắc cắt và hướng ảnh nhất quán. |
| Mô tả khung | Kích thước xuất, vị trí bốn ô ảnh, màu nền và tài nguyên trang trí. |
| Bộ ghép thành phẩm | Ghép bốn ảnh cùng khung, dây đèn, quầng sáng và chữ. |
| Khu vực kết quả | Tải PNG có khung, từng PNG riêng và một ZIP chứa cả năm file. |

Luồng chính: **bật camera → canh hình → đếm 5 giây → xem ảnh → chụp lại hoặc giữ & chụp tiếp → duyệt đủ 4 ảnh → tải dải ảnh / từng ảnh / ZIP**.

Mỗi lần chụp lấy một hình mới tại thời điểm kết thúc lượt đếm. Ảnh mới nằm trong `pendingPhoto`, chưa thêm vào `photos` hoặc dải ảnh. Chỉ chuyển sang lượt tiếp theo khi người dùng giữ ảnh. Chụp lại bắt đầu một lượt đủ 5 giây cho cùng vị trí; các ảnh đã giữ không đổi.

## 4. Brief UI/UX

Concept: **Christmas Memory Strip**, một dải ảnh giấy được trang trí thủ công cho Giáng sinh.

- Nền giấy trắng ngà, viền đỏ mảnh, điểm nhấn sọc kẹo đỏ–trắng.
- Bốn ảnh trắng đen xếp dọc, cùng kích thước và khoảng cách.
- Dây xanh thông uốn quanh toàn bộ viền ngoài, bóng vàng ấm xen đỏ và xanh lá.
- Đầu dải có nhánh thông và nơ đỏ; chân dải có cây thông nhỏ cùng dòng “Merry Christmas”.
- Đèn và họa tiết tập trung ở viền, đầu và chân để giữ vùng ảnh thoáng.
- Thiết kế cho cả laptop và điện thoại, với nút thao tác và số đếm dễ nhìn.

Các trạng thái: `idle`, `opening`, `ready`, `countdown`, `review`, `paused`, `complete`, `error`. Trong `review`, hiển thị PNG đã xử lý toàn bộ trong vùng camera; tạm dừng renderer GPU, đưa focus tới nút giữ ảnh và chờ quyết định không giới hạn thời gian. Camera chỉ giải phóng sau khi giữ ảnh thứ tư để vẫn có thể chụp lại tấm cuối.

Mã màu, font, độ dày viền, mật độ họa tiết và bố cục giao diện được xác lập trong bước UI/UX. Người dùng sau đó đã bổ sung ảnh tham chiếu cho chất trắng đen; bản cập nhật dùng ảnh đó để chỉnh tông và độ nét, giữ bố cục khung Giáng sinh đã chốt.

## 5. Quy tắc xem trước và xuất ảnh

- Dùng chung mô tả bố cục cho bản xem thành phẩm và ảnh xuất.
- Giữ cùng hướng ảnh và vùng cắt giữa lúc canh hình, xem kết quả và tải về.
- Áp dụng preset đang chọn vào từng bức ảnh; giữ màu nguyên bản của khung và đồ trang trí.
- Ghép mọi chi tiết cần lưu, kể cả dây đèn và quầng sáng, vào Canvas cuối trước khi xuất.
- Chuẩn bị đầy đủ tài nguyên khung và font trước khi tạo thành phẩm.
- Trên iPhone/iPad/Android, sau khi giữ đủ bốn ảnh, chuẩn bị một PNG dùng chung cho bản xem thành phẩm và tải xuống. `strip-raster.ts` giải mã từng PNG/WebP và vẽ trực tiếp, chỉ dùng SVG cho trang trí vector; tránh việc trình duyệt bỏ sót ảnh lồng trong SVG.
- Chỉ trên các thiết bị di động đó, Canvas ghép từng dải cao 512 px, thêm vùng đệm cho quầng sáng; PNG được mã hóa liên tục bằng `fflate`, giữ nguyên kích thước xuất mà không cần Canvas toàn dải lớn. Đổi frame hủy tác vụ cũ và giải phóng ảnh đã giải mã.
- Máy tính giữ cách xem SVG và xuất SVG → Canvas → `toBlob()` cũ. Nhận diện thiết bị trong `photo-device.ts`, không dựa vào chiều rộng màn hình; cửa sổ PC nhỏ và PC cảm ứng vẫn dùng luồng máy tính.
- Mỗi ảnh riêng tải trực tiếp `CapturedPhoto.dataUrl` dưới dạng PNG, giữ nguyên byte, bộ lọc và độ phân giải nguồn đã chụp; không lấy ảnh thu nhỏ trên giao diện để xuất.
- `photo-download.ts` được import khi người dùng chọn lưu ZIP, dùng `fflate` ở mức lưu nguyên dữ liệu PNG (level 0). Trên điện thoại, ZIP dùng lại PNG thành phẩm đã chuẩn bị; máy tính giữ cách xuất khi bấm lưu. ZIP gồm `kokobooth-strip.png` và `kokobooth-photo-01.png` đến `04.png`; không gửi dữ liệu ra mạng.

Thông số hiện tại: tỉ lệ dải 1:3, xuất 1800 × 5400 pixel, nâng từ 1200 × 3600 để giữ nhiều chi tiết hơn khi tải về. Bố cục khung giữ nguyên.

Kích thước hiển thị trên điện thoại không quyết định kích thước file xuất. Cần chừa lề cho đèn và quầng sáng trong chính kích thước PNG.

## 6. Ảnh tạm và tình huống lỗi

Ảnh camera và thành phẩm được giữ trong phiên trên thiết bị; không gửi lên backend. Tải lại hoặc đóng trang có thể làm mất ảnh chưa lưu.

- Chưa có quyền camera hoặc camera chưa sẵn sàng: chưa bắt đầu đếm.
- Ghi ảnh thất bại: giữ nguyên lượt hiện tại và các ảnh đã chụp.
- Camera bị gián đoạn: dừng chuỗi, cho tiếp tục khi camera sẵn sàng.
- Nếu đang duyệt khi camera ngắt hoặc rời trang: giữ nguyên `pendingPhoto`. Vẫn có thể giữ ảnh; nếu chưa đủ bốn thì kết nối lại trước lượt chụp tiếp. Chụp lại khi camera chưa sẵn sàng không xóa ảnh đang xem.
- Rời tab hoặc khóa màn hình: hủy lượt đang đếm; khi tiếp tục, đếm lại đủ 5 giây cho lượt đó.
- Chưa đủ bốn ảnh: chưa tạo thành phẩm cuối.
- Xuất PNG thất bại: giữ ảnh và kết quả xem trước để thử lại.
- Tác vụ đang chạy: ngăn thao tác lặp tạo thêm chuỗi chụp hoặc xuất file trùng.

## 7. Tiêu chí kiểm tra frontend

1. Giữ đúng bốn ảnh theo thứ tự. Mỗi lần chụp/chụp lại có một lượt 5 giây; chờ duyệt không tự chụp thêm, thao tác lặp không thêm trùng ảnh.
2. Bản xem thành phẩm và PNG khớp hướng, vùng cắt, bố cục và màu sắc.
3. PNG có đủ khung, đèn, quầng sáng, chữ và bốn ảnh; không bị cắt ở mép.
4. Giữ được ảnh đã ghi trong phiên khi thử lại camera hoặc xuất file.
5. Kiểm tra camera và thao tác lưu trên laptop, Android, iPhone bằng các trình duyệt mục tiêu.
6. Kiểm tra hiệu năng ghép ảnh trên điện thoại và xác nhận không có yêu cầu mạng tự gửi ảnh đi.
7. Từng PNG riêng và PNG trong ZIP phải khớp byte với ảnh đã giữ; ZIP có đúng năm file, dải ảnh giữ 1800 × 5400 px.

Các kiểm tra tự động trên Chromium dùng camera giả lập được ghi trong [kết quả kiểm tra](./verification.md). Phiên bản thư viện được khóa trong `package-lock.json`. Camera vật lý và luồng lưu ảnh trên iPhone/Android vẫn cần kiểm tra trên thiết bị thật.

## 8. Code đã triển khai

| Tệp | Nội dung |
| --- | --- |
| `src/app/layout.tsx`, `src/app/page.tsx` | Trang chính, metadata tiếng Việt và font tự phục vụ cùng ứng dụng. |
| `src/components/photobooth.tsx` | Camera, trạng thái phiên, dải ảnh, tải PNG và xác nhận chụp lại. |
| `src/hooks/use-photobooth.ts` | Bốn lượt chụp, đếm 5 giây, tạm dừng, gián đoạn và giải phóng camera. |
| `src/hooks/use-filtered-preview.ts` | Cập nhật preview theo khung hình camera, dừng khi tab ẩn và giải phóng GPU. |
| `src/lib/photo-preview.ts` | Shader WebGL và LUT tông màu dùng chung với ảnh tĩnh. |
| `src/lib/camera-quality.ts` | Bật lấy nét, phơi sáng và cân bằng trắng liên tục khi camera hỗ trợ. |
| `src/lib/photo-processing.ts` | Registry preset, đường cong tông màu, xử lý classic/vintage và vùng cắt theo nguồn. |
| `src/lib/frame.ts` | SVG khung dùng chung cho preview/xuất ảnh, vùng cắt 4:3 và xử lý trắng đen. |
| `src/app/globals.css`, `tokens.css`, `base.css` | Token màu/font, bố cục trên nhiều kích thước, trạng thái focus và giảm chuyển động. |

Bản hiện tại xuất 1800 × 5400 pixel, camera xem trước như gương và ảnh xuất giữ cùng hướng. Preset vintage có hạt phim mịn; các ô đang chờ chụp không dùng ảnh minh họa.

### Preset màu Korean Soft Beauty

Preset `koreanSoftBeauty` là lựa chọn bổ sung, bật bằng nút **Bật màu** phía trên camera, mặc định tắt. Recipe theo mẫu studio mới giữ da kem đào, đen gần trung tính, highlight mềm và texture rất nhẹ; bỏ ám plum/rose và grain mạnh của bản trước. `photo-processing.ts` xử lý màu và làm mịn theo vùng da trên Canvas; `korean-beauty-shader.ts` dùng cùng cấu hình và soft toe cho WebGL preview. Hai preset trắng đen giữ nguyên.

Hook chụp lấy preset mới nhất khi kết thúc lượt đếm. Ảnh đã chụp được lưu thành PNG và không đổi khi chuyển nút; ghép khung/tải riêng/ZIP không xử lý lại màu. Beauty giữ độ phân giải vùng cắt 4:3 gốc từ camera; kích thước và vị trí bốn ô cùng dải PNG không đổi. Không dùng AI, upload hoặc backend mới.

Xem [phân tích ảnh mẫu, file thay đổi, kiểm chứng và giới hạn](./korean-soft-beauty.md). Khi WebGL không khả dụng, video CSS chỉ gần đúng màu và sáng; PNG vẫn dùng đầy đủ bộ xử lý Beauty.

## 9. Preset classic được giữ nguyên từ bản trước

- Preset `classic` trong `photo-processing.ts` giữ tông tương phản 1.18 và độ sáng 0.99 đã điều chỉnh theo ảnh tham chiếu trắng đen trước đó.
- Tăng nét bằng chi tiết cục bộ với ngưỡng bỏ qua biến thiên nhỏ, giới hạn mức bù tối đa để hạn chế viền gắt.
- Camera ưu tiên ảnh 1920 × 1440, 30 khung hình/giây và chế độ nguồn gốc nếu trình duyệt/thiết bị hỗ trợ; các ràng buộc dùng `ideal` để vẫn có thể chọn độ phân giải thấp hơn. Xem [ràng buộc camera của MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaTrackConstraints).
- Giữ tối đa 1380 × 1035 pixel cho mỗi ảnh 4:3, không phóng lớn nguồn camera thấp trước khi xử lý.
- Ảnh chụp trung gian dùng PNG; classic giữ cách chuyển trắng đen và tăng nét cục bộ đã triển khai.
- Renderer SVG dùng kích thước 1800 × 5400 khi xuất để ảnh không phải đi qua một bản raster toàn dải 1200 × 3600 trước khi phóng lớn.

Mức độ nét cuối vẫn phụ thuộc chi tiết thật mà camera ghi được. Bản cập nhật áp dụng cho các lượt chụp mới.

## 10. Preset Vintage B&W Film

Registry `PHOTO_FILTER_PRESETS` bổ sung `vintage-bw-film`, tên hiển thị **Vintage B&W Film**. `DEFAULT_PHOTO_FILTER` chọn preset này cho các lượt chụp mới; preset `classic` và thông số của nó không bị sửa. Không thêm điều khiển, không đổi bố cục giao diện hoặc kích thước, vị trí các ô ảnh.

- Đường cong tông đơn điệu tạo vùng tối sâu nhưng còn chi tiết và nén highlight mềm. Chuyển ảnh sang đơn sắc rồi thêm sắc nâu ấm nhẹ, giữ quan hệ sáng tối tự nhiên.
- Softness Gaussian giảm từ 0.4 xuống 0.2 px ở bề rộng ảnh 920 px; glow giảm từ 0.04 xuống 0.025 và grain RMS từ 1.7 xuống 1.35 mức/255 để giữ chi tiết rõ hơn. Vignette vẫn tối đa 8% ở góc.
- Khôi phục chi tiết cục bộ trước khi thêm grain, bỏ qua biến thiên nhỏ và giới hạn mức bù tối đa 8/255. Bảo vệ vùng đen sâu và highlight để hạn chế viền gắt, trắng bệt và khuếch đại nhiễu cảm biến.
- Chỉ xử lý giá trị pixel, giữ alpha và tọa độ. Không nhận diện khuôn mặt, làm đẹp bằng AI hoặc biến dạng ảnh.
- Preview WebGL dùng LUT tông màu và sắc ấm chung với bộ xử lý ảnh tĩnh. Grain, glow và softness trên GPU được xấp xỉ để chạy nhanh, không khớp từng pixel với PNG; ảnh tải về luôn giữ đầy đủ hiệu ứng xử lý ảnh tĩnh.
- Preview theo [`requestVideoFrameCallback`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback), dùng `requestAnimationFrame` khi trình duyệt thiếu API này và chỉ xử lý khi có hình mới. Bề rộng tính theo kích thước hiển thị × mật độ điểm ảnh tối đa 1.5×, giới hạn 384–960 px và không phóng lớn nguồn camera thấp. Không đọc pixel GPU về CPU, không còn vòng xử lý Canvas 12 khung hình/giây. Khi tab ẩn, không xử lý thêm preview. Nếu WebGL chưa sẵn sàng hoặc không khả dụng, video với CSS filter tiếp tục hiển thị.
- Giới hạn preview không áp dụng cho ảnh chụp. Ảnh tĩnh vẫn tối đa 1380 × 1035 px theo nguồn camera, không phóng lớn nguồn thấp; hiệu ứng được ghi trực tiếp vào PNG trước khi ghép bằng luồng khung và download hiện có. PNG cuối vẫn 1800 × 5400 px, gồm cả khung màu.
- Trên PC, preset trắng đen giữ cách xử lý CPU một lần và mã hóa PNG bằng `toBlob()` bất đồng bộ. Trên điện thoại, cả trắng đen và màu đều dùng Web Worker; PC dùng Worker cho ảnh màu như trước. Transfer pixel nguồn, giữ nguyên recipe/seed/độ phân giải; nếu thiếu OffscreenCanvas thì worker trả pixel đã lọc để mã hóa PNG, chỉ khi Worker lỗi/không hỗ trợ mới xử lý lại canvas nguồn đã đóng băng trên luồng chính.
- Khi mở camera, thử chế độ `continuous` cho focus, exposure và white balance theo [khả năng thiết bị](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getCapabilities). Không gửi tùy chọn không hỗ trợ; giữ chế độ hiện tại nếu driver từ chối.

Hiệu ứng được tinh chỉnh theo ảnh tham chiếu vintage mới; phần mềm chỉ làm rõ chi tiết camera đã ghi, không tái tạo được chi tiết chưa có. Độ mượt vẫn phụ thuộc FPS nguồn, ánh sáng và khả năng GPU. Chi tiết kiểm tra tự động được ghi riêng trong [kết quả kiểm tra](./verification.md); hiệu năng và lưu ảnh trên điện thoại thật cần xác nhận trên thiết bị. Có thể chạy `npm run test:image` để kiểm tra tông/độ nét và `npm run test:preview` để kiểm tra renderer preview.

## 11. Giao diện Noel cổ điển, ấm áp

Theo lựa chọn của người dùng, lượt tinh chỉnh bằng Impeccable giữ nền kem, đỏ Giáng sinh và xanh thông hiện tại. Tiêu đề dùng điểm nhấn serif nghiêng từ font khung đã có; dây đèn SVG tĩnh tiếp nối họa tiết trên dải ảnh. Khu vực camera có viền mảnh và góc canh hình, tiến trình bốn lượt rõ hơn, nút chụp lớn và phần hướng dẫn hỗ trợ bàn phím. Không thêm animation trang trí vào lúc camera hoạt động.

Không đưa lại dòng mô tả hoặc câu bên phải tiêu đề mà người dùng đã xóa. Giữ wordmark “Kokobooth” viết liền và nội dung footer đang có. Các màu, font và bán kính tiếp tục dùng hệ token hiện tại.

Chỉ thay đổi trình bày trong `photobooth.tsx`, `festive-lights.tsx` và `globals.css`; không sửa bộ xử lý ảnh, GPU preview, camera hook hoặc SVG khung xuất. Kích thước vùng camera và dải ảnh được đối chiếu giữ nguyên trên bốn viewport; PNG vẫn 1800 × 5400. Ảnh chụp giao diện nằm trong `.impeccable/shots/` và được loại khỏi Git.

### Trang trí cạnh và góc trang

Bổ sung `christmas-surround.tsx` với minh họa vintage nền trong suốt. Santa tựa hai tay lên góc trên bên trái khung camera (104 px, mobile 88 px); nhãn camera chỉ giữ cho trình đọc màn hình. Wrapper và hàng nhãn vẫn giữ kích thước cũ, Santa ở ngoài vùng pixel preview. Tuần lộc bên cây thông phủ tuyết nằm ở lề phải; dưới 1280 px thu gọn vào góc phải tiêu đề, thay vị trí dây đèn để tránh dồn chi tiết.

Tuyết tĩnh gồm 20 bông ở lề và 8 bông trong khoảng trống giữa camera với dải ảnh. Ở bố cục một cột, thay dải tuyết giữa hai cột bằng 3 bông trong khoảng cách giữa hai phần. Tuyết nhỏ hơn khi khoảng giữa hai cột hẹp, không đụng các khung, thông báo hoặc điều khiển.

Trang trí không bắt click, được ẩn khỏi trình đọc màn hình và dùng `next/image` để tối ưu ảnh. Không có hiệu ứng tuyết rơi liên tục. Ảnh nguồn và prompt tạo bằng image_gen được ghi trong [christmas-illustrations.md](./christmas-illustrations.md).

## 12. Chụp cùng Meme

Chế độ bổ sung dùng `use-meme-session.ts` để chọn bốn meme một lần mỗi lượt từ manifest tự sinh. Chỉ bốn WebP được chọn được tải; không tải ảnh gốc hoặc toàn thư viện. Sharp tối ưu ảnh trong bước chuẩn bị dev/build, giữ bản gốc và tỉ lệ nội dung.

Luồng chụp dùng lại camera, bộ lọc, đếm 5 giây và duyệt từng ảnh hiện có. `meme-strip.ts` ghép hai cột × bốn hàng, ảnh người dùng bên trái; meme bên phải được co giãn toàn ảnh vào cùng ô 4:3 theo yêu cầu cập nhật, không crop mất chữ. Sau khi giữ đủ bốn ảnh, mã hóa PNG một lần rồi dùng chung cho preview, tải và in. Frame 1 xuất meme 3240 × 5400 và thường 1800 × 5400; Frame 2/3 đã thu gọn phần viền theo yêu cầu mới, xuất meme 3000 × 4575 và thường 1560 × 4575. Mỗi ô trong file vẫn 1380 × 1035; tải riêng/ZIP giữ nguyên. Kích thước theo frame lấy từ `getStripLayout`, xem [frame-styles.md](./frame-styles.md).

Nút chế độ nằm dưới thông báo camera, khóa khi đã có ảnh. Thành phẩm meme có nút in riêng và CSS trang A4 chỉ hiện ảnh ghép. Không sửa header/footer hoặc hình học camera; điều khiển mới tăng chiều cao phần dưới camera. Xem [tài liệu triển khai và kiểm tra](./meme-mode.md).
