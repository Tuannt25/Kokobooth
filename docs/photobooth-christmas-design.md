# Photobooth Giáng sinh — Christmas Memory Strip

Ngày cập nhật: 10/12/2026 (Asia/Saigon).

Trạng thái: Concept và stack đã được xác nhận. Bản đầu đã được triển khai bằng Hallmark, Next.js + TypeScript và kiểm tra tự động với camera giả lập. Chưa kiểm chứng camera vật lý hoặc luồng lưu trên điện thoại thật; xem [hướng dẫn chạy](../README.md) và [kết quả kiểm tra](./verification.md).

Tài liệu tách theo trách nhiệm:

- [Frontend: Next.js, TypeScript và UI/UX](./frontend.md).
- [Backend: phạm vi máy chủ và hạ tầng cho bản đầu](./backend.md).

## 1. Ý định đã thống nhất

- Xây dựng một website mang lại cảm giác chụp photobooth thật, chủ đề Giáng sinh.
- Thành phẩm là một dải dọc chứa bốn bức ảnh chụp ở bốn thời điểm khác nhau.
- Mỗi bức có một lượt đếm ngược riêng đủ 5 giây; người dùng đổi tư thế giữa các lần chụp.
- Các bức ảnh được chuyển trắng đen; khung và đồ trang trí giữ màu Giáng sinh.
- Khung có nền đỏ–trắng và một dây đèn trang trí cây thông quấn quanh toàn bộ viền ngoài của dải ảnh.
- Sau mỗi ảnh, người dùng xem lại để giữ hoặc chụp lại. Khi duyệt đủ bốn ảnh, tải dải ảnh có khung, từng ảnh riêng hoặc một ZIP chứa cả năm file.
- Ý tưởng và hành vi được chốt trước khi triển khai. Người dùng sau đó gọi Hallmark để xây UI/UX và chức năng của bản đầu.

Mục đích: tạo một kỷ niệm Giáng sinh có thể lưu về máy, với trải nghiệm đổi tư thế và chụp lần lượt như một phiên photobooth.

## 2. Phạm vi và giả định

Các giả định làm việc dưới đây đã được trình bày trong thảo luận. Những thông số đề xuất chi tiết hơn được đánh dấu riêng để tránh nhầm với yêu cầu người dùng đã chốt.

| Nội dung | Giả định cho bản đầu |
| --- | --- |
| Người dùng | Cá nhân, bạn bè; dùng camera trên laptop hoặc điện thoại. |
| Quy mô | Bản đầu cho sử dụng cá nhân và nhóm nhỏ; chưa có yêu cầu vận hành sự kiện lớn hoặc chỉ tiêu tải đồng thời. |
| Cách bắt đầu | Bấm chụp ảnh đầu tiên, duyệt sau mỗi ảnh trước khi sang lượt tiếp. |
| Riêng tư | Xử lý ảnh trên thiết bị; không tự gửi ảnh lên máy chủ. |
| Lưu trữ | Ảnh tạm thuộc phiên đang mở; chưa yêu cầu khôi phục sau khi tải lại hoặc đóng trang. |
| Bảo trì | Ưu tiên ít thành phần, dễ tự quản lý và chi phí vận hành thấp. |
| Ngoài phạm vi | Phát hiện khuôn mặt, nhận diện danh tính, tài khoản, thanh toán và kết nối máy in. |

Người dùng đã bổ sung ảnh tham chiếu để chỉnh chất trắng đen. Khung Giáng sinh và bố cục dải ảnh đã thống nhất được giữ nguyên; ảnh tham chiếu mới được dùng cho tông màu và độ nét.

## 3. Concept thành phẩm

Tên concept làm việc: **Christmas Memory Strip**. Tên này phục vụ mô tả ý tưởng, chưa phải tên thương hiệu được chốt.

Hướng cảm xúc: một dải ảnh giấy trắng đen được trang trí thủ công cho Giáng sinh, có ánh đèn ấm và khoảng trống thoáng quanh ảnh.

### Khung và màu sắc

- Nền giấy trắng ngà, viền đỏ mảnh.
- Đỏ và trắng là hai màu chính. Xanh thông và vàng ấm là màu phụ cho dây điện, cành thông và ánh đèn.
- Họa tiết kẹo sọc đỏ–trắng chỉ xuất hiện ở một số điểm nhấn để giữ phần ảnh nổi bật.
- Bốn ô ảnh xếp dọc, cùng kích thước và cùng khoảng cách.
- Phần đầu có nhánh thông nhỏ và nơ đỏ. Phần chân rộng hơn một chút, đặt cây thông nhỏ và dòng “Merry Christmas”.

### Dây đèn

- Một dây đèn chạy quanh cả dải ảnh, thay vì tạo bốn vòng riêng quanh từng ô.
- Dây màu xanh thông, uốn nhẹ; có đoạn vòng vào phần viền giấy để gợi cảm giác được quấn thật.
- Bóng đèn chủ yếu vàng ấm, xen một số bóng đỏ và xanh lá.
- Bóng đèn, quầng sáng và dây đều nằm trong kích thước của ảnh xuất. Chừa lề để không bị cắt sáng ở mép.
- Đồ trang trí tập trung ở viền, đầu và chân dải ảnh; giữ vùng ảnh thoáng.
- File PNG lưu ánh đèn dưới dạng hình tĩnh. Chuyển động hoặc nhấp nháy không phải yêu cầu của bản đầu.

### Chất ảnh

- Trắng đen có vùng đen sâu, tương phản rõ theo ảnh mẫu, giữ chi tiết da và tóc; tăng nét nhẹ có giới hạn.
- Bộ lọc chỉ áp dụng vào bốn bức ảnh; màu đỏ, xanh và vàng của khung được giữ nguyên.
- Hạt phim nhẹ là lựa chọn thẩm mỹ cần thử khi làm UI/UX, chưa bắt buộc bật mặc định.
- Hướng ảnh và vùng cắt trong thành phẩm phải khớp phần người dùng thấy khi canh hình.

Các mã màu, font, độ dày viền, kích thước họa tiết và kích thước chính xác của ô ảnh thuộc bước UI/UX.

## 4. Luồng chụp

Luồng chính:

**Mở trang → bật camera → canh hình → đếm 5 giây → xem ảnh → chụp lại hoặc giữ & chụp tiếp → duyệt đủ 4 ảnh → tải dải ảnh / từng ảnh riêng / trọn bộ ZIP.**

Quy tắc hành vi cần giữ khi triển khai:

1. Chỉ cho bắt đầu khi camera đã có hình và các tài nguyên khung cần thiết đã sẵn sàng.
2. Mỗi lượt hiển thị 5, 4, 3, 2, 1; mỗi số tồn tại một giây. Kết thúc lượt mới chụp một bức.
3. Mỗi lần chụp phải lấy hình mới từ camera tại thời điểm đó và lưu vào đúng vị trí từ 1 đến 4.
4. Chỉ tăng số ảnh đã giữ sau khi người dùng chấp nhận ảnh. Lượt chụp thất bại hoặc chụp lại không thay các ảnh đã giữ.
5. Sau mỗi ảnh thành công, dừng ở bước xem lại không giới hạn thời gian. Chọn giữ mới bắt đầu lượt 5 giây tiếp theo; chụp lại đếm đủ 5 giây cho cùng vị trí.
6. Ảnh thứ tư vẫn phải duyệt. Giữ tấm cuối mới kết thúc phiên, giải phóng camera và mở các lựa chọn tải xuống.
7. Trong lúc phiên đang chạy, thao tác bấm bắt đầu lặp lại không được tạo thêm một chuỗi đếm ngược.

Bốn lượt đếm có tổng thời gian danh nghĩa là 20 giây; các lượt chụp lại thêm 5 giây mỗi lượt. Thời gian xem lại, mở camera, ghi và ghép ảnh nằm ngoài thời gian đếm; không cam kết toàn bộ phiên kết thúc đúng sau 20 giây.

Đề xuất quy ước khi thiết kế UI/UX: camera trước có thể hiển thị như gương để dễ tạo dáng; ảnh xuất phải giữ cùng hướng đã cho người dùng xem. Cần quyết định quy ước này một lần và áp dụng nhất quán.

## 5. Kiến trúc được chọn và phương án đã cân nhắc

### Stack triển khai

| Công nghệ | Vai trò |
| --- | --- |
| Next.js App Router, dựa trên React | Tổ chức trang, layout và các thành phần giao diện. |
| TypeScript | Mô tả dữ liệu ảnh, khung và trạng thái phiên chụp. |
| Tailwind CSS kết hợp CSS riêng | Xây dựng bố cục trên laptop/điện thoại và phong cách Giáng sinh. |
| SVG | Tạo tài nguyên dây đèn, cành thông, nơ và họa tiết khung. |
| Canvas 2D | Chuyển trắng đen, ghép ảnh với khung và tạo PNG hoàn chỉnh. |

Phần tương tác với camera và xử lý ảnh thuộc phía trình duyệt. Việc dùng Next.js không làm thay đổi quyết định giữ ảnh trên thiết bị; bản đầu chưa cần API xử lý ảnh, cơ sở dữ liệu hoặc dịch vụ Python.

Phương án frontend đã cân nhắc là React + Vite + TypeScript: phù hợp ứng dụng một trang và có cách triển khai tĩnh gọn. Chọn Next.js theo hướng người dùng muốn sử dụng, với cấu trúc trang và layout có sẵn.

Nguồn kỹ thuật: [cài đặt Next.js với TypeScript và Tailwind CSS](https://nextjs.org/docs/app/getting-started/installation), [phân chia Server/Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) và [React + TypeScript trong Vite](https://vite.dev/guide/).

### Phương án được chấp nhận: xử lý trong trình duyệt

Web đảm nhiệm lấy hình camera, điều khiển lượt chụp, chuyển trắng đen, ghép khung và tạo file tải về. Không cần máy chủ xử lý ảnh cho phạm vi hiện tại.

Trình duyệt cung cấp API lấy hình camera qua `getUserMedia()`. Khi triển khai công khai cần HTTPS và quyền camera do người dùng cấp; chỉ yêu cầu video, không yêu cầu microphone. Xem [tài liệu camera của MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

Canvas có thể xử lý điểm ảnh để tạo ảnh trắng đen và xuất kết quả thành PNG bằng `toBlob()`. Xem [xử lý điểm ảnh](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Pixel_manipulation_with_canvas) và [xuất ảnh Canvas](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob).

Lý do chọn: phù hợp chức năng hiện tại, ít thành phần cần vận hành và hỗ trợ mục tiêu giữ ảnh trên thiết bị. Thêm mẫu khung hoặc điều chỉnh phong cách trắng đen vẫn nằm trong cùng hướng kiến trúc.

Giới hạn: hiệu năng và khả năng lưu file phải được kiểm tra trên các thiết bị mục tiêu; chất lượng đầu vào phụ thuộc camera.

### Phương án đã cân nhắc: web kết hợp Python

Camera vẫn được truy cập từ phía người dùng; máy chủ Python nhận ảnh để xử lý và trả lại kết quả. Hướng này làm tăng công việc truyền ảnh, vận hành máy chủ, xử lý lỗi mạng và quản lý dữ liệu ảnh.

Đánh giá thiết kế: chưa có nhu cầu xử lý chuyên sâu đủ để bù cho độ phức tạp đó. Chưa đưa Python vào bản đầu.

## 6. Thành phần và luồng dữ liệu

Các thành phần logic để bàn giao cho bước triển khai sau:

| Thành phần | Trách nhiệm |
| --- | --- |
| Camera | Xin quyền, mở luồng hình, báo trạng thái và giải phóng camera khi kết thúc sử dụng. |
| Điều phối phiên chụp | Quản lý lượt 1–4, đếm ngược, ghi ảnh và ngăn các phiên chạy trùng. |
| Xử lý ảnh | Chuyển từng bức sang trắng đen với cùng công thức màu và quy tắc cắt. |
| Ghép thành phẩm | Đặt bốn bức ảnh vào bố cục, thêm khung, đèn, ánh sáng và chữ. |
| Xuất ảnh | Tạo PNG từ toàn bộ thành phẩm và cung cấp thao tác lưu về máy. |

Luồng dữ liệu: **camera → bốn ảnh tạm riêng biệt → xử lý trắng đen → ghép cùng khung → một PNG hoàn chỉnh → người dùng lưu về thiết bị.**

Đề xuất kỹ thuật quan trọng: phần xem thành phẩm và phần xuất ảnh dùng chung mô tả bố cục. Những chi tiết bắt buộc có trong file tải về, gồm cả quầng sáng, phải được ghép vào ảnh cuối.

Tài nguyên khung nên được đóng gói cùng website hoặc phân phối với cấu hình truy cập phù hợp. Ảnh từ nguồn khác không có quyền CORS có thể khiến Canvas không xuất được, theo [tài liệu Canvas của MDN](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Pixel_manipulation_with_canvas).

## 7. Quy cách ảnh tải về

- Một file PNG chứa toàn bộ dải ảnh cùng khung và đồ trang trí.
- Nền giấy được giữ trong PNG.
- Bốn bức giữ đúng thứ tự chụp.
- Ảnh xuất giữ nguyên hướng, vùng cắt và màu sắc của bản xem thành phẩm.
- Kích thước xuất được xác định theo mẫu khung, độc lập với kích thước hiển thị trên màn hình.
- Bản hiện tại giữ tỉ lệ 1:3 và xuất 1800 × 5400 pixel, nâng từ 1200 × 3600 theo phản hồi ảnh chưa đủ nét.
- Tăng kích thước xuất không tạo thêm chi tiết mà camera đầu vào không có.
- Nút tải chỉ hoàn tất khi đã tạo được file; nếu tạo file thất bại, giữ thành phẩm để người dùng thử lại.
- Trên điện thoại, cần kiểm tra riêng thao tác tải/lưu vào ứng dụng Ảnh theo luồng mà trình duyệt hỗ trợ.

## 8. Yêu cầu chất lượng và tình huống lỗi

### Hiệu năng và quy mô

Mục tiêu là camera xem trước mượt và ghép/xuất ảnh trong vài giây trên thiết bị phổ thông. Chưa có số đo thực tế hoặc cam kết hiệu năng. Khi triển khai phải chọn thiết bị tham chiếu để đo, đặc biệt ở bước ghép PNG trên điện thoại.

Mỗi phiên chỉ cần giữ bốn ảnh và thành phẩm đang sử dụng. Khi chụp phiên mới hoặc rời luồng chụp, giải phóng tài nguyên không còn cần thiết. Chưa có yêu cầu lưu album hoặc lịch sử nhiều phiên.

### Riêng tư

Không tự tải ảnh camera lên máy chủ; không ghi ảnh vào nhật ký hoặc hệ thống phân tích. Chỉ mở camera sau thao tác rõ ràng của người dùng, không yêu cầu microphone và dừng camera khi không còn sử dụng.

Giả định lưu trong phiên đồng nghĩa với việc tải lại hoặc đóng trang có thể làm mất ảnh chưa tải về. Đây là giới hạn cần phản ánh rõ trong luồng sản phẩm nếu người dùng bắt đầu lại hoặc rời trang.

### Độ ổn định

| Tình huống | Hành vi đề xuất |
| --- | --- |
| Từ chối quyền camera hoặc không có camera | Giải thích nguyên nhân, cung cấp cách thử lại; chưa khởi chạy đếm ngược. |
| Camera bị gián đoạn | Dừng lượt hiện tại, giữ các ảnh đã ghi trong phiên và cho thử lại khi camera sẵn sàng. |
| Chuyển sang tab khác hoặc khóa màn hình | Hủy lượt đếm đang dở; khi quay lại, yêu cầu tiếp tục và đếm lại đủ 5 giây cho lượt đó. |
| Tài nguyên khung chưa tải xong | Chưa cho bắt đầu; thông báo trạng thái và cho thử lại nếu tải thất bại. |
| Chưa đủ bốn ảnh hợp lệ | Chưa xuất thành phẩm; chỉ tiếp tục các lượt còn thiếu. |
| Tạo PNG lỗi | Giữ bốn ảnh và bản xem thành phẩm để thử xuất lại. |
| Bấm bắt đầu hoặc tải nhiều lần | Ngăn tác vụ trùng trong khi tác vụ tương ứng đang chạy. |

### Bảo trì

Giữ nội dung khung và quy tắc phiên chụp tách biệt về trách nhiệm để thay mẫu trang trí mà không đổi nhịp chụp. Stack dùng Next.js App Router + TypeScript + Tailwind CSS, SVG và Canvas 2D. Chưa chọn thư viện giao diện bổ sung hoặc nhà cung cấp hosting.

## 9. Tiêu chí nghiệm thu cho bước triển khai

Đây là kế hoạch kiểm chứng, chưa phải kết quả kiểm thử.

1. Một phiên tạo đúng bốn ảnh bằng bốn lần lấy hình riêng; thay đổi tư thế để kiểm tra thứ tự và sự khác biệt.
2. Mỗi lượt có đủ một chu kỳ 5 giây; không chụp đồng loạt và không chụp hai lần ở một lượt.
3. Tất cả ảnh trong dải là trắng đen, còn khung, đèn và họa tiết vẫn giữ màu.
4. PNG mở được sau khi tải và chứa đầy đủ bốn ảnh, khung, dây đèn, quầng sáng và chữ; không bị cắt ở mép.
5. Vùng cắt, hướng ảnh và bố cục tải về khớp bản xem thành phẩm.
6. Khi đổi kích thước màn hình hoặc xoay điện thoại, thứ tự ảnh và quy cách xuất vẫn nhất quán.
7. Thử từ chối quyền, ngắt camera và rời tab giữa lượt đếm; các ảnh đã ghi trong phiên không bị thay thế hoặc mất thứ tự.
8. Thử bấm bắt đầu nhiều lần để bảo đảm chỉ có một chuỗi chụp.
9. Kiểm tra luồng lưu PNG trên laptop, Android và iPhone bằng các trình duyệt mục tiêu được chọn khi triển khai.
10. Kiểm tra mạng và nhật ký để xác nhận ảnh không được tự gửi đi.

## 10. Nhật ký quyết định

| Quyết định | Lựa chọn đã cân nhắc | Lý do và trạng thái |
| --- | --- | --- |
| Chụp bốn lần riêng, mỗi lần 5 giây | Lấy cùng lúc hoặc sao chép một ảnh vào bốn ô | Yêu cầu trực tiếp của người dùng: bốn tư thế/thời điểm khác nhau. Đã chốt. |
| Chức năng là chụp, chuyển trắng đen và ghép khung | Thêm phát hiện khuôn mặt | Người dùng chọn phương án A. Đã chốt. |
| Dây đèn quấn quanh viền ngoài của cả dải | Khung đỏ–trắng đơn giản | Người dùng bổ sung mong muốn giống dây đèn trang trí cây thông và xác nhận concept. Đã chốt. |
| Ảnh trắng đen, đồ trang trí giữ màu | Chuyển toàn bộ thành phẩm sang trắng đen | Giữ sự tương phản giữa ảnh kỷ niệm và không khí Giáng sinh. Đã chốt. |
| Tải một PNG gồm cả ảnh và khung | Chỉ tải ảnh chụp rời | Người dùng yêu cầu lưu thành phẩm kèm toàn bộ frame. Đã chốt. |
| Xử lý trong trình duyệt | Web kết hợp máy chủ Python | Phạm vi hiện tại chưa cần xử lý máy chủ; giảm vận hành và hỗ trợ mục tiêu riêng tư. Người dùng đã chấp nhận. |
| Next.js App Router + TypeScript; Tailwind CSS, SVG và Canvas 2D | React + Vite + TypeScript | Người dùng đề xuất Next.js + TypeScript, sau đó yêu cầu lưu phương án stack đã được tư vấn. Lựa chọn này giữ nguyên việc xử lý ảnh trong trình duyệt. |
| Tách tài liệu frontend và backend | Gộp toàn bộ vào một bản mô tả kỹ thuật | Theo yêu cầu người dùng; backend được mô tả đúng phạm vi hiện tại, chưa cần dịch vụ xử lý ảnh riêng. |
| Triển khai bản đầu bằng Hallmark | Chỉ dừng ở đặc tả | Người dùng gọi Hallmark và yêu cầu đọc các tài liệu để xây ứng dụng. Đã có code và kiểm tra tự động bằng camera giả lập. |
| Bàn giao ý tưởng trước UI/UX | Thiết kế giao diện hoặc viết code ngay | Người dùng sẽ gọi skill khác cho UI/UX. Đã chốt. |

Các rủi ro đã nêu trong thảo luận gồm hiệu năng trên điện thoại và chi phí/quyền riêng tư khi dùng máy chủ xử lý ảnh. Cần kiểm chứng thêm luồng lưu PNG, tính nhất quán của vùng cắt và khả năng xuất đầy đủ họa tiết khi triển khai.

## 11. Brief bàn giao cho UI/UX

Thiết kế một website photobooth chủ đề Giáng sinh theo concept Christmas Memory Strip, dùng Next.js App Router + TypeScript + Tailwind CSS. Người dùng bật camera, canh hình và bấm bắt đầu một phiên tự động gồm bốn lượt chụp riêng; mỗi lượt đếm ngược đủ 5 giây. Thành phẩm là một dải dọc chứa bốn ảnh trắng đen, nền giấy trắng ngà, viền đỏ và dây đèn xanh thông quấn quanh toàn bộ viền ngoài. Bóng đèn vàng ấm xen đỏ/xanh; thêm nhánh thông, nơ đỏ và cây thông nhỏ với mức độ tiết chế. Tập trung đồ trang trí ở viền, đầu và chân để giữ vùng ảnh thoáng. Sau khi chụp, cho xem thành phẩm và tải một PNG có đầy đủ cả ảnh lẫn khung, đèn, ánh sáng và chữ. Dùng SVG cho họa tiết và Canvas 2D để ghép thành phẩm trong trình duyệt. Thiết kế cho laptop và điện thoại; thể hiện rõ trạng thái camera, lượt chụp, đếm ngược, xử lý thành phẩm, lỗi và tải ảnh. Giữ nguyên các ràng buộc chức năng đã chốt; chi tiết giao diện thuộc bước tiếp theo.

## 12. Điểm còn mở

- Ảnh tham chiếu trắng đen đã được cung cấp; điều chỉnh bố cục theo ảnh này chỉ khi người dùng yêu cầu thêm.
- Chốt kích thước ô ảnh, tỉ lệ toàn dải, font, mã màu và mật độ trang trí trong bước UI/UX.
- Thử mức tương phản trắng đen và quyết định có dùng hạt phim nhẹ hay không.
- Chọn quy ước ảnh như gương và bảo đảm bản xem/xuất ảnh khớp nhau.
- Chọn thiết bị và trình duyệt tham chiếu trước khi cam kết các chỉ tiêu hiệu năng cụ thể.

Những điểm này không thay đổi concept hoặc hướng kỹ thuật đã được chấp nhận.

## 13. Bản đầu đã triển khai

Ứng dụng chọn thông số xuất tạm 1800 × 5400 pixel và vùng ảnh 4:3. Camera trước được hiển thị như gương; file xuất khớp hướng và vùng cắt của bản xem. Dải ảnh sử dụng một renderer SVG chung cho preview và PNG để giữ đầy đủ đồ trang trí.

UI/UX được xây theo phạm vi màn hình ứng dụng của Hallmark, gồm camera lớn, dải ảnh bên cạnh trên desktop và bố cục một cột trên điện thoại. Không dùng ảnh người làm mẫu khi chưa có ảnh từ người dùng. Kết quả kiểm tra và giới hạn được ghi riêng trong [verification.md](./verification.md).
