# Thiết kế giao diện khách

Quy tắc cho mọi màn khách (`/`, `/t/:token`, `/o/:id`, `/revoked`, 404). Màn người bán dùng chung token và component nhưng không bắt buộc theo phần "Giọng văn" và "Thương hiệu"; quy tắc riêng của chúng ở [Màn người bán](#màn-người-bán). Giá trị token chỉ nằm trong code; tài liệu này nói **khi nào dùng cái gì**.

| Nguồn | Nội dung |
|-------|----------|
| [`apps/web/src/index.css`](../apps/web/src/index.css) | Bảng màu UpNext, gradient, bo góc, bóng, font, token chuyển động, luật giảm chuyển động, hiệu ứng sheet và số món |
| [`apps/web/src/shared/ui/button.tsx`](../apps/web/src/shared/ui/button.tsx) | Biến thể nút, gồm `cta` (gradient) |
| [`apps/web/src/shared/ui/bottom-sheet.tsx`](../apps/web/src/shared/ui/bottom-sheet.tsx) | Sheet `<dialog>` gốc |
| [`apps/web/src/shared/layout/customer-brand.tsx`](../apps/web/src/shared/layout/customer-brand.tsx) | Dòng thương hiệu |
| [`apps/web/src/shared/hooks/use-document-head.ts`](../apps/web/src/shared/hooks/use-document-head.ts) | Tiêu đề tab và `noindex` |
| [`apps/web/index.html`](../apps/web/index.html) | `theme-color`, mô tả, thẻ Open Graph, khung tĩnh trước khi JS chạy |

## Màu và hình khối

- Navy (`--primary`) là màu chính: chữ đậm, nút thường, viền focus, dòng thương hiệu.
- Gradient cam → đỏ (`--gradient-accent`) chỉ dành cho **một** nút hành động chính mỗi màn, qua `<Button variant="cta">` (hoặc `buttonVariants({ variant: "cta" })` cho `<Link>`). Ví dụ: "Đặt nước" trong giỏ (giỏ có đồ ăn thì "Đặt món"), "Gọi thêm nước" khi đơn đã đóng (đơn có đồ ăn thì "Gọi thêm món"). Không dùng gradient cho nền, chữ hay hành động phụ; khi màn đã có CTA thì hành động khác dùng `default` hoặc `outline`.
- Chấm gradient nhỏ trong dòng thương hiệu là ngoại lệ duy nhất, vì nó là dấu nhận diện chứ không phải nút.
- Chữ phụ dùng `text-muted-foreground`; token này đã được nâng lên đạt AA (lý do ghi ngay trong `index.css`). Không tự đặt màu xám nhạt hơn.
- Hai loại món có màu riêng: Lạnh dùng `--temp-cold` (chữ, viền, nút +) trên nền `--temp-cold-bg`, Nóng dùng `--temp-hot` trên `--temp-hot-bg`. Tỉ lệ tương phản: Lạnh 6.0:1, Nóng 4.8:1 trên nền nhạt (6.7:1 và 5.2:1 trên nền trắng), đều đạt AA. Mọi chỗ ghi loại, gồm dòng loại trên thẻ món, dòng "Nóng · 360ml" trong giỏ và ô loại ở Bảng giá, dùng cùng hai màu chữ đó (`TEMP_COLOR` trong [`product-badge.ts`](../apps/web/src/shared/lib/product-badge.ts)).
- Đồ ăn không có loại Lạnh/Nóng nên dùng tông trung tính: dòng giá nền `bg-secondary`, nút + nền `--primary` chữ trắng, nút − viền `--primary`; không biểu tượng, không nhãn loại, giá đứng bên trái. Navy trên `--secondary` đạt trên 10:1.
- Loại đã hết vẫn hiện để khách biết quán có bán: dòng nền `bg-muted`, chữ `text-muted-foreground` gạch ngang, nhãn "Hết" màu `text-destructive` (4.3:1 trên `bg-muted`), không có nút +. Ở Bảng giá, ô loại đang tắt bán cũng gạch chữ.
- **Giá giảm dùng màu `--success`, không dùng màu nguy hiểm hay gradient.** Khi quán có đợt giảm toàn menu: banner `bg-success/10 text-success` dưới đầu menu ghi "{tên đợt} −p% toàn menu · đến HH:mm dd/MM"; tên món có tag nhỏ "−p%" cùng tông; mỗi dòng loại hiện giá gốc gạch ngang `text-xs text-muted-foreground` nằm **trên** giá bán đậm, xếp dọc để dòng không rộng thêm trên máy 360 px. Tag đặt ở tên món chứ không ở từng dòng loại vì cả menu giảm cùng một mức. Giá topping không giảm nên không gạch. Thẻ đơn người bán dùng cùng mẫu: giá gạch cạnh tiền dòng và chip `bg-success/10 text-success` "{tên đợt} −p%: −X" trước chip ưu đãi.
- **Thứ tự dòng tiền** trên giỏ và trang đơn: "Giá gốc" (khi có giảm toàn menu; không có thì "Tạm tính" khi có ưu đãi), "{tên đợt} −p%", "Ưu đãi {tên}", "Tổng", rồi "Bạn tiết kiệm X" (tổng cả hai phần giảm). Các số giảm màu `text-success`, ghi "−X".
- Góc bo mềm theo thang token trong `index.css` (xs 4 px, sm 6 px, md 10 px, lg 14 px, xl 18 px, 2xl 24 px): thẻ, ảnh món, ô nhập, dòng loại món và khung bảng dùng các token đó; sheet bo 24 px ở hai góc trên (`rounded-t-2xl`). Chỉ nút là hình viên thuốc (`rounded-full`). Khung bảng bo góc có `overflow-hidden` để nền hàng không lòi ra góc. Bản in giữ góc vuông.
- Hành động huỷ hoặc nguy hiểm dùng `outline` + `text-destructive` ở bước đầu; nút đỏ đặc chỉ xuất hiện ở bước xác nhận. Ở bước xác nhận, nút giữ nguyên (vd. "Không huỷ") nằm đúng chỗ nút vừa bấm và nhận focus, để chạm đúp hay Enter hai lần chỉ quay lại chứ không xác nhận.

## Kích thước chạm và chữ

- **Mọi điều khiển trên màn khách ≥ 44 × 44 px.** Dùng `size-11`, `h-11` hoặc `min-h-11` (và `min-w-11` cho nút chỉ có icon). Nút `size="lg"` cần thêm `min-h-11`; CTA đã cao 48 px.
- Liên kết trong danh sách (ví dụ "Đơn của bạn hôm nay") cũng phải đạt 44 px chiều cao, bằng `min-h-11 py-3`.
- **Chữ trong ô nhập luôn 16 px ở mọi bề rộng** (`text-base` trong `Input` và `Textarea`, không có `md:text-sm`). Dưới 16 px thì Safari iOS tự phóng to trang khi chạm vào ô.
- Nhãn chọn (độ ngọt, đá ở bảng chọn; loại món, ưu đãi ở trang người bán) không được gãy hay bị cắt ở bất kỳ bề rộng nào: ô rộng theo chữ (`flex-wrap`, `flex-auto`, `whitespace-nowrap`), hết chỗ thì cả ô xuống hàng. Ô kiểu nút (`OptionChoice`) đang chọn nền navy, chữ trắng đậm, có dấu tích; một lớp ẩn giữ sẵn chỗ cho dấu tích và chữ đậm để chọn ô không làm ô đổi cỡ.
- Tiêu đề trạng thái đơn là H1 cỡ `text-2xl`; mã đơn là dòng phụ, không phải tiêu đề.

## Chuyển động

- Chỉ dùng hai thời lượng `--duration-fast` (đổi màu, trạng thái nhỏ) và `--duration-base` (sheet, nhịp nảy), với easing `--ease-out`. Không đặt số ms rời trong component.
- Chỉ animate `transform` và `opacity`. Không animate kích thước, vị trí layout hay bóng.
- Luật giảm chuyển động toàn cục nằm trong `@layer base` của `index.css`: khi người dùng bật `prefers-reduced-motion`, mọi `animation` và `transition` (kể cả `::backdrop`) bị tắt. Hiệu ứng mới không cần tự viết guard, nhưng **không được** dùng `!important` hay inline style để vượt qua luật đó.
- Hiệu ứng lặp (`animate-pulse` trên bước đang chạy) viết là `motion-safe:animate-pulse`.
- Phản hồi khi thêm món: số món trên thanh giỏ nảy một nhịp (`.count-bump`), một toast nhỏ ở đầu trang ghi "Đã thêm 1 Cacao bạc hà (nóng · 360ml)" (luôn kèm loại và dung tích, để khách thấy đã thêm đúng Lạnh hay Nóng; đồ ăn chỉ ghi tên, vd. "Đã thêm 1 Bánh mì") và một vùng `role="status"` ẩn đọc "Đã thêm … vào giỏ, giỏ có N món" cho trình đọc màn hình. Toast chỉ để nhìn (`aria-hidden`, không bắt chạm), trượt và mờ vào bằng `--duration-base`, tự tắt sau 3 giây cùng nhịp với vùng `role="status"`; lời báo cho trình đọc màn hình chỉ nằm ở vùng `role="status"`.

## Thẻ món và danh mục

- **Mỗi món một thẻ, mỗi loại một dòng.** Dòng loại ghi "❄️ Lạnh · 500ml", giá và bộ đếm: nút + tròn 44 px đặc màu loại; khi đã có món loại đó trong giỏ thì hiện thêm nút − viền màu loại và số món ở giữa (tổng mọi dòng giỏ của loại đó). Bấm + ở món có độ ngọt, đá hoặc topping thì mở bảng chọn (mục dưới); món không có gì để chọn (nước suối, đồ ăn không gắn topping) vào giỏ ngay. Bấm − bớt ở dòng giỏ thêm sau cùng của loại đó. Nhãn đọc cho trình đọc màn hình là "Thêm 1 Cà phê sữa lạnh" / "Bớt 1 … nóng"; đồ ăn chỉ có một dòng giá, nhãn "Thêm 1 Bánh mì". Món chưa có loại nào không hiện.
- **Thẻ món:** ảnh vuông 96 px bo `rounded-xl` (món không ảnh dùng ô chữ cái cùng cỡ), tên 16 px đậm vừa, tối đa 2 dòng; giá đậm; các thẻ cách nhau bằng đường kẻ thụt vào hai bên 16 px. Trong cột món cạnh cột danh mục, thẻ gọn hơn: ảnh 64 px bo `rounded-lg` đứng cạnh tên, các dòng loại chiếm cả bề ngang thẻ bên dưới, mỗi dòng ghi "❄️ Lạnh 500ml" ở trên và giá ở dưới để cụm "− 1 +" không chen vào giá trên máy 360 px.
- **Menu là một trang cuộn chia mục theo danh mục** khi có từ hai nhóm: mỗi danh mục một tiêu đề H2 theo thứ tự người bán đặt, món nằm ngay dưới, nhóm "Khác" (món chưa có danh mục) ở cuối. Món thuộc nhiều danh mục có mặt ở mọi mục đó. Menu chỉ một nhóm thì hiện thẳng danh sách, không có tiêu đề mục hay cột danh mục.
- **Hàng dính đầu trang** chỉ có ô tìm, cao đúng 60 px. **Cột danh mục bên trái** (`nav` "Danh mục", rộng 84 px, nền xám nhạt) dính ngay dưới hàng đó, cao bằng màn hình trừ hàng tìm và phần đệm đáy dành cho thanh giỏ, cuộn riêng khi nhiều mục; các mục món nằm ở cột bên phải. Mỗi danh mục một nút cao ≥ 56 px, tên tối đa 3 dòng. Mục đang xem đổi theo mục đang cuộn qua: nền trắng, chữ đậm màu chính, vạch màu chính ở mép phải và `aria-current`; cột tự cuộn để mục đó luôn trong khung. Chạm một mục thì tiêu đề mục cuộn lên ngay dưới hàng dính (cuộn mượt, hoặc nhảy thẳng khi bật giảm chuyển động) và nhận focus. Mục cuối ngắn không cuộn tới vạch vẫn giữ mục khách vừa chọn cho tới lần chạm, nhấn chuột, lăn chuột hay bấm phím tiếp theo.
- **Tìm món** không dấu, so trên tên kèm loại và dung tích (gõ "nong" hay "360" cũng ra; đồ ăn chỉ so theo tên), luôn trên mọi món. Khi đang tìm, các mục và cột Danh mục ẩn, kết quả chiếm cả bề ngang, dòng "N món phù hợp" đứng trên danh sách "Kết quả tìm" (mỗi món một lần); không ra thì ghi "Không tìm thấy món phù hợp.". Bắt đầu tìm khi đang cuộn sâu thì trang kéo đầu kết quả lên ngay dưới hàng dính. Ô tìm giữ nguyên vị trí trong cây JSX khi cột Danh mục hiện hay ẩn, để không dựng lại ô khi khách đang gõ bằng bộ gõ tiếng Việt. Nút xoá đưa focus về ô tìm.
- **Bảng chọn khi bấm +.** Tiêu đề là tên món và loại; dòng phụ "Chọn độ ngọt, đá, topping cho 1 món." chỉ kể những nhóm món đó có. "Độ ngọt" (khi món có) và "Đá" (chỉ loại có đá) là hai hàng ô tích vuông 20 px kèm nhãn, mỗi nhãn cao 44 px và không gãy chữ, hết chỗ thì cả ô xuống hàng. Mỗi nhóm chọn đúng một ô vì mỗi dòng đơn chỉ có một độ ngọt và một mức đá; Vừa và Đá bình thường được tích sẵn. Mỗi nhóm là `fieldset` có `legend`, bên dưới là radio gốc của trình duyệt, nên phím mũi tên đổi ô trong nhóm. Món có topping đang bật thì phần "Topping" nằm ngay dưới, mỗi topping một hàng có nút +/−. Nút "Thêm vào giỏ · {giá một món}" dính đáy bảng; đóng bảng mà không bấm nút đó thì không thêm gì. Bảng là chunk nạp riêng, tải ngay khi menu hiện xong.
- **Dòng giỏ.** Mỗi dòng giỏ có nhóm "Số món" và nút "Bỏ". Độ ngọt và đá đã chọn ở bảng chọn khi bấm +, nên giỏ chỉ ghi lại bằng chữ nhạt (vd. "Ít ngọt · Không đá"; ly nóng chỉ ghi độ ngọt; dòng đồ ăn không ghi), không cho đổi; muốn khác thì bỏ dòng và thêm lại. Mỗi đơn tối đa 50 món (cùng số với API): đủ 50 thì mọi nút + khoá và giỏ ghi "Tối đa 50 món mỗi đơn. Đặt đơn này rồi gọi thêm." (`role="status"`). Loại vừa hết trong giỏ ghi "Hết món" trên dòng đó và khoá nút đặt tới khi khách bấm "Bỏ".

## Bottom sheet

- Sheet trên màn khách là `<dialog>` gốc mở bằng `showModal()`: trình duyệt lo focus trap, Esc và backdrop. **Không dùng Radix Dialog hay thư viện overlay trên route khách**, vì ngân sách JS route khách là 120 KB gzip (`make size`).
- Sheet chỉ mount khi mở. Khi đóng (Esc, bấm nền, nút Đóng) sheet trượt xuống rồi mới báo `onOpenChange(false)`; khi giảm chuyển động thì đóng ngay. Trong lúc trượt, nội dung là `inert` nên không bấm thêm được. Đóng xong, focus trở về nút đã mở sheet.
- Mỗi sheet có tiêu đề (`aria-labelledby`), nút Đóng 44 px có `aria-label`.

## Thương hiệu

- Dòng thương hiệu (`CustomerBrand`) đứng đầu mọi màn khách: chấm gradient, tên người bán màu navy, kèm nơi đang ngồi (quán · bàn) nếu có. Tên lấy từ `VITE_SELLER_NAME` lúc build ([`seller.ts`](../apps/web/src/shared/lib/seller.ts)); chưa có logo nên đây là dấu chữ.
- `theme-color` trong `index.html` là navy `--navy-700`; đổi màu chính thì đổi cả hai chỗ.
- Thẻ chia sẻ (`public/og-image.png`, 1200 × 630) được vẽ từ HTML bằng [`scripts/render-og-image.mjs`](../apps/web/scripts/render-og-image.mjs); cách chạy lại ở [runbook](./runbook.md#bot-tìm-kiếm-và-thẻ-chia-sẻ).
- `index.html` có khung tĩnh trong `#root` (inline style, không inline script vì CSP `script-src 'self'`) để lần vẽ đầu không trắng.

## Tiêu đề tab và lập chỉ mục

- Mỗi route và mỗi trạng thái (đang tải, lỗi, có dữ liệu) có tiêu đề riêng qua `useDocumentHead`. Chỉ **page** gọi hook và tự tính tiêu đề cho mọi trạng thái; component con không gọi, vì effect của con chạy trước cha và sẽ bị ghi đè.
- Route theo token (`/t/`, `/o/`, `/revoked`) truyền `noindex: true`. Đây là lớp dự phòng; lớp chính là header `X-Robots-Tag` từ nginx (xem [review.md](./review.md#không-lập-chỉ-mục-route-theo-token)).

## Giọng văn

Tiếng Việt ngắn, thân thiện, nói kết quả trước, xưng "bạn" với khách và "quán" cho bên pha.

| Thay vì | Viết |
|---------|------|
| "Đã nhận" | "Quán đang pha, còn khoảng 15 phút" |
| "Quán từ chối đơn" | "Xin lỗi quý khách, món đang tạm hết" + "Tiện xin phép liên hệ trực tiếp với quý khách trong 5 phút để đổi món" |
| "Số điện thoại (bắt buộc) để nhận thông báo…" | Nhãn "Số điện thoại", dưới ô: "Để quán gọi khi mang nước tới và nhắn Zalo báo trạng thái đơn." |
| "Không tìm thấy" | "Quét lại mã QR trên bàn" |

- Mỗi màn lỗi hoặc ngõ cụt phải có bước tiếp theo: một hành động ("Thử lại", "Gọi thêm nước") hoặc một chỉ dẫn ("Quét mã QR trên bàn").
- Không hứa một giờ đã qua: quá giờ dự kiến mà quán chưa mang ra thì câu trạng thái là "Quán đang pha, sắp xong".
- Màn đơn nói rõ khách có cần giữ trang mở không ("Bạn sẽ nhận tin Zalo khi trạng thái đổi, có thể đóng trang này." hoặc "Giữ trang này mở để theo dõi đơn.").
- Không có ảnh sản phẩm trong cả menu thì không vẽ ô ảnh; chỉ khi một số món có ảnh mới dùng ô chữ cái làm chỗ trống.

## Màn người bán

Màn người bán (`/seller/*`) dùng chung token, phần "Màu và hình khối" và "Chuyển động" ở trên. Người bán dùng điện thoại vừa cầm ly vừa bấm, nên các quy tắc dưới đây ưu tiên chạm nhanh và không phải cuộn ngang. Cách rà nằm ở [review.md](./review.md#màn-người-bán).

- **Đích chạm chia hai mức.** Điều khiển phục vụ (bảng đơn, chi tiết đơn, nút trong hộp thoại, nút Đóng của dialog và sheet, nút menu, âm báo) ≥ 44 px dưới `lg`, viết bằng `h-11`, `size-11` hoặc `max-lg:h-11`. Trang quản trị (món, quán, cài đặt, báo cáo) ≥ 24 px; nhãn của checkbox và switch thêm `min-h-6` để vùng bấm gồm cả chữ.
- **Bảng không cuộn ngang trên điện thoại.** Dùng `<Table stacked>` ([`table.tsx`](../apps/web/src/shared/ui/table.tsx)): dưới `sm` mỗi hàng thành một khối lưới và hàng tiêu đề bị ẩn. Page tự đặt khuôn lưới cho hàng (`max-sm:grid-cols-…`) và vị trí từng ô (`max-sm:col-span-…`, `max-sm:row-start-…`). Ô số cần nhãn hiện rõ (`sm:hidden`) vì tiêu đề cột đã ẩn. Từ `sm` tới `lg`, tiêu đề cột được xuống dòng (`max-lg:[&_th]:whitespace-normal`) thay vì đẩy bảng tràn.
- **Ô lọc và ô nhập rộng hết hàng dưới `sm`** (`w-full sm:w-52`), không đặt bề rộng cố định.
- **Màu nguy hiểm theo quy tắc chung:** nút mở bước nguy hiểm ("Từ chối", "Không gặp khách", "Thu hồi") là `outline` hoặc `ghost` + `text-destructive`; nút đỏ đặc (`variant="destructive"`) chỉ ở bước xác nhận. Focus đầu tiên trong hộp xác nhận nằm trên nút quay lại ("Quay lại", "Ở lại", "Giữ lại").
- **Header một hàng trên điện thoại**, cao ≤ 64 px. Dưới `lg`, điều hướng và "Đăng xuất" nằm trong menu trượt (`Sheet`) mở bằng nút "Mở menu"; công tắc "Nhận đơn" và âm báo luôn ở trên header. Đăng xuất ở mọi bề rộng đều hỏi lại, vì sau đó màn thôi báo đơn mới.
- **Chỉ có một công tắc "Nhận đơn"**, trên header. Trang Cài đặt chỉ hiện trạng thái và chỉ về header; e2e cũng dựa vào việc chỉ có một switch.
- **Bảng đơn dưới `lg` chỉ hiện một cột**, chọn bằng nhóm nút "Chọn cột" có chấm đỏ báo cột có đơn mới hoặc trễ. Lần tải đầu mở cột có đơn trễ lâu nhất. Bảng đơn rộng tối đa `max-w-7xl` để mỗi thẻ đủ chỗ cho ba nút giao; trang quản trị dùng `max-w-5xl`.
- **Tiêu đề tab có dạng "<Trang> — Gọi nước"** (ví dụ "Món — Gọi nước", "Đơn #ABC123 — Gọi nước"); bảng đơn thêm số đơn đang mở ở đầu, "(4) Bảng đơn — Gọi nước". Mỗi route có một `h1`; bảng đơn dùng `h1` ẩn (`sr-only`). Route `/seller` không lập chỉ mục nhờ header nginx (xem [review.md](./review.md#không-lập-chỉ-mục-route-theo-token)).
- **Hộp thoại trả focus về nút đã mở nó.** Radix chỉ trả focus về Trigger của nó, nên `DialogContent` và `AlertDialogContent` dùng [`useReturnFocus`](../apps/web/src/shared/hooks/use-return-focus.ts) để ghi lại phần tử có focus lúc mở và trả về đó khi đóng. Hộp mở bằng state không cần làm gì thêm. Nếu nút đã mở hộp bị gỡ khỏi trang (ví dụ sau khi thu hồi mã), focus rơi về `<body>` như mặc định của Radix.
- **Bảng giá: mỗi món một hàng, hai ô loại ❄️ và 🔥.** Ô cao ≥ 44 px vì người bán sửa giá trên điện thoại. Ô đã có loại ghi dung tích và giá bằng màu loại (gạch chữ khi đang tắt bán) và có công tắc bán/hết riêng; ô chưa có loại là nút viền đứt "+ Thêm lạnh" / "+ Thêm nóng" mở sheet loại. Dòng "+ Món mới" đầu bảng tạo món chỉ với tên (và danh mục), món mới vào mọi menu, toast nhắc "Chạm ô ❄️ hoặc 🔥 để thêm loại". Ảnh, độ ngọt, danh mục và menu sửa ở "Chi tiết".
- **Bỏ loại hỏi lại ngay trong sheet loại:** "Bỏ loại lạnh" (outline, chữ đỏ) đổi phần cuối sheet thành câu hỏi "Bỏ loại lạnh khỏi món?" với nút "Bỏ loại" đỏ đặc và "Giữ lại" nhận focus, theo quy tắc màu nguy hiểm ở trên.
- **Trang Ưu đãi có hai khối:** "Giảm giá toàn menu" ở trên (thẻ đợt: trạng thái, "−p%" màu `text-success`, tên, thời gian, các quán, công tắc bật/tắt và nút Sửa; lỗi trùng giờ khi bật lại hiện ngay dưới thẻ, `role="alert"`), rồi "Ưu đãi khách chọn". Form đợt có nhãn xem trước "{tên} −p%" như khách sẽ thấy, chip 5/10/15/20/Khác (ô "Khác" nhận 1–99), chip chọn quán, giờ Việt Nam và bảng xem trước giá ba món đầu (giá gốc → giá bán làm tròn lên 500đ). "Lưu" là CTA duy nhất của form; xoá hỏi lại ngay trong trang.
- Hiệu ứng lặp (nút âm báo nhấp nháy khi trình duyệt chặn âm thanh) viết `motion-safe:animate-pulse`.
