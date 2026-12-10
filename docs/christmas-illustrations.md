# Minh họa trang trí Noel

Các ảnh được tạo bằng công cụ **image_gen tích hợp**, nền alpha trong suốt. Ảnh gốc được sao chép vào dự án, không phụ thuộc thư mục generated_images khi deploy.

- `public/decor/vintage-santa-corner.png`: Santa tựa hai tay vào góc trên bên trái khung camera, 1536 × 1024 px; ảnh đang sử dụng.
- `public/decor/vintage-santa.png`: Santa đứng, 1024 × 1536 px; giữ làm tham chiếu phong cách, không còn hiển thị trên trang.
- `public/decor/vintage-reindeer-tree.png`: tuần lộc và cây thông phủ tuyết, 1024 × 1536 px.

`src/components/christmas-surround.tsx` dùng `next/image` để phục vụ bản ảnh nhỏ, tối ưu theo màn hình. Trang trí nằm ngoài luồng bố cục, không nhận click, ẩn khỏi trình đọc màn hình. Bông tuyết là đường hình học SVG tĩnh; không có vòng animation hoặc xử lý liên quan camera.

Santa được neo trực tiếp vào wrapper bên ngoài camera, tay tựa lên đường viền trên bên trái; không che pixel của preview. Bề rộng 104 px trên desktop/tablet và 88 px trên điện thoại. Nhãn trạng thái camera được giữ cho trình đọc màn hình và ẩn khỏi thị giác; hàng tiêu đề vẫn cao như cũ để khung không dịch chuyển.

Từ 1280 px, cụm tuần lộc–cây thông ở lề phải có kích thước tính theo khoảng trống thực tế, tối đa 164 px. Dưới 1280 px, cụm này thu còn 70 px ở góc phải tiêu đề; dây đèn ở vị trí này ẩn để tránh chồng chi tiết. Tuyết tăng lên 20 bông ở hai lề và 8 bông trong khoảng trống giữa hai cột. Khi xếp một cột, dùng 3 bông tuyết trong khoảng giữa camera và phần dải ảnh. Tất cả tĩnh, không chạm khung hoặc nút. Không sửa camera, bộ lọc hoặc khung xuất ảnh.

## Prompt Santa bám góc khung (ảnh hiện tại)

Use case: precise-object-edit. Asset type: transparent decorative corner illustration for an existing warm vintage Christmas photobooth website.
Use the reference image as the exact Santa character, painterly gouache style, muted cranberry-red coat, ivory beard and forest-green accents.
Change the pose and composition: make Santa peek and lean over an invisible horizontal ledge at the lower-right of the image, with BOTH ivory mittened hands clearly gripping/resting on that invisible ledge. Friendly three-quarter face looking toward the viewer, head and upper torso occupying the LEFT HALF, shoulders leaning slightly right, forearms reaching toward the lower-right corner. Santa is upper-body only, no legs, no sack, no gift. Mitten fingertips should finish near the bottom edge so the finished cutout can sit on a real website frame border.
Composition: compact LANDSCAPE 3:2 ratio, tightly framed isolated silhouette, very little transparent padding. Keep all head/hat on the left so it can sit in the outer margin while the hands reach the upper-left frame corner. The lower horizontal ledge itself MUST NOT be drawn; only Santa, with transparent background beneath and around him. No frame, no camera, no line, no rectangle or prop to grip, no ground, no shadow halo.
Mood: charming, understated classic mid-century European Christmas card, professional painted illustration, coherent with reference; natural anatomy, two hands, no extra limbs. No text, no watermark, no border, no background. Actual transparent alpha.

## Prompt ông già Noel

Use case: illustration-story. Asset type: transparent website margin ornament for a warm vintage Christmas photobooth, displayed small around 140px wide.
Primary request: one beautifully illustrated full-body Father Christmas / Santa Claus, standing in a gentle three-quarter pose facing slightly toward the right, carrying a small dark green sack of gifts over his shoulder, one small wrapped cream gift in hand. Charming, refined and quiet rather than cartoonish.
Style/medium: professional mid-century European Christmas greeting card illustration, gouache with restrained lithographic shading, clean recognizable silhouette and softly irregular painted edges. Detailed enough to be delightful but legible small. Not a sketch or icon.
Composition: single vertically composed isolated character, entire hat and boots visible, centered and tightly framed with a small transparent margin. No environment, no background rectangle, no ground or broad cast shadow.
Palette: muted cranberry red #a43232, deep forest green #284c3b, warm ivory #faf7f0, subtle brown. No saturated bright red, no blue.
Constraints: true transparent background/alpha; no lettering, no text, no border, no logo, no watermark, no sparkles, no extra characters. Natural charming proportions, classic red coat, cream beard and hat trim.

## Prompt tuần lộc và cây thông

Use case: illustration-story. Asset type: transparent website margin ornament for a warm vintage Christmas photobooth, displayed small around 170px wide.
Primary request: a small elegant Christmas vignette of one gentle standing reindeer in profile facing left, with natural modest antlers, a tiny muted red ribbon at its neck, standing beside one taller dark forest-green Christmas fir lightly dusted in ivory snow. Tree behind reindeer on its right; two or three tiny understated red ornaments and a modest warm cream star atop tree. Fine classic greeting-card charm, tasteful rather than crowded.
Style/medium: professional mid-century European Christmas greeting card illustration, gouache with restrained lithographic shading, clean recognizable silhouettes and softly irregular painted edges. Not a sketch, emoji, icon, or 3D render.
Composition: isolated compact vertical vignette, full deer hooves, tree and star visible, tightly framed with small transparent margin. No environment, no background rectangle, no ground plane, no broad shadows.
Palette: muted cranberry red #a43232, deep forest green #284c3b, warm ivory #faf7f0, soft warm brown deer. No blue or saturated primary colors.
Constraints: true transparent alpha background, no lettering, no text, no border, no logo, no watermark, no extra characters, no scattered objects outside the vignette.
