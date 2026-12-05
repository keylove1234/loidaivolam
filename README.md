# Lôi Đài Võ Lâm — gói đưa lên Cloudflare

Gói này chạy trọn vẹn trên **Cloudflare Workers** (trang game + máy chủ online).
Không cần thuê máy chủ riêng. Máy chủ online dùng một Durable Object để ghép trận, phòng riêng 4 số, chat chung và bảng xếp hạng ELO.

## Cấu trúc
```
public/index.html       ← game (file duy nhất người chơi tải)
src/worker.js           ← cửa vào của Cloudflare, chuyển /ws vào Durable Object
src/hub-core.mjs        ← toàn bộ logic máy chủ (ghép trận, phòng, chat, xếp hạng)
src/server-node.mjs     ← bản chạy thử trên máy tính / VPS (không bắt buộc)
wrangler.jsonc          ← cấu hình triển khai
```

## Cách 1 — Triển khai bằng dòng lệnh (khuyên dùng, ~5 phút)
Cần: tài khoản Cloudflare (miễn phí) và Node.js 18 trở lên trên máy tính.
```
npm install
npx wrangler login        # mở trình duyệt để đăng nhập Cloudflare
npx wrangler deploy
```
Xong sẽ hiện địa chỉ dạng `https://loi-dai-vo-lam.TEN-BAN.workers.dev`. Mở địa chỉ đó, gửi cho bạn bè là chơi online được.

Muốn thử trước trên máy: `npx wrangler dev` rồi mở http://localhost:8787.

## Cách 2 — Qua GitHub (tự cập nhật mỗi lần sửa)
1. Đưa toàn bộ thư mục này lên một kho GitHub.
2. Cloudflare → **Workers & Pages** → **Create** → **Import a repository** → chọn kho.
3. Để trống "Build command". "Deploy command" để mặc định `npx wrangler deploy`.

## Dùng tên miền riêng
Cloudflare → Workers & Pages → chọn `loi-dai-vo-lam` → **Settings** → **Domains & Routes** → **Add** → Custom domain.
(Tên miền cần được quản lý trong Cloudflare.)

## Kiểm tra sau khi đưa lên
- Mở game, vào sảnh: phần đầu sảnh hiện **🟢 Online** và số người đang online.
- Mở 2 thiết bị, cùng bấm **Tìm đối thủ nhanh** (1v1) để ghép trận.
- Địa chỉ `/healthz` trả về `ok` khi Worker đang chạy.

## Lưu ý quan trọng
- **Gói miễn phí:** Durable Object (loại SQLite) có trong gói miễn phí, nhưng có hạn mức theo ngày. Mỗi trận 1v1 gửi khoảng 30 tin nhắn/giây, mà Cloudflare tính 20 tin nhắn WebSocket bằng 1 yêu cầu. Đủ cho nhóm bạn bè; nếu đông người chơi, nên nâng lên gói Workers Paid. Hãy xem trang giá của Cloudflare vì hạn mức có thể thay đổi.
- **Bảng xếp hạng** lưu trong Durable Object, giữ tối đa khoảng 600 người điểm cao nhất.
- **Gian lận:** mỗi máy tự tính chuyển động của mình rồi báo cho đối thủ, nên người cố tình gian lận vẫn làm được. Máy chủ chỉ chặn spam và giới hạn các con số bất thường. Nếu sau này cần thi đấu nghiêm túc, máy chủ phải tự tính toán trận đấu.
- Muốn đổi tên địa chỉ `.workers.dev`: sửa `"name"` trong `wrangler.jsonc` rồi deploy lại.
- Muốn chạy ở nơi khác (VPS): `npm run node` (cổng 3000, đặt `PORT` để đổi). Khi đó cần Nginx/HTTPS và bật chuyển tiếp WebSocket cho `/ws`.
