# Chụp cùng bạn bè từ xa — thiết lập trên Vercel

Website vẫn được cập nhật bằng GitHub → Vercel. Riêng chế độ từ xa dùng **Supabase Postgres + Storage private** để giữ 8 ảnh trong tối đa 48 giờ. Chế độ thường và meme tiếp tục chạy trên thiết bị. Không cần tài khoản cho người chụp; chỉ chủ website tạo một project Supabase để vận hành.

Dự án dùng Node.js **24.x**, trùng major đã kiểm thử cục bộ; Supabase SDK được cài yêu cầu Node.js từ 22 trở lên. `engines.node` trong `package.json` chọn runtime cho lần deploy tiếp theo, tránh project Vercel cũ còn giữ Node 20. [Cách Vercel chọn Node.js](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

## 1. Tạo project và kho ảnh

1. Đăng nhập [Supabase Dashboard](https://supabase.com/dashboard), tạo project riêng cho Kokobooth, chọn vùng gần người dùng. Giữ mật khẩu database ở nơi riêng.
2. Mở **SQL Editor** và chạy toàn bộ file `supabase/migrations/202612180001_remote_photobooth.sql`.
3. Trong Storage, xác nhận bucket `remote-photos` là **Private**, giới hạn tệp 6 MiB, chỉ chấp nhận `image/png`.
4. Không thêm policy public cho bucket hoặc ba bảng `remote_rooms`, `remote_batches`, `remote_rate_windows`. Backend dùng khóa server để thực hiện thao tác đã kiểm tra quyền. Các bảng bật RLS và các hàm RPC chỉ cấp quyền cho `service_role`.

Bucket private chỉ cấp ảnh thông qua đường dẫn có thời hạn; khóa secret/service role bỏ qua RLS nên chỉ được giữ phía server. [Tài liệu Storage access control](https://supabase.com/docs/guides/storage/security/access-control)

## 2. Thêm biến môi trường

Trong Supabase, lấy **Project URL** và **secret key** (hoặc legacy `service_role` key) tại trang Connect / Project Settings → API Keys. Không dùng publishable/anon key thay cho khóa server.

Trong Vercel → project Kokobooth → Settings → Environment Variables, thêm các giá trị theo `.env.example`:

| Tên | Giá trị |
| --- | --- |
| `SUPABASE_URL` | Project URL của Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key hoặc legacy service role key, chỉ phía server |
| `REMOTE_LINK_SECRET` | Chuỗi bí mật ngẫu nhiên ít nhất 32 ký tự để ký link theo từng phòng/quyền |
| `REMOTE_CLEANUP_SECRET` | Chuỗi bí mật ngẫu nhiên **khác** để bảo vệ API dọn ảnh |
| `REMOTE_APP_ORIGIN` | Không bắt buộc: URL chính thức, ví dụ `https://ten-web.vercel.app`, không có dấu `/` cuối |

Có thể tự tạo mỗi chuỗi ngẫu nhiên bằng lệnh dưới đây trên máy của bạn. Chạy hai lần để có hai giá trị khác nhau; dán trực tiếp vào Vercel, không gửi vào chat hoặc GitHub:

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
```

Đặt các biến cho **Production**. Với Preview, chỉ thêm nếu muốn dùng Supabase ở bản preview; nên dùng project Supabase thử nghiệm riêng. Nếu đặt `REMOTE_APP_ORIGIN`, nó phải khớp origin của deployment đó. Để trống biến này sẽ kiểm tra origin hiện tại của request, phù hợp với các URL Preview thay đổi.

Để thử cục bộ, sao chép `.env.example` thành `.env.local`, thay giá trị rồi khởi động lại `npm run dev`. `.env.local` đã được gitignore. Không đặt `NEXT_PUBLIC_` trước bất kỳ khóa nào ở trên.

Push code lên GitHub như hiện tại và **Redeploy** sau khi thêm/sửa Environment Variables. Không cần Python hoặc một server chạy liên tục.

`GET /api/remote/status` chỉ thông báo `{ "configured": true/false }` dựa vào sự có mặt của cấu hình, không hiển thị bí mật và không kiểm chứng database/cron đã chạy. Nếu chưa cấu hình, chế độ từ xa thông báo rõ thay vì tạo link giả; các chế độ cũ tiếp tục sử dụng.

**Không đổi `REMOTE_LINK_SECRET` tùy tiện:** đổi khóa sẽ vô hiệu hóa mọi link đang lưu. Các deployment phục vụ cùng một lượt phải dùng cùng khóa và project Supabase.

## 3. Bật tự động xóa ảnh hết hạn

Không chỉ thêm biến môi trường là ảnh tự được xóa. Cần cài lịch chạy **một lần**:

1. Sau khi URL Production hoạt động, mở file `supabase/schedule-remote-cleanup.sql` trên máy.
2. Trong bản sao riêng để chạy SQL Editor, thay `https://YOUR-SITE.vercel.app/api/remote/cleanup` bằng URL Production của bạn và `REPLACE_WITH_REMOTE_CLEANUP_SECRET` bằng đúng giá trị đã đặt trên Vercel. **Không lưu/commit các giá trị thật vào file trong repo.**
3. Chạy SQL trong Supabase SQL Editor. Script bật `pg_cron`, `pg_net`, Vault; lưu URL/secret vào Vault và lập job `kokobooth-remote-cleanup` mỗi 10 phút.
4. Nếu chạy lại, cập nhật bí mật bằng Dashboard Vault, chỉ chạy lại phần `DO` lập lịch. Không chạy lại hai lệnh `vault.create_secret` vì tên bí mật là duy nhất.
5. Kiểm tra lịch và kết quả HTTP:

```sql
select jobid, jobname, schedule, active
from cron.job where jobname = 'kokobooth-remote-cleanup';

select status_code, timed_out, error_msg, created
from net._http_response order by created desc limit 10;
```

HTTP **200** nghĩa là API chạy thành công. **401** thường do cleanup secret không khớp; **503** thường do thiếu biến môi trường, sai quyền hoặc chưa chạy migration. Nếu dùng bảo vệ truy cập Vercel cho Production, phải cấu hình cho job gọi được API này; API vẫn tự yêu cầu cleanup secret. Không dùng URL Preview được bảo vệ làm đích lịch dọn.

Supabase hỗ trợ `pg_cron` kết hợp `pg_net` để gọi HTTP theo lịch và lưu bí mật trong Vault. Cách này không cần Vercel Cron chạy mỗi 10 phút. [Tài liệu lập lịch](https://supabase.com/docs/guides/functions/schedule-functions), [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net)

### 48 giờ được thực thi thế nào?

- **48 giờ tính từ lúc tạo lượt:** tất cả API của lượt từ chối truy cập/hoàn tất khi hết hạn, kể cả khi lịch dọn chưa chạy.
- URL đọc từng ảnh sống tối đa 5 phút và không dài hơn thời gian còn lại của lượt. Link mời/xem thành phẩm luôn đi qua kiểm tra hạn.
- Lịch xóa file thực tế ở lần chạy tiếp theo, thường trong 10 phút nếu dịch vụ và lịch chạy bình thường. Không hứa xóa vật lý đúng một giây nếu mạng hoặc scheduler bị gián đoạn.
- Link upload do Supabase cấp có hiệu lực tới 2 giờ. Không bật ghi đè (`upsert:false`); ảnh đã lưu không thể bị thay thế bằng link upload cũ. Vì link upload không thể thu hồi riêng lẻ, metadata đường dẫn được giữ thêm 2 giờ 15 phút và tiếp tục dọn đường dẫn hết hạn, để bắt cả file tải lên muộn. Metadata chỉ bị xóa sau khi có lần xóa Storage thành công vượt qua cửa sổ này. [Tài liệu upload có chữ ký](https://supabase.com/docs/guides/storage/uploads/standard-uploads)
- Lượt upload chưa hoàn tất bị từ chối commit sau 2 giờ; file nháp được dọn sau 2 giờ 15 phút. Khoảng đệm 15 phút lớn hơn thời gian tối đa của API complete (60 giây), tránh dọn nhầm batch đang kiểm tra ảnh. Lỗi xóa Storage giữ lại metadata để lịch sau thử lại.
- Mỗi lần chạy dọn tối đa 100 batch. Metadata ghi lần xóa thành công để các batch chưa được dọn được ưu tiên ở lần tiếp theo; `hasMore:true` nghĩa là lần lịch sau tiếp tục. Nếu request bị timeout, các batch chưa xóa thành công vẫn còn manifest để thử lại.
- Ảnh đã tải về thiết bị của người dùng không thể bị xóa từ xa.

## 4. Kiểm tra trước khi gửi cho bạn bè

1. A mở website, chọn frame/màu và bắt đầu lượt từ xa. Chụp 4 ảnh, giữ/chụp lại từng ảnh, lưu thành công rồi sao chép link mời.
2. Mở link mời ở trình duyệt riêng hoặc điện thoại B. Không đăng nhập Supabase. Kiểm tra A ở trái, B chụp ở phải, frame/màu được khóa theo A.
3. Hoàn tất B, tải và in thành phẩm đủ 8 ảnh. A bấm cập nhật để tải/in cùng kết quả. Đóng trang rồi mở lại link để kiểm tra phục hồi.
4. Tạo một lượt thứ hai: ảnh và link không được lẫn. Link thành phẩm chỉ đọc; link mời không được ghi đè 4 ảnh A hoặc ảnh B đã chốt.
5. Kiểm tra Android và iPhone thật. Bộ kiểm tra desktop/mobile mô phỏng không thay cho thử Safari/Chrome trên thiết bị thật hoặc thử mạng di động.
6. Xác nhận job cleanup thực sự có HTTP 200, không chỉ thấy `cron.job.active=true`. Có thể tạo lượt thử, rồi chỉ trong project thử nghiệm chỉnh `expires_at` về quá khứ, gọi API để thấy 410 và chờ job dọn ảnh. Không sửa các lượt người dùng thật.

## 5. Giới hạn mặc định và theo dõi

Đây là chế độ không đăng nhập; link là quyền truy cập. Ai nhận được link có thể dùng quyền của link đó. Không công khai link chủ lượt; khi cần chia sẻ thành phẩm, dùng link xem.

Các giới hạn trong migration nhằm chặn tạo phòng/upload không giới hạn:

- 5 lượt mới / IP / 24 giờ, 20 lượt mới toàn website / 24 giờ, tối đa 20 lượt chưa hết hạn.
- 120 request đọc và 60 request ghi / IP / phút, dùng bộ đếm chung trong Postgres, không dùng RAM riêng của từng Vercel Function. IP được HMAC trước khi lưu; trên Vercel sử dụng `x-forwarded-for` do nền tảng cung cấp. Nếu chuyển sang proxy/self-host khác, cần điều chỉnh việc tin header IP ở `clientIdentity`.
- Tối đa 3 batch upload mỗi bên đang còn lưu; mỗi batch đúng 4 ảnh, tối đa 6 MiB/ảnh. Backend kiểm tra PNG bằng giải mã Sharp đầy đủ, tối đa 4096 pixel mỗi chiều / 12 megapixel; không thay màu, resize hoặc xử lý lại khuôn mặt.
- Toàn kho tối đa **32 batch** được đặt chỗ nguyên tử trước khi cấp link upload, kể cả nháp/metadata hết hạn chưa dọn. Mỗi batch dự phòng 4 × 6 MiB, nên dữ liệu ảnh được cấp quyền tải lên không vượt **768 MiB**. Bộ đếm nhả chỗ sau cleanup; ảnh có sẵn/được chủ project tải thủ công ngoài luồng này không nằm trong mức dự phòng đó.

Các con số này là giới hạn ứng dụng, **không phải cam kết quota/giá của Supabase hoặc Vercel**. Theo dõi Storage, egress và Functions trong Dashboard; kiểm tra gói tài khoản của bạn trước khi tăng giới hạn. Nhiều người chung Wi-Fi dùng chung giới hạn IP. Khi đầy, API trả 429 và thông báo thử lại; không tạo thành phẩm rỗng.

Không xóa trực tiếp hàng trong `storage.objects` để dọn file: việc xóa thực tế được thực hiện bằng Supabase Storage API rồi mới dọn metadata. Không thêm ảnh chụp vào GitHub, `public/`, log, hoặc analytics.

## Các kiểm tra trong repo

```powershell
npm run test:remote-backend
npm run test:remote-client
npm run test:remote
npm run typecheck
npm run lint
npm run build
```

Backend tests dùng repository/Storage giả lập và mock HTTP SDK để kiểm tra quyền theo phòng, PNG lỗi, đủ 4 ảnh, retry idempotent, một người thắng khi 2 tab cùng hoàn tất, hết hạn trong lúc commit, dọn nháp/late uploads và giữ manifest khi xóa lỗi. Những kiểm tra này không chứng minh project Supabase thật đã áp dụng RLS/migration hoặc job cron thật đã nhận HTTP; cần hoàn tất bước 4 trên deployment của bạn.
