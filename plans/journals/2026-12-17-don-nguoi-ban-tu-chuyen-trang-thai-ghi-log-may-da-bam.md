---
title: "Đơn người bán tự chuyển trạng thái: ghi log máy đã bấm"
date: 2026-12-17
summary: "Lệnh chuyển trạng thái đến từ một trang người bán khác, không phải code web; thêm log seller transition kèm phiên, IP, User-Agent và deploy api tiendouong"
---

# Đơn người bán tự chuyển trạng thái: ghi log máy đã bấm

## What happened

Người bán báo đơn X4SKNZ, ZB83P2 và PBSLPT tự đổi trạng thái (sent → accepted → delivering → paid/failed trong 3–5 giây) khi chuyển menu rồi quay lại "Đơn".

- `order_events` ghi mọi bước là `actor = seller`; API log có từng `POST /api/seller/orders/:id/transition` riêng, và có `GET …/vietqr` (chỉ gửi khi bấm "Xem mã QR"). Scheduler không tham gia.
- Code web: chỉ `run()` trong `order-actions.tsx` (gắn với nút bấm) gọi `runTransition`. Không `useEffect` nào gọi lệnh chuyển. Bản build trên `tiendouong.sidecup.app` khớp `master`.
- Dựng lại bằng Playwright (API giả) trên mobile và desktop, ba trạng thái: 0 lệnh chuyển.
- Bằng chứng quyết định: đoạn ghi `pointerdown/click/keydown/focus/blur` và bọc `fetch` dán vào tab người bán của chủ quán. Tab đó **không gửi lệnh chuyển nào** với đơn PBSLPT. Tab mất focus lúc 17:05:43.06; 0,9 giây sau server nhận `me + settings + notifier` (một trang người bán **khác** được focus), rồi ba lệnh chuyển cách nhau ~1,2 giây.
- Trên máy này không có phiên Claude Code, Playwright hay Chrome headless nào điều khiển trình duyệt lúc đó; trình duyệt của Orca IDE không truy cập sidecup. Chưa xác định được nguồn (cửa sổ Chrome khác, máy Windows có extension Claude, điện thoại, Chrome Remote Desktop).

## Decision

Không sửa luồng web vì không có lỗi. Thêm dòng log `"msg":"seller transition"` cho mọi lệnh chuyển của người bán (thành công lẫn bị từ chối): `order_id`, `code`, `from`, `to`, `request_id`, `session_id`, `ip`, `cf_ip`, `user_agent`.

- `session_id` = 12 hex đầu của sha256(nonce phiên) (`auth.Session.ID`), không dựng lại được cookie. `SellerAuth` nhận `verify func(raw) (sessionID, error)` và đặt `httpx.SessionIDKey`.
- `cf_ip` lấy từ `CF-Connecting-IP` và log riêng, không đổi `RemoteIPHeaders` của Gin: sau Caddy (VPS) header này do khách tự gửi, dùng nó cho rate limit sẽ cho phép né giới hạn.
- IP và User-Agent chỉ ghi cho người bán, không cho khách (`docs/runbook.md`, mục Dữ liệu cá nhân).
- Deploy riêng `api` của stack `sidecup-tiendouong` (không migration, web không đổi). Image cũ gắn nhãn `sidecup-tiendouong-{api,web}:before-transition-log`.

Ghi chú môi trường: Postgres trong container mới trên máy này treo ở bước `pg_ctl` của entrypoint (`could not send stop signal: Permission denied`, AppArmor). Chạy được bằng `--user 70:70 --entrypoint sh -c 'initdb … && exec postgres …'`. Với cách đó, `go test -race -tags integration ./...` xanh toàn bộ, kể cả `internal/app` và `internal/platform/db` (các test topping trước đây chưa chạy được).

## Next steps

- Đợi lần đổi trạng thái lạ tiếp theo, đọc `docker logs sidecup-tiendouong-api-1 | grep '"seller transition"'` để biết `session_id`, `cf_ip`, `user_agent` của máy đã bấm.
- Nếu là máy lạ: xoay `SESSION_SECRET` để đăng xuất mọi máy.
- Code thay đổi chưa commit.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
