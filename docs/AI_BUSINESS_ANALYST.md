# AI Business Analyst (Admin) — kiến trúc và hợp đồng API

Tài liệu thiết kế cho mục **AI BUSINESS ANALYST – TRỢ LÝ PHÂN TÍCH KINH DOANH** trong trang Admin.
Backend (C++) và frontend (Next.js export) đều làm theo đúng hợp đồng này.

## 1. Nguyên tắc

- **Chỉ Admin** truy cập: mọi route `/api/admin/ba/*` dùng `ADMIN_ONLY`. Staff → 403, khách/ẩn danh → 401.
- **Backend tính mọi con số tài chính** bằng số nguyên VND, theo công thức cố định. LLM (Claude) chỉ hiểu câu hỏi, gọi tool để lấy số, rồi diễn giải. Câu trả lời không được chứa số tài chính mà tool không trả về.
- **Không bịa dữ liệu.** Khi thiếu dữ liệu, trả `null` kèm `missing[]`, và giao diện hiện "Chưa đủ dữ liệu".
- **Dữ liệu demo tách khỏi dữ liệu thật** bằng cờ `is_demo` / `cost_is_demo`. Mặc định chỉ xem dữ liệu thật. Mọi kết quả có dùng dữ liệu demo đều gắn nhãn DEMO.
- **Không tự thay đổi** giá, menu hay combo. Đề xuất được lưu ở trạng thái `pending`. Chỉ khi Admin gọi `apply` kèm `confirm: true` thì thay đổi mới được áp dụng.
- **Giá vốn và lợi nhuận không được lộ** ra API của khách: `/api/menu*`, `/api/products*`, thẻ món trong chat Mia, đơn hàng của khách. Cũng không lộ ra API của staff.
- **API key chỉ nằm ở server** (biến môi trường `ANTHROPIC_API_KEY`), không bao giờ gửi xuống frontend.

## 2. Bổ sung dữ liệu (migration idempotent, chạy được trên DB cũ cho cả SQLite và PostgreSQL)

| Bảng | Trường mới | Ý nghĩa |
|---|---|---|
| `products` | `cost_price INTEGER NULL` (≥0) | Giá vốn một phần. `NULL` = chưa nhập. Với combo: nếu `NULL` thì giá vốn = Σ(giá vốn thành phần × số lượng), và chỉ tính được khi mọi thành phần đều đã có giá vốn |
| `products` | `cost_is_demo BOOLEAN DEFAULT 0` | 1 = giá vốn mẫu, không phải số thật |
| `orders` | `is_demo BOOLEAN DEFAULT 0` | 1 = đơn demo/seed. Migration đánh dấu `session_id LIKE 'seed-%'` |
| `order_items` | `unit_cost INTEGER NULL` | Chụp giá vốn tại thời điểm đặt món, để sửa giá vốn sau này không làm đổi lịch sử. Đơn cũ để `NULL`; khi báo cáo thì dùng giá vốn hiện tại và đánh dấu `cogsEstimated=true` |
| mới `selection_timings` | `id, guest_session_id, table_id, started_at, ordered_at, seconds, used_mia BOOLEAN, is_demo` | Ghi ở server: `started_at` = lúc mở phiên bàn (QR/PIN), `ordered_at` = đơn đầu tiên của phiên đó; `used_mia` = phiên có chat với Mia trước khi đặt |
| mới `kpi_test_runs` | `id, created_at, kind ('pricing'|'budget'), tested, passed, details JSON` | Kết quả lần chạy kiểm thử KPI |
| mới `ba_proposals` | `id TEXT, created_at, type, title, payload JSON, status ('pending'|'applied'|'rejected'|'stale'), decided_at, decided_by` | Đề xuất chờ Admin duyệt; đồng thời là nhật ký thay đổi |

Tồn kho: hệ thống **chưa có** → `missing: [{field:"inventory", message:"Chưa có dữ liệu tồn kho…"}]`. Không giả lập.

## 3. Định nghĩa và công thức (đơn `status <> 'cancelled'`)

- **Doanh thu** = Σ(`subtotal − discount + service_charge`), không gồm VAT (VAT là tiền thu hộ).
- **Doanh thu món** = Σ(`quantity × unit_price`), tính trước giảm giá cấp đơn.
- **Giá vốn (COGS)** = Σ(`quantity × unit_cost`). Nếu `unit_cost` NULL thì lấy giá vốn hiện tại. Nếu vẫn không có thì dòng đó không tính được, và `cogsCoveragePct` = doanh thu món có giá vốn / tổng doanh thu món × 100.
- **Lợi nhuận gộp** = Doanh thu − Giá vốn.
- **Biên lợi nhuận gộp (%)** = Lợi nhuận gộp / Doanh thu × 100. Ở cấp món: (giá bán − giá vốn) / giá bán × 100.
- **Giá trị đơn trung bình (AOV)** = Doanh thu / Số đơn.
- Làm tròn: tiền làm tròn nửa lên đến đồng; phần trăm giữ 1 chữ số thập phân.
- Múi giờ cho bộ lọc ngày: `config().tzOffsetSeconds` (giờ Việt Nam).
- **Menu engineering** (Kasavana & Smith): so mỗi món (chỉ món đã có giá vốn) với ngưỡng mix = 70% × (1/N) và ngưỡng lãi gộp/đơn vị = trung bình có trọng số. Phân loại: `star` (bán nhiều, lãi cao), `plowhorse` (bán nhiều, lãi thấp), `puzzle` (bán ít, lãi cao), `dog` (bán ít, lãi thấp).
- **KPI kiểm thử:**
  - `pricing_accuracy` = số đơn tính đúng / số đơn kiểm × 100. Một đơn đúng khi tính lại độc lập từ `order_items` (`computeTotals`, cộng giảm giá đã lưu) khớp đúng đến đồng với `subtotal/service_charge/tax/total` đã lưu. Có thêm các trường hợp tổng hợp: giỏ ngẫu nhiên có seed cố định, đi qua `quote` của Mia và so với `computeTotals`.
  - `budget_compliance` = số combo hợp lệ / số combo kiểm × 100. Chạy `recommendMeal` và bộ tối ưu lợi nhuận trên lưới (số người 1–8, ngân sách 150.000–3.000.000). Hợp lệ khi tổng ≤ ngân sách theo cùng quy ước với Mia.
  - `selection_time`: trung vị và trung bình số giây (bỏ giá trị > 2 giờ), tách theo `used_mia` true/false, kèm n. Trường hợp n < 5 → `status: "no_data"`.

## 4. Thuật toán tối ưu combo (backend, C++)

`optimizeCombos(products_with_cost, people, budget, mode)`:
- Ràng buộc:
  - tổng giá bán (cùng quy ước với Mia) ≤ ngân sách;
  - đủ khẩu phần: ≥ 1 phần đạm mỗi người (theo `kind` meat/seafood);
  - có nước lẩu (khi mode hotpot/both) và rau/món phụ;
  - chỉ dùng món đang bán và đã có giá vốn.
- Mục tiêu: tối đa lợi nhuận gộp. Khi ngang nhau thì ưu tiên món bán chạy, sau đó gần ngân sách hơn.
- Cài đặt: duyệt nhánh-cận (hoặc DP knapsack bị chặn) trên số lượng mỗi món 0..k. Trả top 3 phương án khác nhau, kèm `price, cogs, grossProfit, marginPct, servesOk`.
- Combo đang bán: so giá combo với tổng giá lẻ thành phần, tính biên lợi nhuận, gắn cờ "doanh thu cao nhưng biên thấp" (doanh thu nằm trong top một nửa và biên < trung vị). Gợi ý đổi 1 thành phần sang món cùng `kind` có lãi cao hơn, hoặc gợi ý giá để đạt biên mục tiêu (mặc định = trung vị biên các combo), làm tròn đến 1.000đ.
- Ước tính tác động của đề xuất: giả định **sản lượng giữ nguyên** như kỳ đang xem (vì chưa có dữ liệu co giãn giá), và ghi rõ giả định này trong `assumptions`.

## 5. API (tất cả GET/POST JSON, cookie Admin)

Bộ lọc chung (query): `range=today|7d|30d|month|custom` (mặc định `7d`), `from`/`to` = `YYYY-MM-DD` (bắt buộc khi custom, khoảng tối đa 366 ngày), `data=real|demo|all` (mặc định `real`). Nếu tham số sai → 400 `{error}`.

### GET `/api/admin/ba/overview`
```json
{ "range": {"key":"7d","from":"2026-11-02","to":"2026-11-08","label":"7 ngày gần nhất"},
  "dataMode": "real", "hasData": true, "usesDemo": false,
  "missing": [{"field":"cost_price","message":"12/37 món chưa có giá vốn","productIds":[1,2]}],
  "kpi": {"revenue":0,"cogs":0,"grossProfit":0,"grossMarginPct":0.0,"orders":0,"avgOrderValue":0,
          "cogsCoveragePct":0.0,"cogsEstimated":false,"vatExcluded":true},
  "bestCombo": {"productId":1,"name":"","qty":0,"revenue":0,"grossProfit":null} ,
  "daily": [{"day":"2026-11-02","revenue":0,"cogs":0,"grossProfit":0,"orders":0}],
  "items": [{"productId":1,"name":"","group":"bbq","kind":"meat","price":0,"unitCost":null,"costIsDemo":false,
             "qty":0,"revenue":0,"cogs":null,"grossProfit":null,"marginPct":null,"unitProfit":null,"class":null}],
  "combos": [{"productId":1,"name":"","price":0,"unitCost":null,"componentsRetail":0,
              "components":[{"productId":2,"name":"","quantity":1,"price":0,"unitCost":null}],
              "qty":0,"revenue":0,"cogs":null,"grossProfit":null,"marginPct":null}] }
```
Khi không có đơn nào trong kỳ: `hasData:false`, các giá trị kpi = 0 (riêng `cogs/grossProfit/grossMarginPct` = `null` vì độ phủ giá vốn = 0), `bestCombo:null`. Các trường `cogs/grossProfit/grossMarginPct` = `null` khi `cogsCoveragePct == 0`.

### GET `/api/admin/ba/kpis` (cùng bộ lọc)
```json
{ "kpis": [{"key":"pricing_accuracy","name":"Độ chính xác tổng tiền","formula":"Số lần tính đúng / Tổng số lần kiểm thử × 100%",
            "value":100.0,"unit":"%","status":"good|warn|bad|no_data","target":100.0,"n":48,
            "basis":"Lần kiểm thử 2026-11-09 10:00 VNT, 48 đơn + 200 giỏ tổng hợp","reason":"…",
            "extra":{}}],
  "priorities": [{"key":"gross_margin","why":"…","target":"…","basis":"…"}],
  "lastTestRun": {"id":1,"at":"…","pricing":{"tested":0,"passed":0},"budget":{"tested":0,"passed":0}} }
```
`unit` của mỗi KPI chỉ là một trong `"%"`, `"VND"`, `"s"` (giây). Response có thêm `usesDemo`, `range`, `dataMode`.
Các `key` bắt buộc theo thứ tự: `pricing_accuracy, budget_compliance, selection_time, gross_profit, gross_margin, avg_order_value`.
`selection_time.extra = {withMia:{n,avgSec,medianSec}, withoutMia:{n,avgSec,medianSec}}`.
Ngưỡng đánh giá:
- pricing: 100 → good, ≥99 → warn, thấp hơn → bad;
- budget: 100 → good, ≥95 → warn;
- margin: ≥60 → good, ≥45 → warn, thấp hơn → bad. Biên gộp tham khảo cho nhà hàng lẩu nướng là 60–70%, nghĩa là food cost 30–40%.

Mục tiêu đề xuất (`target`) dựa trên số liệu kỳ trước hoặc trung vị hiện có, và ghi nguồn trong `basis`. `priorities` gồm tối đa 3 KPI yếu nhất, có lý do.

### POST `/api/admin/ba/kpis/run-tests` → `{run:{id,at,pricing:{tested,passed,pct,failures:[{orderId,expected,stored}]},budget:{tested,passed,pct,failures:[{people,budget,total}]}}}`

### GET `/api/admin/ba/optimize` (cùng bộ lọc)
Mỗi lần gọi sẽ sinh lại đề xuất và lưu với trạng thái `pending`. Đề xuất pending cũ cùng `type+target` bị thay thế.
```json
{ "proposals": [{"id":"BAP-…","type":"combo_reprice|combo_swap|promote_item|new_combo|review_cost|demote_item",
     "title":"…","problem":"…","evidence":["Doanh thu 7 ngày: 3.200.000đ","Biên 38,2% (trung vị combo 55,0%)"],
     "proposal":"…","change":{"productId":1,"newPrice":399000},
     "expected":{"cost":0,"revenue":0,"grossProfit":0,"deltaGrossProfit":0,"assumptions":["Giữ nguyên sản lượng kỳ hiện tại"]},
     "customerImpact":"low|medium|high","impactNote":"…","status":"pending"}],
  "menu": {"star":[1],"plowhorse":[],"puzzle":[],"dog":[]},
  "topSellers":[1], "highMargin":[2], "slowMovers":[3],
  "missing": [], "usesDemo": false }
```
`usesDemo` cùng nghĩa với `/overview`. Mỗi `change` có tên để hiển thị: `productName` (với `combo_swap` là tên combo, kèm `removeProductName`, `addProductName`); `combo_reprice` có thêm `oldPrice`; mỗi phần tử `items` của `new_combo` có `productName`. Đề xuất pending bị thay thế khi gọi lại `/optimize` sẽ bị xoá, nên `apply`/`reject` theo id cũ trả 404.
Shape của `change` theo từng `type`:
- `combo_reprice`: `{productId,newPrice}`
- `combo_swap`: `{comboId,removeProductId,addProductId,quantity}`
- `promote_item` / `demote_item`: `{productId,is_recommended:true|false}`
- `new_combo`: `{name,price,items:[{productId,quantity}]}` → khi apply sẽ tạo product combo mới (`is_available=0` để Admin tự bật)
- `review_cost`: chỉ để thông tin, không apply được → `apply` trả 400.

### POST `/api/admin/ba/optimize/combo` body `{budget:int, people:int 1..20, mode:"hotpot|bbq|both"}`
→ `{feasible, plans:[{items:[{productId,name,quantity,price,unitCost}],price,cogs,grossProfit,marginPct,withinBudget:true}], excluded:[{productId,reason:"no_cost|unavailable"}]}`

### POST `/api/admin/ba/simulate` body `{productId, newPrice?|pricePct?}` (ví dụ pricePct=-5)
→ `{productId,name,oldPrice,newPrice,qty,before:{revenue,cogs,grossProfit,marginPct},after:{…},delta:{revenue,grossProfit},assumptions:[…]}`. Món chưa có giá vốn → 422 `{error, missing}`.

### POST `/api/admin/ba/proposals/{id}/apply` body `{confirm:true}`
- Thiếu `confirm:true` → 400.
- Đề xuất không tồn tại (hoặc đã bị thay thế) → 404.
- Đề xuất không còn `pending` → 409.
- Dữ liệu gốc đã đổi kể từ lúc tạo đề xuất (giá hoặc thành phần khác snapshot) → 409, và trạng thái chuyển `stale`.
- Thành công → `{ok:true, proposal}`, ghi lại `decided_by`; với `new_combo` có thêm `createdProductId`.
- Body của mọi 409 (apply/reject): `{error:"not_pending"|"stale", proposal:{id, status}}`, `status` là `stale` hoặc trạng thái đã quyết định hiện tại.

### POST `/api/admin/ba/proposals/{id}/reject` → `{ok:true}`. GET `/api/admin/ba/proposals?status=` → `{proposals:[…]}`.

### POST `/api/admin/ba/chat` body `{message:string ≤1000, history:[{role,content}] ≤20, range?, from?, to?, data?}`
(`range/from/to/data` tuỳ chọn: bộ lọc mặc định cho các tool, giống query của các endpoint khác; mặc định `7d` + `real`.)
→ `{provider:"claude"|"demo", text, toolCalls:[{name,args}], data:{tables:[{title,columns:[],rows:[[]]}], proposals:[…], plans:[…]}}`
- Tool cho LLM (backend thực thi): `get_overview(range,from,to,data)`, `get_item_profit(sort,limit)`, `get_combo_profit()`, `get_kpis()`, `simulate_price_change(productId|name, pricePct|newPrice)`, `optimize_combo(budget,people,mode)`, `get_proposals()`, `generate_new_combos(count)`.
- Chế độ demo (không có key): nhận diện ý định tiếng Việt bằng luật, gọi đúng các tool ở trên, rồi trả lời bằng template. Phải xử lý được các câu sau:
  - "hôm nay lời bao nhiêu";
  - "món nào lợi nhuận cao nhất";
  - "combo nào biên thấp nhất";
  - "giảm giá combo A 5% thì sao";
  - "ngân sách 500.000 nên đề xuất combo nào";
  - "điều chỉnh thực đơn tuần tới";
  - "đề xuất 3 combo mới".
  
  Ngoài phạm vi thì trả lời là chưa hiểu và gợi ý các câu mẫu.
- Lời gọi Claude không trả số liệu do LLM tự tính: system prompt bắt buộc dùng tool. Server log tool call, và `data` luôn lấy từ kết quả tool.
- Không có chat sẽ tự động thay đổi dữ liệu: câu "áp dụng đi" chỉ trả về proposal để Admin bấm xác nhận trên UI.

### Dữ liệu thử nghiệm: POST `/api/admin/ba/demo-data`
- `{action:"generate", days:1..90, ordersPerDay:1..80}`: sinh đơn `is_demo=1` (có cả combo), kèm `selection_timings` demo.
- `{action:"fill_demo_costs", ratio?:0.2..0.6}`: chỉ điền những món đang `cost_price IS NULL`, theo tỷ lệ mặc định theo nhóm, và đặt `cost_is_demo=1`.
- `{action:"clear"}`: xoá đơn demo, timings demo, và giá vốn có `cost_is_demo=1` (đặt lại NULL).

Tất cả trả `{ok, counts}`.

### Giá vốn trong CRUD món
`GET/POST/PUT /api/admin/products*` nhận và trả `cost_price` (nullable) và `cost_is_demo`. Khi Admin tự nhập `cost_price` thì `cost_is_demo` = 0.

## 6. Giao diện

Thêm tab Admin `#Analyst`, tên "AI Business Analyst", tiêu đề "AI BUSINESS ANALYST – TRỢ LÝ PHÂN TÍCH KINH DOANH". Tab chỉ hiện với role admin, và server vẫn kiểm tra quyền riêng.

Bộ lọc thời gian và chế độ dữ liệu (Thật / Demo / Tất cả) đặt chung ở đầu tab. Khi xem dữ liệu demo, hiện băng rôn DEMO nổi bật.

| Khu vực | Nội dung |
|---|---|
| A. Tổng quan | 7 thẻ KPI; biểu đồ doanh thu–giá vốn–lợi nhuận theo ngày (recharts); bảng xếp hạng món (sắp xếp được: SL, doanh thu, lãi, biên); bảng combo |
| B. KPI | Thẻ cho từng KPI (công thức, giá trị, trạng thái màu, mục tiêu, căn cứ); "Ưu tiên cải thiện"; nút "Chạy kiểm thử" |
| C. Tối ưu lợi nhuận | Ma trận menu engineering 4 ô; danh sách đề xuất (vấn đề / căn cứ / phương án / chi phí–doanh thu–lãi dự kiến / tác động khách) với nút "Áp dụng" (hộp xác nhận) và "Bỏ qua"; công cụ tối ưu combo theo ngân sách; công cụ mô phỏng giá |
| D. Chat quản lý | Khung chat riêng, có chip câu hỏi mẫu, nhãn provider, bảng dữ liệu đi kèm câu trả lời |

Khi chưa đủ dữ liệu: hiện trạng thái rỗng, liệt kê `missing`, kèm nút "Nhập giá vốn", "Nạp dữ liệu demo" và "Xoá dữ liệu demo".

Toàn bộ tab dùng tiếng Việt. Giữ nguyên style hiện có (card, chip, btn-primary, font-display, màu brand). Không đổi giao diện khách.
