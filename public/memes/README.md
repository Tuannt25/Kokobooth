# Thư viện ảnh — Chụp cùng Meme

Giai đoạn 2 đã triển khai. Website chọn ngẫu nhiên **4 meme khác nhau** cho mỗi lượt, ghép với 4 ảnh chụp thành **2 cột × 4 hàng**: ảnh người dùng bên trái, meme bên phải. Preview thành phẩm, tải PNG và in dùng cùng một ảnh đã ghép; không random lại khi tải hoặc in.

## Cách sử dụng

1. Bấm **Chụp cùng Meme** trước khi chụp ảnh đầu tiên.
2. Đợi tải đủ bốn meme, bật camera rồi chụp từng ảnh. Mỗi lần vẫn đếm 5 giây và cho giữ/chụp lại.
3. Sau khi giữ đủ bốn ảnh, bấm **Lưu dải ảnh** hoặc **In ảnh**. PNG có kích thước **3240 × 5400 px**, đủ cả tám ô và khung màu.
4. **Chụp một dải mới** tạo lượt và bộ meme mới. Có thể tắt chế độ Meme khi chưa có ảnh để quay về chụp thường.

Bộ meme cố định trong suốt lượt, kể cả khi chụp lại. Nếu tải hoặc ghép bị lỗi, dùng **Thử lại**; ảnh đã giữ và bộ meme vẫn còn. Đổi chế độ bị khóa khi đã bắt đầu có ảnh.

## Thêm hoặc xóa meme

1. Chép ảnh tĩnh `.jpg`, `.jpeg`, `.png`, `.webp` hoặc `.avif` trực tiếp vào `public/memes/`, cùng cấp README này. Giữ ít nhất bốn ảnh khác nhau.
2. Chạy `npm run memes:prepare`. Lệnh này cũng tự chạy trước `npm run dev` và `npm run build`.
3. Nếu đang mở trang, tải lại sau khi manifest cập nhật. Khi dùng Vercel, đưa ảnh nguồn vào Git rồi build/deploy lại.

Không sửa danh sách JSON bằng tay và không đổi đuôi file để giả chuyển định dạng. Khi xóa nguồn rồi chạy lại script, chỉ các WebP đầu ra đã lỗi thời bị xóa; ảnh gốc khác vẫn được giữ.

## Quá trình tối ưu

- Script `scripts/prepare-memes.mjs` kiểm tra và giải mã toàn bộ nguồn bằng Sharp; không chấp nhận ảnh hỏng hoặc animation.
- Tạo WebP riêng trong `public/memes/optimized/`, quality **88**, thử **85** nếu đầu ra lớn hơn nguồn hoặc vượt 300 KB.
- Tự xoay theo metadata, giữ tỉ lệ, thu vừa **1380 × 1035 px** khi cần; không phóng lớn, kéo méo hoặc crop chữ.
- Ảnh gốc được giữ nguyên tại thư mục này. Tên WebP chứa SHA-256 nội dung, được cache lâu; đổi nội dung sẽ có URL mới.
- Sinh `src/generated/memes.json` từ các WebP thực tế, loại đầu ra trùng nhau. Manifest chỉ chứa metadata; trình duyệt chỉ tải bốn ảnh được chọn cho lượt hiện tại.
- Khi ghép, toàn bộ meme được co giãn vào cùng ô 4:3 theo yêu cầu cập nhật: phủ kín ô, giữ đủ nội dung và chữ, không cắt mép. Tỉ lệ hiển thị có thể khác nguồn; ảnh gốc/WebP vẫn giữ nguyên.

Thư viện hiện tại: **14 ảnh gốc**, 14 WebP, tổng dung lượng từ **538.806 byte xuống 442.752 byte**, giảm khoảng **17,8%**. Từng WebP khoảng **12–64 KiB**. Nguồn vốn nhỏ nên không tăng dung lượng lên mức mục tiêu 100–300 KB. Không ảnh nào cần resize; kiểm tra hash xác nhận toàn bộ bản gốc giữ nguyên.

## Kiểm tra và giới hạn

```powershell
npm run test:memes
# Mở server trong terminal khác trước khi chạy bài kiểm tra trình duyệt:
npm run test:memes-browser
```

Kiểm tra trình duyệt dùng camera tổng hợp, xác nhận bốn lượt riêng, chụp lại, tải PNG đủ tám ô, in cùng ảnh, lỗi tải/ghép và màn hình nhỏ. PDF in thử A4 có một trang, nhúng ảnh đủ 3240 × 5400 px. Chưa kiểm tra máy in vật lý hoặc hộp thoại in trên điện thoại thật; có thể tải PNG để in bằng trình xem ảnh.

Chi tiết triển khai và kết quả: [docs/meme-mode.md](../../docs/meme-mode.md). Ảnh nguồn nhỏ vẫn bị giới hạn chi tiết khi in lớn; không dùng AI để dựng lại nội dung meme.
