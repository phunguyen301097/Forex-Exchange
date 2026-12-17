# Kiến trúc hệ thống tỷ giá

Tài liệu cho người đọc mã: hệ thống gồm những phần nào, mỗi phần nằm ở đâu, phần nào được gọi phần nào.

## 1. Bối cảnh

- **Người dùng:** Người xem, Chuyên viên P.ĐTTC (nhập tay, kế hoạch, dự báo; chỉ thêm số, không xoá), Quản trị P.KTCN (quyền cao nhất: mọi việc của Chuyên viên, cộng cấu hình, người dùng, nhật ký và quản lý dữ liệu tỷ giá `manageData`: sửa, xoá vào thùng rác, khôi phục, nhân hệ số, hoàn tác lần nạp).
- **Hệ thống tỷ giá** đọc tỷ giá từ trang ngân hàng trung ương, ngân hàng thương mại của 9 thị trường, giá tự do từ Binance P2P, tin tức từ GDELT và trang ngân hàng trung ương.
- **Lịch chạy ngoài** (GitHub Actions) gọi `/api/cron/tick` theo chu kỳ; khi chưa có lịch, bot tự chạy bù lúc có người mở ứng dụng.

```
Trình duyệt (React 19 + antd 6 + TanStack Query)
   │  HTTPS, cookie phiên tg_sid, tiêu đề x-requested-with
   ▼
Vercel ── trang tĩnh (dist/)
      └─ một hàm Node: api/index.js ─► build/server/main/http-app.js  (biên dịch từ server/**/*.ts)
                                         │  composition root: server/main/container.ts
                                         ▼
                                    15 module nghiệp vụ ──► PostgreSQL (Neon, Singapore; mỗi nhánh dev/uat một CSDL)
                                         └─ bot đọc nguồn ngoài (sources, news)
```

## 2. Kiểu kiến trúc

**Modular monolith** theo **Clean/Hexagonal**: một ứng dụng triển khai một lần, bên trong chia module theo nghiệp vụ, mỗi module tách tầng.
Chọn monolith vì gói Vercel miễn phí giới hạn số hàm và đội nhỏ; ranh giới module giữ sẵn để khi cần có thể tách một module thành dịch vụ riêng (xem mục 6).

| Mẫu | Áp dụng ở đâu |
|---|---|
| Clean / Hexagonal (cổng và bộ chuyển đổi) | Mỗi module: `domain/` → `application/` → `infrastructure/`, `http/`; module khác chỉ thấy cổng (hàm, interface) mà module mở ra |
| CQRS nhẹ | Ghi qua lớp Command (vd `RateCommands`), đọc qua lớp Query (vd `RateQueries`) với câu SQL tối ưu riêng cho màn hình. Chung một CSDL, không tách kho đọc |
| Sự kiện miền trong tiến trình | Use case chỉ phát sự kiện (`RateRecorded`, `RateManuallyEdited`, `RateMissing`, `UserCreated`…) qua `EventBus`; nến trong ngày, cảnh báo và nhật ký là bên nghe. Bên nghe chạy tuần tự trong giao dịch của bên phát (mục 5.3) |
| Repository | Mọi câu SQL nằm trong `infrastructure/*.repository.ts`; tầng application không viết SQL |
| Strategy | Mỗi nguồn tỷ giá một bộ đọc (`sources/infrastructure/rate-readers.ts`), chọn theo cột `source.reader` |
| Composition root, DI thủ công | `server/main/container.ts` là nơi duy nhất tạo và nối module, không dùng thư viện DI |
| Hợp đồng dùng chung | `shared/contracts/*.ts`: kiểu TypeScript; `inputs.ts` là lược đồ zod cho **mọi** đầu vào API (thân yêu cầu, tham số truy vấn, mã trên URL) |

## 3. Cây thư mục

### 3.1 Backend (`server/`)

```
server/
├─ main/
│  ├─ container.ts        composition root: tạo 15 module, nối cổng, danh sách route, seed
│  └─ http-app.ts         điểm vào HTTP: đo Server-Timing, migrate khi khởi động lạnh, định tuyến
├─ kernel/                hạ tầng dùng chung, không chứa nghiệp vụ
│  ├─ db/                 database.ts (postgres.js hoặc PGlite), migrator.ts, readiness.ts, job-lock.ts, timing.ts, migrations/*.sql
│  ├─ events/event-bus.ts bus sự kiện miền
│  ├─ http/               router.ts (route + quyền), io.ts, errors.ts
│  ├─ audit.ts (kiểu bản ghi nhật ký), time.ts, validation.ts (parse zod → lỗi 400)
├─ modules/
│  ├─ identity/           đăng nhập, phiên, người dùng, ma trận quyền
│  ├─ settings/           tham số hệ thống và ngưỡng
│  ├─ catalog/            thị trường, ngày nghỉ, dữ liệu danh mục ban đầu
│  ├─ rates/              tỷ giá: domain/rate.ts, application/{rate-commands,rate-queries,history-data}.ts, infrastructure/rate.repository.ts
│  ├─ manual-entry/       nhập tay, sửa số, đối chiếu song song
│  ├─ sources/            cấu hình nguồn, bot tỷ giá, bộ đọc từng nguồn
│  ├─ news/               bot tin tức, danh sách tin
│  ├─ alerts/             cảnh báo nghiệp vụ (nghe sự kiện tỷ giá)
│  ├─ plans/              kế hoạch theo phiên bản
│  ├─ forecast/           chốt dự báo hằng tháng (dùng chung engine với giao diện)
│  ├─ scheduler/          /api/cron/tick, khoá job, dọn dữ liệu cũ
│  ├─ monitoring/         bảng điều khiển Quản trị
│  ├─ workspace/          bootstrap: dữ liệu đầu phiên cho giao diện
│  ├─ public-view/        xem không cần đăng nhập: GET public/* (Bảng điện, Biểu đồ đã lọc, Tin tức), giới hạn lượt đọc, thống kê lượt xem
│  └─ audit/              nhật ký thao tác, xuất Excel
├─ dev.ts                 chạy API trên máy cá nhân
└─ cli.ts                 migrate, tick bằng dòng lệnh
```

Một module đầy đủ có dạng:

```
modules/<tên>/
├─ domain/          quy tắc thuần, không I/O (vd botDecision: luật số mới nhất thắng giữa bot và nhập tay)
├─ application/     use case: Command và Query, chỉ gọi cổng
├─ infrastructure/  repository (SQL), bộ đọc nguồn ngoài, mã hoá
├─ http/routes.ts   khai báo route, quyền, kiểm tra đầu vào bằng zod
└─ index.ts         createXxxModule(deps): nhận cổng của module khác, trả về route và cổng của mình
```

Cả 15 module đều theo khuôn này; `index.ts` chỉ nối các tầng và là lối vào công khai duy nhất (module khác import `modules/<tên>/index.js`, không import sâu hơn). Sự kiện của module nằm ở `domain/events.ts`, bên nghe ở `application/listeners.ts` (hoặc `commands.ts` với audit).

### 3.2 Dùng chung (`shared/`)

```
shared/
├─ contracts/   auth, catalog, settings, rates, news, workspace, admin, forecast, parallel (.ts)
│               inputs.ts: lược đồ zod mọi đầu vào API; schema-kit.ts: khối dựng (YMD, optInt, body…)
└─ forecast/    engine.ts (6 mô hình dự báo, TypeScript strict) + index.ts
```

### 3.3 Giao diện (`src/`)

```
src/
├─ main.tsx                 gắn QueryClientProvider, đăng nhập, bootstrap
├─ app/App.tsx              khung ứng dụng, menu, định tuyến theo #hash
├─ core/
│  ├─ api/                  client.ts (fetch + lỗi), query-client.ts (khoá truy vấn), mutations.ts (useMutation cho mọi thao tác ghi)
│  ├─ store/data.ts         dữ liệu đầu phiên, kiểu MarketView
│  ├─ ui/                   kit.tsx (thành phần chung), rate-chart.tsx
│  ├─ lib/                  xlsx.ts, xlsx-read.ts, ta.ts (chỉ báo kỹ thuật)
│  └─ config.ts             tham số giao diện
└─ features/                mỗi màn một thư mục
   ├─ board/                Bảng điện (BoardPage.tsx, live.ts: hook đọc lại 10 phút)
   ├─ chart/  report/  forecast/  overview/  news/  alerts/
   ├─ plan/  plan-compare/  recon/  market/  auth/
   └─ admin/                dashboard, sources, schedule, params, thresholds, users, audit, history (mỗi màn một tệp)
```

## 4. Quy tắc phụ thuộc

1. `domain` không import gì ngoài `shared/contracts`.
2. `application` import `domain` và cổng (interface) của `infrastructure`, không import thư viện CSDL.
3. Chỉ `infrastructure/*.repository.ts` viết SQL.
4. Module không import file bên trong module khác. Cần gì thì nhận qua `deps` trong `createXxxModule`, do `container.ts` nối.
5. `kernel` không import `modules`.
6. Giao diện chỉ gọi backend qua `src/core/api`, kiểu dữ liệu lấy từ `shared/contracts`.
7. Một `feature` không import `feature` khác, trừ thành phần dùng lại đã đưa lên `core/ui`.

`npm run typecheck` kiểm cả backend (`tsconfig.test.json`) và giao diện (`tsconfig.app.json`) ở chế độ strict; CI chạy bước này trước kiểm thử.

## 5. Hai luồng mẫu

### 5.1 Command: chuyên viên nhập tay tỷ giá (`POST /api/rates/manual`)

```
http-app.ts ─► router: kiểm tra phiên và quyền editRates
   └─► http/routes.ts: parse(ManualEntryInput, body)   (zod, shared/contracts/inputs.ts)
         └─► ManualEntryCommands.manual(user, input)
               ├─ kiểm ngày, lý do; lệch >20% thì trả 409 để xác nhận
               └─ db.tx(t):
                    ├─ rates.writeManual(t, key, quote)       → rate.repository: upsert flag='manual'
                    ├─ EditRepository.insert(t, …)            → rate_edit (số cũ, số mới, lý do)
                    └─ events.publish(RateManuallyEdited, t)
                          ├─ rates/listeners   → rate_tick (nến trong ngày)
                          ├─ alerts/listeners  → đóng cảnh báo "Chưa có số"
                          └─ audit (onAny)     → audit_log (event.audit)
```

Mọi bước trong một giao dịch: lỗi ở đâu thì huỷ hết.

Bot đi luồng tương tự qua `rates.commands.recordBotReading`, cũng trong một giao dịch, theo luật miền `botDecision` (mục 8). Sau đó phát `RateRecorded` (cùng giao dịch, kèm `shown`: số có lên bảng điện không) để ghi nến, đóng cảnh báo thiếu số, xét biến động lớn và ghi nhật ký khi bot thay số nhập tay. Nến và cảnh báo biến động chỉ tính số đã lên bảng điện, nên bảng điện, biểu đồ và cảnh báo luôn cùng một số.


### 5.2 Query: bảng điện (`GET /api/rates/today`)

```
router ─► rates.queries.today()
   ├─ waitUntil(scheduler.tickIfStale())     chạy bù bot ở nền, không chặn phản hồi
   ├─ catalog snapshot (1 câu)               thị trường, nguồn, ngày nghỉ, tham số
   ├─ tính ngày làm việc từng thị trường theo múi giờ nước sở tại
   └─ rate.repository.boardCells(keys) (1 câu) số hôm nay, số tham chiếu, các lần đổi trong ngày, cảnh báo
```

Hai lượt tới CSDL cho cả bảng. Giao diện đọc qua hook TanStack Query trong `features/board/live.ts`, tự đọc lại theo `liveRefreshMinutes` (mặc định 10 phút). Dữ liệu đầu phiên (`bootstrap`) và lịch sử tỷ giá cũng đi qua bộ đệm TanStack Query; mọi thao tác ghi dùng `useMutation` (`core/api/mutations.ts`), xong thì đọc lại song song dữ liệu đầu phiên, các truy vấn Quản trị và bảng điện.

### 5.3 Sự kiện miền và bên nghe

| Sự kiện | Bên phát | Bên nghe |
|---|---|---|
| `RateRecorded` | rates (bot đọc được số) | rates: nến trong ngày khi số lên bảng điện và đổi; alerts: đóng "Chưa có số", mở cảnh báo biến động (chỉ số lên bảng điện); audit: khi bot thay số nhập tay |
| `RateManuallyEdited` | manual-entry | rates: nến; alerts: đóng cảnh báo; audit |
| `RateMissing` | sources (nhắc lần 2, bot bỏ cuộc) | alerts: mở cảnh báo thiếu số |
| `HistoryImported`, `SampleLoaded` | rates | audit |
| `RateManuallyEdited` (Quản trị sửa, thêm một dòng ở Dữ liệu tỷ giá) | rates (DataAdmin) | như nhập tay: nến, cảnh báo, nhật ký |
| `RatesBulkChanged` (xoá, khôi phục, nhân hệ số, hoàn tác lần nạp) | rates (DataAdmin) | audit |
| `ParallelEntryRecorded` | manual-entry | audit |
| `AlertClosed` | alerts | audit |
| `HolidayAdded`, `HolidayRemoved` | catalog | audit |
| `ParamsUpdated`, `ThresholdsUpdated` | settings | audit |
| `LoginSucceeded`, `LoginFailed`, `LoggedOut`, `PasswordChanged`, `UserCreated`, `UserUpdated`, `PasswordReset` | identity | audit |
| `PlanVersionSaved`, `PlanPublished` | plans | audit |
| `ForecastLocked`, `ForecastRunLogged` | forecast | audit (khi có `audit`) |
| `SourceUpdated` | sources | audit |
| `BotRunRequested` | scheduler | audit |
| `AuditExported`, `FileExported` | audit | audit |

Quy ước:
- Sự kiện nào cần ghi nhật ký thì mang trường `audit` (một hoặc nhiều dòng). Module audit nghe mọi sự kiện (`onAny`) và ghi `audit_log`, nên không use case nào gọi thẳng nhật ký.
- `publish(event, ex)` chạy bên nghe tuần tự với cùng `Executor`: đang trong giao dịch thì bên nghe dùng giao dịch đó. Bên nghe lỗi thì cả giao dịch huỷ (có kiểm thử).
- Trong bên nghe chỉ truy vấn qua `ex`, không qua `db` (PGlite chỉ có một kết nối, gọi `db` khi đang giữ giao dịch sẽ treo). Vì vậy cổng ngưỡng cảnh báo là `thresholds(ex)`.

## 6. Khi cần tách thành dịch vụ riêng

- Thay `EventBus` bằng outbox + hàng đợi; bên phát và bên nghe giữ nguyên chữ ký.
- Cổng giữa các module đã là hàm truyền qua `deps`, thay bằng client HTTP mà không đổi tầng application.
- Mỗi module chỉ ghi bảng của mình (mục 7.2; ngoại lệ duy nhất là seed danh mục nguồn), nên tách CSDL theo module là việc chia lược đồ.

## 7. Cơ sở dữ liệu

### 7.1 Sơ đồ bảng

```mermaid
erDiagram
  app_user ||--o{ user_session : "đăng nhập"
  app_user ||--o{ audit_log : "thao tác"
  app_user ||--o{ rate_edit : "sửa số"
  app_user ||--o{ plan_version : "ban hành"
  app_user ||--o{ parallel_entry : "nhập song song"
  app_user ||--o{ bot_run : "chạy tay"
  app_user ||--o{ alert : "xử lý"
  market ||--o{ source : "có nguồn"
  market ||--o{ rate : "tỷ giá ngày"
  market ||--o{ rate_tick : "lần đổi trong ngày"
  market ||--o{ rate_edit : "vết sửa"
  market ||--o{ alert : "cảnh báo"
  market ||--o{ plan_version : "kế hoạch"
  market ||--o{ parallel_entry : "đối chiếu"
  market ||--o{ news_item : "tin"
  bot_run ||--o{ bot_result : "kết quả từng nguồn"
  setting }o--|| app_user : "người sửa"
```

Bảng không có khoá ngoài: `holiday` (theo mã thị trường hoặc tất cả), `forecast_version`, `forecast_run`, `import_batch`, `job_lock`.

### 7.2 Bảng thuộc module nào

| Module | Bảng ghi |
|---|---|
| identity | `app_user`, `user_session` |
| audit | `audit_log` |
| settings | `setting` |
| catalog | `market`, `holiday` |
| sources | `source` (catalog ghi dữ liệu ban đầu khi seed), `bot_run`, `bot_result` |
| rates | `rate`, `rate_tick`, `import_batch`, `import_overwrite`, `rate_trash`, `rate_change` (đọc thêm `rate_edit` để xem lịch sử một dòng) |
| manual-entry | `rate_edit`, `parallel_entry` (ghi `rate` qua cổng của rates) |
| alerts | `alert` |
| news | `news_item` |
| plans | `plan_version` |
| forecast | `forecast_version`, `forecast_run` |
| public-view | `public_hit` (lượt đọc theo phút, mã người xem ẩn danh đổi mỗi ngày) |
| kernel (khoá job, scheduler dùng) | `job_lock` |

### 7.3 Nội dung bảng

| Bảng | Nội dung |
|---|---|
| `app_user`, `user_session` | Người dùng, vai trò, mật khẩu băm scrypt; phiên đăng nhập (chỉ lưu băm SHA-256 của mã phiên) |
| `audit_log` | Nhật ký thao tác; trigger chặn UPDATE và DELETE |
| `setting` | Tham số hệ thống (`params`) và ngưỡng (`thr`) dạng JSON |
| `market`, `source`, `holiday` | Danh mục thị trường (múi giờ, lãi suất, lạm phát), nguồn và cấu hình bot, ngày nghỉ (lặp hằng năm hoặc theo ngày) |
| `rate` | Tỷ giá theo ngày: thị trường, loại (niêm yết / tự do), mua, bán, trung bình, cờ `auto` / `manual` / `history`; số bot đọc gần nhất (`bot_mid`, `bot_src_time`) để xét số mới |
| `rate_tick`, `rate_edit` | Các lần cập nhật trong ngày (dựng nến, chốt phiên); lịch sử sửa số |
| `bot_run`, `bot_result`, `job_lock` | Lượt chạy bot, kết quả từng nguồn, khoá chống chạy chồng |
| `alert` | Cảnh báo nghiệp vụ (thiếu số, biến động lớn), duy nhất theo thị trường, loại, ngày |
| `news_item` | Tin tức, duy nhất theo đường dẫn |
| `plan_version`, `forecast_version`, `forecast_run` | Kế hoạch theo phiên bản, kế hoạch dự báo đã chốt, lịch sử chạy dự báo |
| `parallel_entry`, `import_batch` | Số nhập song song để đối chiếu (ĐX2), các lần nạp dữ liệu lịch sử (chế độ ghi đè hoặc chỉ điền ngày trống, dòng lỗi, đã hoàn tác chưa); mỗi dòng `rate` nhớ `batch_id` |
| `import_overwrite` | Số lịch sử cũ bị một lần nạp ghi đè, để hoàn tác trả lại đúng số cũ |
| `rate_trash` | Thùng rác: dòng bị xoá hoặc bị hoàn tác, khôi phục được trong `params.trashDays` ngày (mặc định 30), quá hạn bộ dọn dẹp của lịch chạy xoá hẳn |
| `rate_change` | Vết quản lý dữ liệu (sửa, thêm, xoá, khôi phục, nhân hệ số, hoàn tác) để xem lịch sử từng dòng |

## 8. Quy tắc nghiệp vụ chính

- **QT06:** ngày nguồn không công bố (cuối tuần, ngày lễ nước sở tại) lấy bằng số của ngày công bố gần nhất trước đó, gắn nhãn không niêm yết.
- Số mới nhất thắng (chốt 16/12/2026). Mỗi ngày của một thị trường có một dòng số, cờ auto (bot), manual (nhập tay) hoặc history (nạp lịch sử):
  - chưa có số hoặc đang là số bot: bot ghi;
  - số lịch sử: bot không bao giờ đè;
  - số nhập tay: bot chỉ thay khi nguồn đã ra số mới sau lúc nhập. Nguồn có giờ công bố: giờ công bố sau lúc nhập (theo giờ nguồn). Nguồn không có giờ: số bot khác số bot đã đọc trước đó (bot chưa đọc lần nào thì số đầu tiên là số mới). Nhờ vậy bot không đè số chuyên viên vừa sửa bằng đúng số sai cũ;
  - số bot không lên bảng điện vẫn được nhớ (`rate.bot_mid`, `bot_src_time`) để lần sau so; bot thay số nhập tay thì nhật ký ghi "Bot thay số nhập tay …" kèm số cũ, số mới;
  - nhập tay khi bot chưa đọc được số thì bot vẫn thử tiếp như chưa có số; lần chạy thứ 2 trong ngày đọc lại cả dòng nhập tay.
- Hết số lần thử của một nguồn thì mở cảnh báo "Chưa có số" cho chuyên viên; lý do kỹ thuật chỉ hiện ở khu Quản trị.
- Nhập tay lệch quá 20% so với ngày có số liền trước phải xác nhận lần hai.
- Đầu mỗi tháng hệ thống tự chốt một phiên bản dự báo từ dữ liệu trong CSDL.

## 9. Quyết định kiến trúc (ADR)

### ADR-01 Một hàm Vercel cho toàn bộ API
- **Bối cảnh:** gói Hobby giới hạn số hàm; API có khoảng 50 điểm cuối.
- **Quyết định:** một hàm `api/index.js`, tự định tuyến trong `server/main/http-app.ts`.
- **Hệ quả:** khởi động lạnh một lần cho mọi API; dễ chạy cùng mã trên máy cá nhân (`server/dev.ts`).

### ADR-02 PostgreSQL, PGlite cho máy cá nhân và kiểm thử
- **Bối cảnh:** cần CSDL quan hệ miễn phí, có ràng buộc và trigger cho nhật ký bất biến.
- **Quyết định:** PostgreSQL (đề xuất Neon gói miễn phí, có nhánh CSDL cho dev và uat); PGlite chạy Postgres trong Node khi không có `DATABASE_URL`.
- **Hệ quả:** cùng một bộ migration SQL; kiểm thử chạy cả hai (CI).

### ADR-03 Tự xây đăng nhập thay vì dịch vụ ngoài
- **Bối cảnh:** chưa có SSO công ty; không muốn thêm tài khoản dịch vụ trả phí.
- **Quyết định:** email và mật khẩu, scrypt, cookie HttpOnly SameSite=Lax, khoá khi sai nhiều lần, mật khẩu tạm buộc đổi.
- **Hệ quả:** khi có SSO, thêm một luồng đăng nhập mới, giữ nguyên bảng người dùng và vai trò.

### ADR-04 Lịch chạy bot: gọi từ ngoài, kèm tự chạy khi có người dùng
- **Bối cảnh:** Vercel Cron chỉ chạy trên production; lịch GitHub Actions chỉ chạy từ nhánh mặc định (main), mà main đang giữ bản mockup.
- **Quyết định:** điểm cuối `/api/cron/tick` có khoá `CRON_SECRET`; khi chưa có lịch ngoài, bootstrap và bảng điện tự gọi tick nếu lượt gần nhất đã cũ. Lịch GitHub ở `.github/workflows/bot-cron.yml` trên nhánh main: mỗi 30 phút gọi dev và uat. Mỗi nguồn có giờ chạy lần 1 (ngay sau giờ công bố) và lần 2 (đọc lại một lần), sửa ở Quản trị › Nguồn và bot; thị trường có nến trong ngày vẫn đọc liên tục từ lần 1 đến hết phiên.
- **Hệ quả:** dev và uat vẫn có số khi có người dùng; muốn đều đặn thì cần bật lịch ngoài (chờ victor duyệt).

### ADR-05 Dự báo chạy trong trình duyệt, chốt trên máy chủ
- **Quyết định:** sáu mô hình chạy trong Web Worker để phản hồi nhanh; bản chốt hằng tháng chạy cùng mã trên máy chủ và lưu vào `forecast_version`.

### ADR-06 Tham số không viết cứng
- **Quyết định:** giờ chốt phiên, chu kỳ bot, số năm dự báo, ngưỡng, lãi suất và lạm phát USD, chính sách mật khẩu lưu ở bảng `setting`, sửa ở Quản trị › Tham số hệ thống; năm, tháng, quý tính từ ngày dữ liệu.

### ADR-07 Modular monolith, Clean/Hexagonal, CQRS nhẹ
- **Bối cảnh:** mã cũ để SQL trong route, JavaScript thuần, hai tệp giao diện lớn; khó kiểm thử và khó giao cho nhiều người.
- **Quyết định:** chia 15 module, tầng domain/application/infrastructure/http, TypeScript strict + zod, giao diện theo từng màn với TanStack Query. Giữ một hàm Vercel và một CSDL.
- **Hệ quả:** hành vi và hiệu năng giữ nguyên (64 điểm API trả kết quả giống hệt bản cũ, 28 bước kiểm thử giao diện đạt); có kiểm thử use case riêng; tách dịch vụ sau này theo mục 6.
- **Số đo Server-Timing** (CSDL 37.141 dòng tỷ giá, trung vị 4 lượt, đo qua bộ xử lý API thật):

  | Điểm API | Trễ CSDL 220 ms/lượt: trước | sau | Trễ ~2 ms: trước | sau |
  |---|---|---|---|---|
  | Khởi động lạnh (migrate + auth/me) | 1,15 s | 1,14 s | 57 ms | 52 ms |
  | `auth/me` | 452 ms | 453 ms | 13 ms | 13 ms |
  | `bootstrap` | 1,14 s | 1,15 s | 60 ms | 61 ms |
  | `rates/today` | 1,115 s | 1,115 s | 22 ms | 22 ms |
  | `rates/history` | 1,235 s | 1,239 s | 180 ms | 152 ms |

  "Trước" là bản dev 4f8da17; khớp số đo bản gốc 757cf99 (rates/today 1,12 s, bootstrap 1,1 s, auth/me 445 ms). Số lượt tới CSDL của mỗi điểm không đổi.

## 10. Kiểm thử

| Lệnh | Nội dung |
|---|---|
| `npm run typecheck` | TypeScript strict cho backend và giao diện |
| `npm test` | 62 kiểm thử API và use case / module (zod, sự kiện, giao dịch, cảnh báo, nhập tay, dự báo, nguồn, lịch, xem không cần đăng nhập) trên PGlite |
| `npm run test:pg` | Cùng bộ kiểm thử trên PostgreSQL thật (CI) |
| `npm run e2e` | 28 bước giao diện bằng Playwright |

## 11. Bảo mật (rà soát theo OWASP Top 10)

| Hạng mục | Cách xử lý |
|---|---|
| Kiểm soát truy cập | Ma trận quyền ở `server/modules/identity/domain/user.ts`; mỗi route khai báo quyền; giao diện chỉ ẩn nút |
| Mật mã | scrypt có salt; mã phiên ngẫu nhiên 32 byte, chỉ lưu băm; cookie Secure trên HTTPS |
| Chèn mã | Mọi truy vấn dùng tham số; JSON truyền qua `$n::text::jsonb` |
| Thiết kế | Nhật ký bất biến bằng trigger; giữ ít nhất một Quản trị hoạt động |
| Cấu hình | Tiêu đề bảo mật trong `vercel.json`; bí mật chỉ ở biến môi trường |
| Thành phần | `npm audit --omit=dev`: 0 lỗ hổng (15/12/2026) |
| Xác thực | Khoá tài khoản sau N lần sai; đổi mật khẩu đăng xuất các phiên khác |
| Toàn vẹn | Chống CSRF bằng tiêu đề `x-requested-with`; SameSite=Lax |
| Ghi log | Đăng nhập, sửa số, cấu hình, xuất file đều ghi `audit_log` |
| SSRF | Bot chỉ gọi địa chỉ cố định trong mã, không nhận địa chỉ từ người dùng |
| Xem không đăng nhập | API riêng `public/*`, mặc định tắt (Tham số › `publicView.enabled`); chỉ trả tỷ giá niêm yết và tự do (ngày, mua, bán, trung bình) và tin tức, không có xuất file, không cờ nhập tay, nguồn, người nhập, cảnh báo, kế hoạch, dự báo, tham số nội bộ; giới hạn số lần đọc mỗi phút theo người xem (429); không lưu IP, chỉ băm IP kèm ngày; mở trang không kích hoạt bot |
