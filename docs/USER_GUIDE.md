# Hướng dẫn sử dụng — Lửa Hồng Hotpot & BBQ

Tài liệu dành cho **khách**, **nhân viên** và **quản trị viên (admin)**. Không cần kiến thức kỹ thuật.

> Thực đơn, giá, bàn, khuyến mãi và tài khoản trong bản cài mặc định là **dữ liệu demo** — admin có thể chỉnh sửa tất cả (xem phần 3). Cách cài đặt nằm ở `docs/DEPLOY.md`.
>
> Giao diện có 2 ngôn ngữ: bấm **VI / EN** ở góc trên. Tài liệu này dùng nhãn tiếng Việt.

---

## 1. Dành cho khách

### 1.1 Quét QR để vào bàn
1. Dùng camera điện thoại quét mã QR dán trên bàn.
2. Trình duyệt mở **Thực đơn** và tự nhận biết **bạn đang ngồi bàn nào** — thấy nhãn vàng **Bàn T05** ở góc trên. Không cần đăng nhập.
3. Phiên bàn có hiệu lực **12 giờ**. Hết hạn thì quét lại mã QR.
4. Bạn không thể tự đổi sang bàn khác bằng cách sửa địa chỉ — bàn được xác định từ lần quét QR.

Nếu mở trang mà không quét QR, bạn vẫn xem thực đơn và chọn món bình thường. Khi muốn đặt, chọn bàn theo mục 1.1a — **giỏ hàng được giữ nguyên**.

### 1.1a Chọn bàn khi đã lỡ chọn món (chưa quét QR, hoặc phiên bàn hết hạn)
Bấm chip **Chọn bàn** trên thanh đầu trang, hoặc mở **Giỏ hàng** — khối **Chọn bàn của bạn** hiện ra với hai cách:
1. **Quét QR trên bàn**: trang mở camera ngay trong trình duyệt → đưa mã QR trên bàn vào khung → tự nhận bàn và quay lại giỏ.
   - Camera chỉ hoạt động khi trang chạy **HTTPS** (hoặc trên chính máy chủ qua `localhost`). Nếu quán chạy bằng địa chỉ `http://192.168...`, nút quét bị tắt kèm giải thích — dùng cách 2.
   - Bị từ chối quyền camera, máy không có camera, hoặc quét nhầm mã QR không phải của quán: trang báo rõ và gợi ý nhập số bàn.
2. **Hoặc nhập số bàn**: gõ `T05` hoặc chỉ `5` → **Chọn bàn này**.
   - Nếu quán bật bảo mật bàn, cần nhập thêm **Mã bàn (in trên thẻ QR)** — 6 chữ số in ngay dưới mã QR.
   - Nhập sai mã nhiều lần (5 lần) sẽ bị tạm khoá: *"Thử sai quá nhiều lần. Đợi 10 phút hoặc gọi nhân viên."*

Sau khi chọn, đầu giỏ hàng hiện **Bàn T05 · đổi bàn**; bấm **đổi bàn** nếu chọn nhầm.

### 1.2 Di chuyển trong trang
- **Trên điện thoại**: thanh tab cố định ở đáy màn hình gồm **Trang chủ · Thực đơn · Mia** (nút tròn ở giữa) **· Bàn của tôi · Giỏ hàng** (có số món trong giỏ). Nút ☰ ở góc trên mở menu đầy đủ (gồm cả **Lẩu, Nướng, Combo & Set, Khuyến mãi, Liên hệ**).
- **Trên máy tính**: thanh menu phía trên gồm **Trang chủ, Thực đơn, Lẩu, Nướng, Combo & Set, Khuyến mãi, Đơn của tôi, Liên hệ**; nút **Giỏ hàng** ở góc phải.
- Khi giỏ có món, một **thanh giỏ nổi** màu cam hiện ở đáy màn hình: *"Xem giỏ · 6 món · 522.000 ₫"* — bấm để mở giỏ.

### 1.3 Xem thực đơn và chọn món
- Trang **Thực đơn** chia theo danh mục. Thanh **tab danh mục** (Lẩu, Thịt nướng, Hải sản nướng…) dính ở đầu trang; bấm để nhảy tới, tab tự đổi theo khi bạn cuộn.
- Ô **Tìm món** để tìm theo tên (ví dụ "bò", "tôm").
- Nút **Bộ lọc** mở bảng lọc từ dưới lên: khoảng giá, sắp xếp (*Phổ biến / Giá tăng dần / Giá giảm dần*), khẩu vị (*Bán chạy, Món chay, Cay, Không cay*). Bấm **Xem kết quả** để áp dụng, **Đặt lại** để bỏ lọc.
- Mỗi thẻ món có ảnh, tên, mô tả ngắn, giá, nhãn **Bán chạy** / **Bếp đề xuất** / **Món chay**, và **biểu tượng ớt** cho độ cay.
- Món tạm hết hiện lớp phủ **Hết món** và không thêm được vào giỏ.
- Bấm **+ Thêm** để thêm nhanh 1 phần. Khi món đã có trong giỏ, nút đổi thành bộ chọn **– số lượng +**.

### 1.4 Chi tiết món và tuỳ chọn chế biến
Bấm vào ảnh hoặc tên món để mở bảng chi tiết (trên điện thoại trượt lên từ dưới):
- Ảnh lớn, mô tả, **Thành phần**, **Độ cay**, trạng thái **Còn món / Hết món**; với combo có mục **Trong combo có** liệt kê các món đi kèm.
- **Tuỳ chọn chế biến** (khi phù hợp): **Độ chín** cho thịt bò (*Tái / Chín vừa / Chín kỹ*), **Độ cay nước lẩu** cho lẩu (*Không cay / Cay vừa / Cay nhiều*). Lựa chọn được ghi vào ghi chú gửi bếp.
- Ô **Ghi chú món** (ví dụ "ít hành").
- **Thường gọi kèm**: gợi ý món hợp đi cùng.
- Chọn số lượng rồi bấm **Thêm vào giỏ** ở thanh dưới cùng.

### 1.5 Giỏ hàng và đặt món
1. Mở **Giỏ hàng**: chỉnh số lượng, bấm **Bỏ** để xoá món, sửa ghi chú từng món.
2. Chọn **Ăn tại bàn** (hiện số bàn; chưa có bàn thì chọn theo mục 1.1a) hoặc **Mang đi** (không cần bàn, bắt buộc nhập **Họ tên** và **Số điện thoại**).
3. Chọn **Số khách** và nhập **Ghi chú cho bếp** nếu có.
4. Có mã giảm giá thì nhập vào ô **Mã giảm giá** rồi bấm **Áp dụng** (bản demo có `WELCOME50` và `HOTPOT15`; đơn từ 500.000 ₫ được giảm 10% tự động).
5. Xem **Tạm tính, Giảm giá, Phí dịch vụ, VAT** và **Tổng cộng (ước tính)**. Các con số do hệ thống nhà hàng tính, không sửa được từ điện thoại.
6. Bấm **Đặt món**. Màn hình hiện *"Bếp đã nhận đơn của bạn"* kèm **Mã đơn** (dạng `ORD-…`), nút **Theo dõi đơn** và **Gọi thêm món**.

### 1.6 Bàn của tôi — theo dõi đơn, hoá đơn, gọi dịch vụ
Mở tab **Bàn của tôi** (máy tính: **Đơn của tôi**):
- **Hoá đơn tạm tính**: tổng các đơn chưa hoàn tất của bàn.
- Mỗi đơn có thanh tiến trình: **Chờ xác nhận → Đã xác nhận → Đang chế biến → Đang phục vụ → Hoàn tất** (hoặc **Đã huỷ**). Trạng thái tự cập nhật khi nhân viên xử lý, kèm thông báo nhỏ trên màn hình.
- Chỉ đơn đang **Chờ xác nhận** mới tự huỷ được. Sau khi nhân viên xác nhận thì không tự huỷ — hãy gọi nhân viên.
- Bạn chỉ thấy đơn của chính mình.

**Dịch vụ tại bàn:**

| Nút | Dùng khi |
|---|---|
| 🔥 **YÊU CẦU THAY VỈ NƯỚNG** (nút lớn màu cam) | Vỉ nướng cháy/dính cần thay — gửi bất cứ lúc nào trong bữa |
| **Thêm than / chỉnh bếp** | Cần thêm than hoặc chỉnh lửa |
| **Thêm dụng cụ ăn** | Thêm bát, đũa, kéo, kẹp… |
| **Thêm nước** | Thêm nước |
| **Gọi nhân viên** | Cần hỗ trợ khác |
| **Yêu cầu thanh toán** | Xin tính tiền |

Cách dùng:
1. Bấm nút → hộp thoại *"Gửi yêu cầu này?"* (kèm số bàn) → bấm **Xác nhận**. Chưa xác nhận thì chưa gửi gì.
2. Nhân viên thấy yêu cầu ngay trên màn hình của họ.
3. Mục **Yêu cầu của bàn** hiện tiến trình: **Yêu cầu mới → Đã nhận → Đang xử lý → Hoàn thành**. Nếu nhân viên đặt thời gian chờ, bạn thấy **Dự kiến ~X phút**.
4. Khi một yêu cầu **đang xử lý**, nút đó bị khoá (*"Yêu cầu này đang được xử lý"*) để tránh gửi trùng; gửi lại được sau khi yêu cầu **Hoàn thành**. Bấm **Huỷ** để huỷ yêu cầu đang chờ.

### 1.7 Trò chuyện với Mia (trợ lý ăn uống)
- Bấm nút **Mia** (nút tròn giữa thanh tab trên điện thoại, hoặc nút chat nổi góc phải trên máy tính). Trên điện thoại, Mia mở toàn màn hình.
- Gợi ý nhanh: *Tư vấn món ăn theo ngân sách · Món bán chạy nhất · Combo cho 2 người · Combo cho nhóm 4–6 người · Món không cay · Tôi cần hỗ trợ*. Hoặc tự gõ tự nhiên, **có dấu hay không dấu đều được**: "tụi mình 4 người, 600k", "nhom 3 nguoi 1tr2 khong an cay", "2 người lớn 1 trẻ em, nửa triệu". Mia hiểu **tiếng Việt và tiếng Anh**.
- Thiếu thông tin (chưa nói số người hay ngân sách), Mia hỏi lại đúng một câu kèm nút trả lời nhanh.
- Khi tư vấn theo ngân sách, Mia hiện **thanh ngân sách** (**Ngân sách · Dự kiến · Còn lại**) và các phương án dạng **tab** để so sánh, giá thật từ thực đơn. Mia không gợi ý món hết hàng và không vượt ngân sách.
- **Chỉnh tiếp mà không phải nói lại từ đầu**: "rẻ hơn chút", "thêm 100k nữa", "bỏ hải sản", "không cay", "đổi sang lẩu Thái", "thêm 2 người", "phương án 2". Mia ghi rõ đã thay đổi gì.
- Hỏi thêm được: so sánh hai món ("so sánh sườn bò và ba chỉ bò"), món là gì ("bulgogi là gì"), món cho trẻ em, gợi ý đồ uống, khuyến mãi đang có (Mia tự tính mã có lợi nhất), giờ mở cửa, địa chỉ, tình trạng đơn của bàn.
- **Bấm vào ảnh hoặc tên món** trong khung chat để mở chi tiết món; đóng lại (hoặc phím Esc) là quay về đúng đoạn chat.
- **Mia không tự thêm món hay tự gửi yêu cầu.** Khi có đề xuất (ví dụ **Thêm phương án này vào giỏ**, gọi nhân viên, thay vỉ…) sẽ hiện thẻ **Cần bạn xác nhận** với nút **Xác nhận** / **Huỷ**; chỉ khi bạn bấm Xác nhận mới thực hiện.
- Mất mạng giữa chừng: tin nhắn được giữ lại, bấm **Thử lại**. Nút **Xoá hội thoại** để bắt đầu lại.
- Dòng **"Trợ lý demo · không dùng AI trực tuyến"** dưới tên Mia nghĩa là Mia đang chạy bộ hiểu câu và thuật toán gợi ý cài sẵn trong ứng dụng (không cần Internet, không cần khoá API); mọi chức năng trên vẫn dùng được.

### 1.8 Đăng nhập (không bắt buộc)
Khách đặt món không cần tài khoản. Trang `/login` (biểu tượng người ở góc trên) có nút **Tạo tài khoản** cho khách thành viên.

---

## 2. Dành cho nhân viên

### 2.1 Đăng nhập
1. Mở `/login`, nhập email và mật khẩu nhân viên (bản demo: `staff@demo.local` / `staff123` — **quán phải đổi mật khẩu**, xem `docs/DEPLOY.md` mục 7).
2. Vào **Màn hình nhân viên** (`/staff`). Dòng **Trực tiếp** màu xanh dưới tiêu đề cho biết đang nhận cập nhật realtime. Nút đăng xuất ở góc phải.
3. Nên để trang này mở liên tục trên máy tính bảng/máy tính ở quầy.
4. Nếu đăng nhập báo *"Tài khoản đã bị khoá"*: liên hệ quản lý để mở khoá.
5. **Đổi mật khẩu của bạn**: bấm nút **Đổi mật khẩu** (biểu tượng chìa khoá, góc phải màn hình nhân viên) → nhập mật khẩu hiện tại và mật khẩu mới (≥ 8 ký tự). Quên mật khẩu thì nhờ quản lý **Đặt lại mật khẩu** (mục 3.6).

### 2.2 Các ô thống kê (đầu trang)
**Đơn đang mở · Đơn chờ xác nhận · Yêu cầu mới · Yêu cầu thay vỉ · Hoàn tất hôm nay · Phản hồi TB** (thời gian phản hồi trung bình, tính bằng giây). Số chuyển đỏ khi có việc cần làm.

### 2.3 Yêu cầu dịch vụ (cột trái)
Mỗi yêu cầu là một thẻ: **BÀN xx**, loại yêu cầu, trạng thái, giờ gửi.
- Viền **đỏ** = yêu cầu mới · **cam** = đang xử lý · **xanh** = đã hoàn thành.
- **Đồng hồ chờ** ở góc thẻ đếm thời gian từ lúc khách gửi: bình thường màu xám, **vàng** khi chờ ≥ 2 phút, **đỏ nhấp nháy** khi chờ ≥ 5 phút — ưu tiên xử lý thẻ đỏ trước.

Các nút:
- **Nhận** — nhận yêu cầu (ghi tên bạn là người phụ trách).
- **Bắt đầu xử lý** — bắt đầu làm (ví dụ đang đi thay vỉ).
- **Hoàn thành** — xong; khách thấy cập nhật ngay.
- Ô **ETA phút** — nhập số phút chờ dự kiến (0–120) trước khi bấm Nhận/Bắt đầu xử lý để khách thấy thời gian ước tính. Để trống thì khách không thấy.

### 2.4 Đơn hàng (bảng kanban bên phải)
Đơn được xếp thành 4 cột theo trạng thái: **Chờ xác nhận · Đã xác nhận · Đang chế biến · Đang phục vụ**. Mỗi thẻ đơn cho biết bàn (hoặc **MANG ĐI**), mã đơn, số khách, đồng hồ thời gian, danh sách món (kèm ghi chú và tuỳ chọn chế biến), ghi chú chung và tổng tiền.

Nút chính trên thẻ đưa đơn sang bước tiếp theo:

**Nhận đơn → Bắt đầu chế biến → Mang ra bàn → Hoàn tất**

Nút **✕** để huỷ đơn. Mỗi lần đổi trạng thái, khách thấy cập nhật ngay trên điện thoại.

### 2.5 Thông báo và âm báo
Khi có đơn hoặc yêu cầu mới: phát tiếng "bíp" và hiện **dải cảnh báo** đầu màn hình trong vài giây.

Bấm **Thông báo** (góc phải) để chỉnh: bật/tắt **Âm thanh**, bật/tắt **Cảnh báo hình ảnh**, thanh **Âm lượng**, nút **Thử âm báo**. Cài đặt lưu trên chính trình duyệt đó.

Mẹo: trình duyệt có thể chặn âm thanh đến khi bạn chạm vào trang ít nhất một lần — hãy bấm **Thử âm báo** sau khi mở trang.

---

## 3. Dành cho quản trị viên (admin)

Đăng nhập tại `/login` bằng tài khoản admin (demo: `admin@demo.local` / `admin123` — **phải đổi**, xem 3.6), vào `/admin`. Thanh bên trái (trên điện thoại là thanh cuộn ngang ở đầu trang) gồm: **Tổng quan · AI Business Analyst · Thực đơn · Bàn & QR · Khuyến mãi · Tài khoản**, và lối tắt **Màn hình nhân viên** (`/staff`).

Có thể mở thẳng từng mục bằng địa chỉ: `/admin#Analytics`, `/admin#Analyst`, `/admin#Menu`, `/admin#Tables`, `/admin#Promotions`, `/admin#Accounts`.

### 3.1 Tổng quan — báo cáo
Các ô KPI (**Doanh thu, Số đơn, Giá trị đơn TB, Yêu cầu thay vỉ, Phản hồi TB**) và biểu đồ tương tác (đưa chuột/chạm để xem số liệu): **Doanh thu theo ngày, Món bán chạy, Doanh thu theo danh mục, Giờ cao điểm, Yêu cầu thay vỉ theo ngày**. Múi giờ báo cáo cấu hình bằng `APP_TZ`.

### 3.2 Thực đơn — quản lý món
- Bảng món có ô **Tìm món…**, các cột tên, danh mục, giá, công tắc **Còn món** và **Bán chạy**. Công tắc chỉ đổi sau khi máy chủ xác nhận đã lưu.
- **Thêm món** mở biểu mẫu; **Sửa** để sửa, **Xoá** để xoá.
- Trong biểu mẫu: **Tên (VI)**, **Tên (EN)**, **Mô tả**, **Danh mục**, **Loại**, **Đạm**, **Độ cay 0–3**, **Giá (VND)**, **Thành phần**, các cờ món chay / còn món / bán chạy / bếp đề xuất. Bấm **Lưu**.
- **Ảnh món**: chọn file JPG/PNG/WebP, tối đa **3 MB**. Ảnh được lưu trên máy chủ và hiện ngay.
- Thêm danh mục: nhập **Tên danh mục mới** → **Thêm danh mục**.
- Giá bạn sửa áp dụng cho đơn mới; khách không tự đặt giá được. Mia cũng đọc giá từ chính thực đơn này.
- Tắt **Còn món** để tạm ngừng bán (món hiện "Hết món", không thêm vào giỏ được, Mia không gợi ý).
- Cột **Giá vốn** và ô **Giá vốn (VND)** trong biểu mẫu dùng cho mục AI Business Analyst — xem cách nhập ở 3.7. Giá vốn chỉ admin thấy, khách và nhân viên không thấy.

### 3.3 Bàn & QR
- Mỗi thẻ bàn hiện số bàn, số chỗ, số đơn/yêu cầu đang mở và trạng thái **Có khách / Trống**.
- **Thêm bàn**: nhập số bàn (ví dụ `T11`) và số chỗ → **Thêm bàn**.
- Biểu tượng bút để đổi số bàn, thùng rác để xoá bàn.
- **QR một bàn**: bấm **QR** → hiện mã và đường dẫn → **Tải PNG** (`qr-T05.png`).
- **In QR tất cả bàn**: bấm nút này (hoặc mở `/admin/qr`). Có 3 kiểu in, đều chứa QR riêng và mã bàn của từng bàn:
  - **Tờ QR đơn giản** (`/admin/qr`): A4, 2 thẻ mỗi hàng; cắt ra dán lên bàn.
  - **Thẻ đặt bàn gấp đôi** (`/admin/table-cards`): mỗi bàn một tờ A4, gấp đôi theo đường nét đứt dựng thành chữ A, hai mặt đều đọc được. Có tuỳ chọn **Nền sáng (tiết kiệm mực)**.
  - **Thẻ menu (poster)** (`/admin/menu-cards`): A4 ngang kiểu menu nhà hàng — cột trái là ảnh **món chủ đạo** cỡ lớn, cột phải là **bảng giá theo nhóm** (mặc định Lẩu, Nướng, Combo & Set, Ăn kèm) kèm 3 ảnh tròn, chân thẻ có QR + số bàn + mã bàn. **Giá và ảnh lấy trực tiếp từ thực đơn**, đổi giá xong in lại là đúng; món hết hàng tự ẩn. Ép plastic hoặc cắm kệ mica A4.
    - **Chỉnh trên trang** (bảng bên trái, xem trước bên phải): **Chủ đề màu** (*Than tối / Đỏ lửa / Sáng — tiết kiệm mực*), **Món chủ đạo**, hiện/ẩn mô tả, **Tên quán / Dòng phụ / Khẩu hiệu / Dòng chân**, **Nhóm món** (đổi tên, số món tối đa, sắp xếp, thêm/xoá nhóm, tick từng món), 0–3 ảnh tròn, hiện/ẩn mã bàn, chọn bàn để xem trước.
    - Bấm **Lưu cấu hình** để lần sau mở/in vẫn giữ; **Khôi phục mặc định** để quay về mẫu gốc. Ô chọn cạnh nút **In**: in **tất cả bàn** hoặc **chỉ bàn đang xem**.
    - Trang cảnh báo nếu món chủ đạo/ảnh tròn đã hết hàng (tự dùng món thay thế) hoặc danh sách quá dài so với khổ giấy.
  - Khi in: khổ A4, tỉ lệ **100%** (tắt "Vừa trang"), bật **Hình nền / Background graphics**.
- Trang in và popup **QR** ghi rõ **"Địa chỉ trong QR"** và nguồn của nó: `APP_URL` (người cài đặt đặt sẵn), *địa chỉ đang mở trang*, hoặc *tự dò IP mạng của máy* (khi mở admin bằng `localhost`). **Kiểm tra dòng này trước khi in.**
- Thấy **cảnh báo vàng** (QR đang là `localhost`): điện thoại khách sẽ không mở được — nhờ người cài đặt đặt `APP_URL`, hoặc mở trang admin bằng IP mạng của máy (ví dụ `http://192.168.1.60:3100/admin`) rồi in.
- QR đã in là **cố định**: đổi tên miền/IP (kể cả khi mang máy sang mạng Wi-Fi khác), hoặc reset dữ liệu, thì phải **in lại tất cả QR**.
- Nếu bật `QR_KEY_REQUIRED=true`, mã QR chứa thêm mã bí mật của bàn nên chỉ QR in từ đây mới vào được bàn.
- **Mã bàn** (6 chữ số): hiện trên từng thẻ bàn và trên thẻ in ("Mã bàn / Table code"). Khách dùng mã này khi tự nhập số bàn (mục 1.1a). Nghi bị lộ mã (ví dụ khách cũ chụp lại) → bấm **Đổi mã** trên thẻ bàn, rồi **in lại thẻ của bàn đó** — thẻ cũ không dùng nhập tay được nữa.

### 3.4 Quản lý đơn
Admin xem và cập nhật đơn/yêu cầu ở **Màn hình nhân viên** (`/staff`) như nhân viên (mục 2).

### 3.5 Khuyến mãi và voucher
- Tạo chương trình: **Tên chương trình**, **Mã** (để trống = tự động áp dụng khi đủ điều kiện), kiểu giảm (**% giảm** hoặc **Giảm tiền (VND)**), giá trị, **Đơn tối thiểu**, thời gian **Hiệu lực** → **Tạo**.
- Danh sách khuyến mãi có cột **Đã dùng** (số lần dùng), công tắc **Bật** để bật/tắt và nút **Xoá**.
- Khách nhập mã ở giỏ hàng; hệ thống kiểm tra điều kiện trước khi áp dụng.

> Combo/Set là các sản phẩm thuộc danh mục combo; **chưa có màn hình sửa các món bên trong combo** (chỉ sửa tên, giá, ảnh như món thường).

### 3.6 Tài khoản
- **Đổi mật khẩu của tôi**: nhập **Mật khẩu hiện tại** và **Mật khẩu mới (≥ 8 ký tự)** → **Lưu**. Thấy *"Đã đổi mật khẩu"* là xong. **Việc đầu tiên sau khi cài: đổi mật khẩu admin demo.**
- **Tạo tài khoản nhân viên**: nhập tên, email, mật khẩu (≥ 8 ký tự) → **Tạo**. Chỉ tạo được vai trò nhân viên (staff).
- **Tài khoản nhân viên**: danh sách kèm **Trạng thái** (*Hoạt động / Đã khoá*). Bấm **Khoá** khi nhân viên nghỉ việc — họ bị đăng xuất ngay và không đăng nhập lại được; **Mở khoá** để cho dùng lại. Không khoá được tài khoản admin.
- **Đặt lại mật khẩu** cho nhân viên (khi họ quên, hoặc để đổi `staff@demo.local` lúc mới cài): bấm nút này trên dòng của nhân viên → nhập mật khẩu mới (≥ 8 ký tự). Mọi phiên đăng nhập cũ của nhân viên đó bị đăng xuất ngay.
- Nhân viên tự đổi mật khẩu của mình ở màn hình nhân viên (mục 2.1). Tài khoản khách demo `customer@demo.local` chỉ đổi/xoá được bằng công cụ dòng lệnh `hotpot-cli set-password` (`docs/DEPLOY.md` mục 7.2).

### 3.7 AI Business Analyst – Trợ lý phân tích kinh doanh
Trợ lý giúp chủ quán xem **lãi/lỗ theo món và combo**, theo dõi KPI và nhận **đề xuất điều chỉnh thực đơn**. Mọi con số do máy chủ tính theo công thức cố định (tiền là số nguyên VND); trợ lý chỉ đọc số liệu và đề xuất, **không tự thay đổi gì**. Thiết kế chi tiết: `docs/AI_BUSINESS_ANALYST.md`.

**Mở mục này.** Đăng nhập **admin** → `/admin` → **AI Business Analyst** (hoặc mở `/admin#Analyst`). Chỉ tài khoản admin thấy mục này; nhân viên gọi thẳng API cũng bị từ chối (lỗi 403).

**Bộ lọc ở đầu trang** (áp dụng cho cả 4 khu vực A–D):
- **Khoảng thời gian**: *Hôm nay · 7 ngày* (mặc định) *· 30 ngày · Tháng này · Tùy chọn*. Chọn *Tùy chọn* thì nhập **Từ ngày / Đến ngày** (ngày bắt đầu phải trước ngày kết thúc, tối đa 366 ngày). Dòng dưới bộ lọc ghi rõ kỳ đang xem. Ngày tính theo giờ Việt Nam (`APP_TZ`).
- **Chế độ dữ liệu**: **Dữ liệu thật** (mặc định — chỉ đơn thật), **Demo** (chỉ đơn demo), **Tất cả**. Khi số liệu có dùng dữ liệu demo (đơn demo hoặc giá vốn mẫu), trang hiện băng rôn vàng **DEMO** *"Số liệu demo — không phải kết quả kinh doanh thực tế"*.
- Doanh thu **không gồm VAT**; đơn đã huỷ không được tính.

**A. Tổng quan**
- 7 thẻ: **Doanh thu, Giá vốn (COGS), Lợi nhuận gộp, Biên LN gộp, Số đơn, Giá trị đơn TB, Combo bán chạy nhất**. Thẻ nào ghi *"chưa có giá vốn"* là chưa tính được vì thiếu giá vốn.
- Nếu giá vốn chưa phủ hết doanh thu món, trang ghi *"Giá vốn mới phủ …% doanh thu món"* — lãi và biên chỉ tính trên phần món đã có giá vốn. Đơn cũ (trước khi có tính năng này) chưa lưu giá vốn lúc bán nên được tính theo giá vốn hiện tại và ghi là *ước tính*.
- Biểu đồ **Doanh thu – Giá vốn – Lợi nhuận gộp theo ngày**.
- **Xếp hạng món**: bấm tiêu đề cột **SL / Doanh thu / Lợi nhuận gộp / Biên LN gộp** để sắp xếp (bấm lần nữa để đảo chiều). Cột **Phân loại**: *Ngôi sao, Ngựa kéo, Câu đố, Chó* (giải thích ở mục C).
- **Combo đang bán**: giá combo so với **Tổng giá lẻ** của các thành phần, **Khách tiết kiệm** (%), giá vốn, biên, số lượng, doanh thu, lãi. Dấu `*` sau tên thành phần = thành phần đó chưa có giá vốn nên combo chưa tính được giá vốn.

**B. KPI** — mỗi thẻ ghi công thức, giá trị, trạng thái màu (**Tốt / Cần chú ý / Kém / Chưa đủ dữ liệu**), **Mục tiêu**, **Căn cứ** và **Lý do**:
- **Độ chính xác tổng tiền** và **Tỷ lệ combo đúng ngân sách**: lấy từ lần **Chạy kiểm thử** gần nhất (xem dưới); chưa chạy lần nào thì hiện *Chưa đủ dữ liệu*.
- **Thời gian chọn món**: trung vị số giây từ lúc khách mở phiên bàn (quét QR/nhập mã) đến đơn đầu tiên. Ô **Có dùng Mia / Không dùng Mia** so sánh hai nhóm; cần ít nhất 5 phiên mỗi nhóm.
- **Lợi nhuận gộp, Biên lợi nhuận gộp, Giá trị đơn trung bình**. Biên ≥ 60% là *Tốt* (tham khảo: nhà hàng lẩu nướng thường có biên gộp 60–70%).
- **Ưu tiên cải thiện**: tối đa 3 KPI yếu nhất, kèm lý do và mục tiêu.
- **Kiểm thử KPI → Chạy kiểm thử**: máy chủ tính lại tổng tiền của tối đa 500 đơn gần nhất trong CSDL (cả đơn thật và demo) và 200 giỏ hàng ngẫu nhiên, rồi chạy bộ gợi ý combo trên nhiều mức số người (1–8) và ngân sách (150.000–3.000.000đ). Kết quả hiện tỉ lệ đạt và bảng **Đơn tính sai** / **Combo vượt ngân sách** nếu có; thẻ KPI cập nhật theo lần chạy mới. Kiểm thử **không sửa dữ liệu**.

**C. Tối ưu lợi nhuận**
- **Ma trận menu engineering** (chỉ tính các món đã có giá vốn): **Ngôi sao** (bán nhiều, lãi cao), **Ngựa kéo** (bán nhiều, lãi thấp), **Câu đố** (bán ít, lãi cao), **Chó** (bán ít, lãi thấp), kèm gợi ý cho từng ô. Bên dưới là 3 danh sách **Bán chạy nhất · Biên lợi nhuận cao · Bán chậm**.
- **Đề xuất chờ duyệt**: mỗi thẻ ghi **Vấn đề**, **Căn cứ dữ liệu**, **Phương án**, **Chi phí – Doanh thu – Lợi nhuận gộp dự kiến**, **Tác động khách hàng** (Thấp/Trung bình/Cao) và **Giả định**. Các loại: *Đổi giá combo, Đổi thành phần, Quảng bá món, Giảm quảng bá, Combo mới, Rà soát giá vốn*. Lần đầu mở mục C, mỗi khi đổi bộ lọc, hoặc khi bấm **Tạo lại đề xuất**, danh sách được tính lại theo bộ lọc đang chọn và **thay thế các đề xuất chờ duyệt cũ** (cùng loại, cùng món/combo).
- **Công cụ Tối ưu combo theo ngân sách**: nhập **Ngân sách**, **Số người** (1–20), **Kiểu bữa** (*Lẩu + Nướng / Lẩu / Nướng*) → **Tìm phương án**. Trả về tối đa 3 phương án lãi gộp cao nhất, luôn trong ngân sách, đủ ít nhất 1 phần đạm mỗi người, có nước lẩu (khi chọn lẩu) và rau/món phụ. Chỉ dùng món **đang bán và đã có giá vốn**; số món bị loại được ghi bên dưới.
- **Mô phỏng thay đổi giá**: chọn món, đổi **Theo %** (ví dụ `-5`) hoặc **Giá mới** → **Mô phỏng** → bảng **Trước / Sau / Chênh lệch** cho doanh thu, giá vốn, lãi gộp, biên. Món chưa có giá vốn thì không mô phỏng được. Mô phỏng không đổi giá thật.

**Áp dụng / Bỏ qua đề xuất**
- Bấm **Áp dụng** → hộp **Xác nhận áp dụng** liệt kê chính xác những gì sẽ đổi (ví dụ *Đổi giá Combo X: 399.000đ → 379.000đ*) và lãi gộp dự kiến thay đổi bao nhiêu. Chỉ khi bấm **Áp dụng** trong hộp này thì thay đổi mới được ghi, và **có hiệu lực ngay với khách**. Đóng hộp = không đổi gì.
- **Bỏ qua**: đánh dấu *Đã bỏ qua*, không đổi gì.
- **Đề xuất đã cũ bị chặn**: nếu giá hoặc thành phần của món/combo liên quan đã bị sửa kể từ lúc tạo đề xuất, máy chủ **từ chối áp dụng** và chuyển đề xuất sang *Đã cũ*. Đề xuất đã áp dụng/bỏ qua cũng không áp dụng lại được; đề xuất đã bị thay bằng bản mới thì báo *không còn tồn tại*. Khi đó bấm **Tạo lại đề xuất** để lấy số mới.
- **Combo mới** khi áp dụng được tạo ở trạng thái **ẩn** (tắt *Còn món*, khách chưa thấy). Vào **Thực đơn** kiểm tra tên, ảnh, giá rồi tự bật **Còn món**.
- **Rà soát giá vốn** chỉ để thông tin (không có nút áp dụng): kiểm tra và sửa giá vốn ở tab **Thực đơn**.

**D. Chat quản lý** — hỏi bằng tiếng Việt, câu trả lời dùng đúng bộ lọc đang chọn ở đầu trang và kèm bảng số liệu, phương án combo hoặc đề xuất. Nhãn **Demo** / **Claude** cho biết ai đang trả lời; dòng *"Công cụ đã gọi"* cho biết máy chủ đã lấy số liệu từ đâu. Bấm một chip câu hỏi mẫu để hỏi nhanh:
- *hôm nay lời bao nhiêu*
- *món nào lợi nhuận cao nhất*
- *combo nào biên thấp nhất*
- *giảm giá combo A 5% thì sao* (gõ đúng tên combo để mô phỏng combo đó; không tìm thấy tên thì trợ lý dùng combo bán chạy nhất đã có giá vốn và ghi rõ)
- *ngân sách 500.000 nên đề xuất combo nào*
- *điều chỉnh thực đơn tuần tới*
- *đề xuất 3 combo mới*

Câu ngoài phạm vi sẽ nhận câu *"Mình chưa hiểu câu hỏi này…"* kèm danh sách câu mẫu. **Chat không bao giờ tự áp dụng**: nói "áp dụng đi" chỉ hiện các đề xuất đang chờ; bấm **Xem & duyệt ở mục C** trên đề xuất rồi Áp dụng như trên. Lịch sử chat mất khi tải lại trang.

**Nhập giá vốn (tab Thực đơn).** Không có giá vốn thì chưa tính được lãi, biên, ma trận và tối ưu combo.
- Trong mục AI Business Analyst, khi thiếu dữ liệu sẽ hiện khung **Dữ liệu còn thiếu** (ví dụ *"12/37 món chưa có giá vốn"*) với nút **Nhập giá vốn** — bấm để chuyển sang tab **Thực đơn**.
- Tab **Thực đơn** có cột **Giá vốn** (`—` = chưa nhập; chip **(mẫu)** = giá vốn demo) và ô tick **Chỉ món chưa có giá vốn** để lọc.
- Bấm **Sửa** một món → ô **Giá vốn (VND)**: nhập số nguyên ≥ 0 (giá vốn một phần) → **Lưu**. Giá vốn bạn tự nhập luôn được coi là **số thật** (mất nhãn *(mẫu)*). Xoá trống ô = chưa có giá vốn. Sửa các thông tin khác của món không làm đổi giá vốn.
- **Combo**: để trống giá vốn thì giá vốn combo = tổng giá vốn các thành phần × số lượng (chỉ tính được khi mọi thành phần đã có giá vốn); nhập số thì dùng số đó.
- Mỗi đơn mới **lưu lại giá vốn tại lúc bán**, nên sửa giá vốn sau này không làm đổi số liệu của đơn cũ.

**Nạp / Xoá dữ liệu demo** (nút trong khung *Dữ liệu còn thiếu* / *Chưa đủ dữ liệu để phân tích*; dùng để thử khi quán chưa có đơn hoặc chưa nhập giá vốn):
- **Nạp dữ liệu demo** → chọn **Số ngày (1–90)** và **Đơn mỗi ngày (1–80)** (mặc định 30 ngày × 25 đơn) → xác nhận. Máy chủ sinh đơn demo (có cả combo) kèm thời gian chọn món demo, rồi **điền giá vốn mẫu cho các món chưa có giá vốn** — món đã có giá vốn thật không bị đổi. Xong, bộ lọc tự chuyển sang **Demo**.
- **Xoá dữ liệu demo** → xác nhận: xoá toàn bộ đơn demo, thời gian chọn món demo và đặt giá vốn mẫu về trống. **Đơn và giá vốn thật không bị ảnh hưởng.**
- Dữ liệu demo luôn mang nhãn DEMO và không hiện ở chế độ **Dữ liệu thật**. Đơn mẫu có sẵn lúc cài (dữ liệu seed) cũng được tính là demo.

**Giới hạn cần biết**
- Chat chỉ dùng **Claude** khi người cài đặt đặt `ANTHROPIC_API_KEY` trên máy chủ (`docs/DEPLOY.md` mục 2); không có key thì chạy **chế độ demo** (hiểu câu theo luật cài sẵn, trả lời theo mẫu, vẫn lấy số thật từ máy chủ). Nếu có key mà không kết nối được Claude, câu trả lời ghi *"(Không kết nối được Claude, trả lời bằng chế độ demo.)"*. Phần Claude chưa thử với API thật.
- **Chưa có dữ liệu tồn kho**: hệ thống không quản lý kho nên không phân tích tồn kho, hao hụt hay hạn dùng.
- **Giá vốn demo chỉ là tỉ lệ ước theo nhóm** (giá bán × khoảng 28% đồ uống, 30% tráng miệng, 32% món khác, 36% lẩu, 42% nướng, làm tròn 100đ) — không phải giá vốn thật của quán. Muốn số liệu đúng phải nhập giá vốn thật.
- **Ước tính tác động** của đề xuất và mô phỏng giá **giả định sản lượng bán giữ nguyên** như kỳ đang xem (chưa có dữ liệu khách phản ứng với giá). Thực tế tăng giá có thể làm bán ít đi — xem đây là tham khảo, không phải cam kết.

---

## 4. Điều chưa có / cần lưu ý
- Chưa có thanh toán trực tuyến — **Yêu cầu thanh toán** chỉ gọi nhân viên mang hoá đơn.
- Giỏ hàng nằm trên trình duyệt của khách: đổi điện thoại/trình duyệt thì giỏ không theo.
- Thành phần món hiện chỉ có tiếng Việt (khi chọn EN, phần thành phần vẫn hiện tiếng Việt).
- AI Business Analyst: chưa có dữ liệu tồn kho; giá vốn demo chỉ là tỉ lệ ước theo nhóm; ước tính tác động giả định sản lượng không đổi (chi tiết ở 3.7).
- Mia chưa được kiểm chứng với Claude thật; chế độ demo là bộ hiểu câu + thuật toán gợi ý cài sẵn, câu quá lạ sẽ nhận câu trả lời gợi ý chung.
- Ảnh món là ảnh minh hoạ từ kho ảnh miễn phí, không phải món thật của quán; trang **Nguồn ảnh** (link ở chân trang, `/credits`) ghi tác giả và giấy phép — **không xoá trang này** khi còn dùng ảnh CC BY. Thay bằng ảnh thật của quán qua mục Thực đơn trong admin.
- Giao diện đã thử trên Chrome (máy tính và kích thước điện thoại 360–390px); chưa thử trên mọi loại thiết bị thật.
