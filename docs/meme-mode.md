# Chụp cùng Meme — giai đoạn 2

## Cách dùng

Bấm **Chụp cùng Meme** trước khi bắt đầu có ảnh. Website chọn và tải bốn meme khác nhau từ thư viện, sau đó dùng luồng camera hiện có: mỗi ảnh đếm 5 giây, duyệt rồi giữ hoặc chụp lại. Sau khi giữ ảnh thứ tư, thành phẩm gồm bốn ảnh người dùng bên trái và bốn meme bên phải, hai cột × bốn hàng.

**Lưu dải ảnh** tải một PNG có đủ tám ô và frame đang chọn: Frame 1 là 3240 × 5400 px; Frame 2/3 thu gọn phần giấy thành 3000 × 4575 px, giữ mỗi ô 1380 × 1035 px. **In ảnh** mở hộp thoại in với chính PNG đó, vừa trang A4 dọc và giữ đúng tỉ lệ từng frame. Lựa chọn giấy/scale trong hộp thoại có thể thay đổi kích thước in. **Chụp một dải mới** xác nhận xóa lượt hiện tại rồi chọn bộ meme mới. Có thể trở về chế độ thường khi lượt chưa có ảnh.

Chế độ thường xuất dải PNG 1800 × 5400 px với Frame 1 hoặc 1560 × 4575 px với Frame 2/3, có tải ảnh riêng và ZIP. Bộ lọc, camera, crop và quy trình duyệt vẫn dùng hệ thống cũ; không có upload hoặc backend mới.

Ba nút **Frame 1 / Frame 2 / Frame 3** dùng được cho cả hai chế độ. Đổi frame chỉ ghép lại nền/viền với cùng ảnh và meme đã chọn; không random lại hoặc xử lý lại màu. Đợi ghép xong để tải/in đúng thành phẩm mới. Xem [hướng dẫn frame](./frame-styles.md).

## File triển khai

| File | Vai trò |
| --- | --- |
| `scripts/prepare-memes.mjs` | Kiểm tra nguồn, tối ưu Sharp WebP 85–88, giữ ảnh gốc và sinh manifest. |
| `public/memes/optimized/` | WebP thực tế có tên theo hash nội dung. |
| `src/generated/memes.json` | Danh sách metadata tự động; không chứa ảnh nhúng. |
| `src/lib/meme-strip.ts` | Chọn bốn meme, chỉ tải bộ đã chọn, ghép bố cục tám ô. |
| `src/hooks/use-meme-session.ts` | Giữ lựa chọn qua cả lượt, retry, hủy tải và giải phóng object URL. |
| `src/components/photobooth.tsx` | Nút chế độ, preview, tải và in chung thành phẩm. |
| `src/lib/frame.ts`, `src/lib/strip-raster.ts` | Dùng chung layout; điện thoại ghép PNG theo dải nhỏ/vẽ trực tiếp từng ảnh, PC giữ bộ xuất SVG → Canvas cũ. |
| `src/app/globals.css` | Điều khiển mới và trang in chỉ hiển thị PNG meme. |
| `next.config.ts` | Cache lâu cho WebP đã gắn hash. |
| `package.json`, `package-lock.json` | Sharp trực tiếp, chuẩn bị ảnh trước dev/build và lệnh kiểm tra. |
| `scripts/test-memes.mjs`, `scripts/test-meme-mode.mjs` | Kiểm tra thư viện và luồng trình duyệt bằng camera tổng hợp. |

Theo yêu cầu cập nhật, meme dùng `preserveAspectRatio="none"`: co giãn toàn bộ ảnh vào cùng ô 4:3, giữ đủ chữ/hình và không cắt mép. Tỉ lệ hiển thị có thể khác nguồn; file ảnh gốc và WebP không bị sửa. Ảnh người dùng dùng vùng cắt 4:3 sẵn có. Mỗi ô có vùng xuất 1380 × 1035 px, bằng khung thường. Thành phẩm chỉ mã hóa một lần rồi dùng chung Blob/object URL cho preview, download và print. Nút **Chụp cùng Meme** dùng nền đỏ như nút camera, cao 44 px và rộng theo nội dung.

## Quản lý thư viện

Chép ảnh tĩnh trực tiếp vào `public/memes/`, chạy `npm run memes:prepare` rồi tải lại trang. `predev` và `prebuild` cũng tự chạy script này. Giữ ít nhất bốn nội dung riêng biệt. Script tự bỏ đầu ra trùng, không sửa ảnh gốc và chỉ xóa WebP theo hash không còn dùng trong thư mục đầu ra. Xem [hướng dẫn thư viện](../public/memes/README.md).

Đã xử lý cả 14 JPG: tổng 538.806 → 442.752 byte, giảm khoảng 17,8%; WebP 12–64 KiB, quality 85 hoặc 88. Nguồn đều nhỏ hơn giới hạn nên giữ nguyên kích thước. Đã xem bảng đối chiếu cả 14 cặp để kiểm tra nội dung/chữ và xác nhận hash gốc không đổi.

## Dữ liệu lượt và lỗi

- Chọn ngẫu nhiên duy nhất khi bật chế độ hoặc bắt đầu dải mới. Render, duyệt, chụp lại, tải và in không gọi random.
- Chỉ tải bốn URL WebP được chọn; không preload toàn thư viện, không tải JPG gốc.
- Lỗi tải hoặc timeout 15 giây cho thử lại đúng bộ cũ; thiếu bốn nội dung thì thông báo rõ và vẫn dùng được chụp thường.
- Lỗi mã hóa thành phẩm không xóa ảnh chụp; thử lại ghép từ bốn PNG đã giữ và bốn meme cũ.
- Lượt chỉ ở bộ nhớ trang. Refresh hoặc đóng tab có thể mất ảnh chưa tải; không có lưu phiên bền vững.

## Kiểm chứng

- `npm run test:memes`: manifest/ảnh thực tế khớp, giữ nguồn, đúng định dạng/kích thước/tỉ lệ, không phóng lớn; 100 lượt chọn thử đều có bốn ID khác nhau, không sửa thư viện.
- `npm run test:memes-browser`: bình thường không tải meme; bật chế độ chỉ tải bốn WebP. Bốn lượt đếm riêng và chụp lại đủ thời gian; bộ meme cố định. Lỗi ghép giả lập giữ đủ ảnh và retry thành công. Lỗi HTTP 503 được thử lại cùng bộ đã chọn.
- PNG thành phẩm 3240 × 5400 px có đủ tám ô; đã đối chiếu 72 điểm với ảnh nguồn. File tải khớp byte với Blob dùng để xem.
- Nút in dùng cùng URL, CSS ẩn phần giao diện và chứa toàn ảnh; Chrome xuất PDF A4 một trang nhúng ảnh đủ 3240 × 5400 px.
- Viewport 320, 390 và 768 px không tràn ngang; camera trước/sau bật chế độ giữ nguyên tọa độ và kích thước.
- Production build, lint, typecheck, kiểm tra xử lý ảnh và 12 nhóm Beauty đều qua. Kiểm tra hồi quy luồng thường được ghi tại [verification.md](./verification.md).

Báo cáo và ảnh thử trong `.hallmark/test-results/memes/` (không đưa vào Git). Toàn bộ camera kiểm tra là tổng hợp; chưa kiểm tra webcam vật lý, Safari trên iPhone hoặc máy in vật lý. Mức nét meme khi in lớn phụ thuộc ảnh gốc.
