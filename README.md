# Timeline — 台灣 VTuber 直播時間軸

**繁體中文** | [English](README-en.md)

以 Threads 河道式呈現台灣 VTuber 的直播動態——**正在直播、預定開台、已完成直播、里程碑**匯流成一條可搜尋的時間軸，並可透過與 VODs 一致的大頭貼列單選個別 VTuber。設計語言沿用姊妹專案 **prism.oshi.tw** 的水晶玻璃質感（glassmorphism），支援深／淺色模式。

**線上網站：** <https://timeline.oshi.tw>

## 特色

- **河道式時間軸**：四種泳道（直播中／預定開台／已完成／里程碑）依時間匯流成單一河道
- **搜尋與篩選**：可即時搜尋 VTuber，依內容類型快速切換，並透過與 VODs 一致的大頭貼列單選個別 VTuber
- **永久歷史**：已完成直播與里程碑保存在 D1，前端依月份從 R2 封存按需載入，不會再隨近期視窗滾動消失
- **Twitch 事件紀錄**：接收開台、下播與標題／分類變更；經主播同意的紀錄可長期保留，不依賴 VOD
- **深／淺色模式**：淺色以淺藍、淺粉、白為主體；深色為對應色調
- **前端全靜態**：Next.js 靜態輸出，執行期不需伺服器
- **後端零常駐**：資料由 Cron 觸發的 Worker 週期性產生當前快照與月份封存

## 運作方式

系統分成互相獨立的兩半——一個負責「累積永久紀錄並發布快照／封存」的後端 Worker，一個負責「呈現」的靜態前端。兩者只透過 R2 上的公開 JSON 溝通。

```
YouTube（RSS + Data API v3）─┐
                            ├─►  streams-cache Worker ─►  D1 永久紀錄 ─► R2
twvtuber REST API ──────────┘         （Cron 觸發）                  ├─ snapshot.json
                                                                    └─ archive/{index,YYYY-MM}.json
                                                                              │
                                                      瀏覽器按需讀取（Next.js 靜態站）◄─┘
```

- **`worker/` — streams-cache 後端**（Cloudflare Workers）
  - **Heavy 全量刷新**（每日 4 次，`0/6/12/18` UTC）：從 data VOD directory 自動註冊新頻道（排除 hololive）→ 對每個頻道走 RSS 探索（0 API 配額）找出近期影片 → `videos.list` 取直播細節 → 從完整 [twvtuber](https://twvtuber.oshi.tw) 名冊回填出道、歷年週年與畢業里程碑 → 為一位 pending 新人回補完整直播史 → 發布資料。
  - **Light 直播檢查**（每 5 分）：更新直播中／即將開始的狀態，並從 RSS 接住剛建立的新直播。
  - 預定直播超過排程時間 6 小時仍未開播時，從快照與前端時間軸隱藏；D1 保留資料並持續檢查，改期或開播後自動恢復顯示。沒有有效排程時間的直播維持顯示。
  - 頻道、所有直播與里程碑永久存於 **D1**（`timeline-streams`）。私人／刪除影片以 tombstone 隱藏而不實體刪除；R2 同時提供輕量 `streams/v1/snapshot.json` 與 `streams/v1/archive/` 月份封存。
  - 另有 token 保護的手動觸發：`POST /refresh?mode=heavy|light`，以及單頻道 `mode=backfill&channel=UC...&dry=0`（帶 `X-Trigger-Token` 標頭），供除錯與 curator 修復用。
- **`web/` — 前端**（Next.js 16 靜態輸出，部署於 Cloudflare Pages）
  - 於瀏覽器端抓取當前快照與輕量封存索引。「全部」固定顯示直播／預定活動，以及按月份展開的已完成直播與里程碑，可由底部查看更早月份；切換歷史月份不會隱藏直播／預定活動。年月選擇器僅在「已完成」和「里程碑」顯示。
  - 重新整理會先還原瀏覽器快取，過期資料在背景重新驗證：快照有效 1 分鐘、索引與當月封存 5 分鐘、過去月份 1 小時；頁面每分鐘檢查更新。可先顯示的舊資料上限分別為快照 15 分鐘、索引 1 天、月份 7 天；更新失敗保留畫面並提供重試。快取最多 8 筆、約 4 MB，儲存空間不可用時改由網路載入。頁首與首頁連結直接包含於靜態 HTML。

## 技術棧

| | |
|---|---|
| **後端** | Cloudflare Workers · D1 · R2 · Cron Triggers · TypeScript 7 · [zod](https://zod.dev) · Vitest 4（`@cloudflare/vitest-pool-workers`）· Wrangler 4 |
| **前端** | Next.js 16（App Router，`output: 'export'`）· React 19 · TypeScript 7 · Tailwind CSS 4 · lucide-react · next/font（自架字型）· Vitest 4 + Testing Library + jsdom |

## 快速開始

需求：Node.js 24+（儲存庫的 `.nvmrc` 指定 24）、[Wrangler](https://developers.cloudflare.com/workers/wrangler/) 4、一組 [YouTube Data API v3](https://developers.google.com/youtube/v3) 金鑰、一個 Cloudflare 帳號。

前後端維持 Vitest 4，配合 `@cloudflare/vitest-pool-workers` 的相依要求。Worker 以限定於 Miniflare 的 override 固定使用 `sharp 0.35.4`，修補 [GHSA-rgj7-g3m4-5g8c](https://github.com/lovell/sharp/security/advisories/GHSA-rgj7-g3m4-5g8c)；待測試工具鏈不再帶入舊版 sharp 後即可移除。更新依賴時，兩個目錄都要執行 `npm audit`、`npm test` 與 `npm run typecheck`，並驗證前端靜態建置及 Worker 的 `wrangler deploy --dry-run`。

Tailwind 4 的主題與來源設定位於 `web/app/globals.css`，PostCSS 使用 `@tailwindcss/postcss`。支援的瀏覽器基準為 Safari 16.4+、Chrome 111+、Firefox 128+。

### 後端 Worker（`worker/`）

```bash
cd worker
npm install

# 本機密鑰：建立 worker/.dev.vars（此檔已被 .gitignore 排除）
#   YOUTUBE_API_KEY=你的金鑰
#   MANUAL_TRIGGER_TOKEN=自訂字串

# 套用資料庫結構到本機 D1
npm run db:migrate:local

# 灌入頻道種子。seed/seed.sql 已隨版控附上，直接套用即可（免 API 金鑰）：
wrangler d1 execute timeline-streams --local --file seed/seed.sql

npm run dev            # 本機開發（可用 --test-scheduled 觸發 cron）
npm test               # 跑測試
```

> **YouTube 金鑰務必用「HTTP 參照網址」限制**（`https://timeline.oshi.tw/*`），**不要用 IP 限制**——Worker 的邊緣節點 IP 不固定，IP 限制會導致 `403 API_KEY_IP_ADDRESS_BLOCKED`。Worker 會自動送出 `Referer: https://timeline.oshi.tw/`（由 `YT_REFERER` 變數設定）。

部署到 Cloudflare：

```bash
# 建立自己的資源，並把 id 填回 wrangler.jsonc（database_id）與 bucket_name
wrangler d1 create timeline-streams

# 設定遠端密鑰
wrangler secret put YOUTUBE_API_KEY
wrangler secret put MANUAL_TRIGGER_TOKEN

npm run db:migrate:remote
wrangler d1 execute timeline-streams --remote --file seed/seed.sql
npm run deploy
```

### 啟用 Twitch

使用 [Helix](https://dev.twitch.tv/docs/api/reference/) 與 [EventSub webhook](https://dev.twitch.tv/docs/eventsub/handling-webhook-events/)，不依賴待機室、排程或 VOD。第一版使用應用程式 client credentials，不建置主播 OAuth 頁面。

1. 建立 Twitch Developer 應用程式，取得 Client ID / Client Secret。
2. 套用所有 migration（含 `0004_twitch.sql`）。先發布支援 Twitch 的前端，再啟用 Worker，因為 Twitch 歷史的 `url` 為 `null`。
3. 設定下列 Worker secrets；本機可參考 [`worker/.dev.vars.example`](worker/.dev.vars.example)。`TWITCH_WEBHOOK_SECRET` 使用隨機的 10–100 個 ASCII 字元，callback 必須是公開 HTTPS、port 443 的 Worker `/twitch/eventsub`，**不是 R2 資料網域**。

   ```bash
   wrangler secret put TWITCH_CLIENT_ID
   wrangler secret put TWITCH_CLIENT_SECRET
   wrangler secret put TWITCH_WEBHOOK_SECRET
   wrangler secret put TWITCH_WEBHOOK_URL
   ```

4. 部署 Worker 後執行一次已驗證的 `POST /refresh?mode=heavy`，或等待下次 heavy cron：從已追蹤頻道的 Prism `socialLinks.twitch` 與 twvtuber `twitch_id` 找出候選帳號，經 Helix 驗證成數字 ID 後訂閱 `stream.online` v1、`stream.offline` v1、`channel.update` v2。來源衝突、重複綁定或失效帳號不會自動追蹤。
5. 用 `GET /twitch/accounts`（`X-Trigger-Token`）檢查映射狀態、數字 ID 與歷史同意時間。`POST /twitch/refresh` 可單獨補抓 Twitch 狀態及修復訂閱；初次帳號探索仍由 heavy refresh 執行。

已獲同意的 30 個候選帳號明列於 [`worker/seed/twitch-consents.json`](worker/seed/twitch-consents.json)，以 2026-10-01 操作者確認為依據；這不代表已完成 Twitch API 實際驗證。新增帳號不會自動繼承長期保存同意。管理者可用 `POST /twitch/history` 與 `X-Trigger-Token` 記錄 `{ "userId": "數字ID", "granted": true, "evidence": "同意依據" }`；`granted: false` 會停止追蹤、刪除該帳號的直播紀錄並重寫公開封存。既有 CDN／瀏覽器快取仍需等待失效；若要求立即撤下，另需清除 CDN 快取。重新授權不會把先前未授權資料轉成永久歷史。

同意設定端點只有在更新後的快照與封存都完成發布後才會回傳成功。若發布鎖持續忙碌或 R2 寫入失敗，會回傳 `503`、`Retry-After: 5` 與 `{ "ok": false, "permissionSaved": true, "publicationPending": true }`：同意設定已儲存，但公開資料尚未確認更新。可重送相同請求；D1 也會保留待發布標記，由每五分鐘排程優先重試，不依賴 Twitch／YouTube API 成功。

通知先驗證 HMAC 與時間，再寫入 D1 inbox 去重；背景處理失敗由每 5 分鐘 cron 重試並以 Get Streams 補漏。訂閱每小時對帳，heavy refresh 會提前對帳。原始事件僅保留 24 小時；未同意帳號只顯示限時直播狀態，不進歷史封存。未設定 Client ID / Secret 時不呼叫 Twitch API，YouTube 維持原流程。

紀錄保存開台時間、首次**觀測到**的標題／分類與後續變更；歷史卡片顯示首次觀測值。下播通知沒有精確結束時間，故使用通知／輪詢觀測時間作為 `estimatedEnd`。未啟用前的歷史無法回補；漏掉通知且在兩次輪詢之間結束的短直播可能無法發現，來不及取得標題時保留空值，不編造開台標題。變更明細留在 D1，第一版不提供前端變更列表。

前端延用原 canonical channel ID 和人物篩選。Twitch 直播卡片連到頻道；結束後標示「直播紀錄 · 無重播」，不生成假的影片網址。`videoId` 使用 `twitch:<streamId>`，並附 `platform`、`platformStreamId`、`categoryName`、`initialTitle`、`initialCategoryName`、`channelUrl`、`estimatedEnd`；限時狀態另附 `expiresAt`。YouTube 欄位保持原樣。

無需金鑰的示範預覽（全是假資料）：在 `web/` 執行 `NEXT_PUBLIC_SNAPSHOT_URL=/twitch-sample/snapshot.json npm run dev`。

### 直播回顧

Worker 為每位 VTuber 產生每月與每年的直播回顧，發布到 R2。

1. 先套用所有 migration（含 `0005_recap.sql`，即 `npm run db:migrate:remote`），再執行 `npm run deploy`。部署不會套用 migration；少了 `recap_dirty` 資料表，每次撤回 Twitch 同意都會失敗。
2. 每日排程在台北時間 04:40（`40 20 * * *` UTC）執行。期間結束 72 小時後，先向 YouTube 重新確認該期間的影片，再凍結。凍結後，排程只會為撤回 Twitch 同意的頻道重算；提前公開的年度，從公開到凍結前也一樣。
3. 2026-10 至 2026-12 的月份與每一年都要手動發布；2027-01 起的月份在凍結時自動發布。自動發布失敗會記錄期間與補救方式，該月維持凍結、未發布，用 `POST /recap/publish?period=…` 補發。

管理端點都要帶 `X-Trigger-Token`，`period` 為 `YYYY` 或 `YYYY-MM`：

```text
POST /recap/run                              立即執行每日排程
POST /recap/recompute?period=…[&recheck=1]   重算一個期間；recheck=1 先重新確認影片，未完成時回 202，重送可接續
POST /recap/publish?period=…                 發布已凍結的期間；年度可在凍結前先發布算到某月底的版本，該月須已凍結
POST /recap/unpublish?period=…               從 R2 撤下期間
GET  /recap/result?period=…[&channel=…]      查看已存的結果（移除隱藏卡片），不論是否發布
POST /recap/prefs                            設定頻道的暫緩公開、退出與隱藏卡片
```

`POST /recap/prefs` 的內容為 `{ "channelId": "UC…", "hold": true, "optOut": false, "hiddenCards": ["calendar"] }`：三項設定至少給一項，未給的維持原值；`hiddenCards: []` 會恢復所有卡片。

- 撤下、暫緩、退出或隱藏卡片後，CDN／瀏覽器快取最多要 5 分鐘才會更新。
- 退出後再加入，已凍結的期間，以及提前公開的年度，不會自動恢復，需逐一 `POST /recap/recompute?period=…`。
- 重算已發布的期間會重新發布，並納入凍結後（提前公開的年度則是公開後）才加入的頻道。
- 提前公開的年度凍結時，D1 會換成整年的資料，公開的仍是算到截止日的版本，直到重新發布。在這之間，暫緩、退出、隱藏卡片、撤回 Twitch 同意或發布其他期間，都會依 D1 重寫 index，列出整年的日期和公開後才加入的頻道。凍結後請盡快做完上線檢查並重新發布年度，期間不要改設定，其他期間等年度發布後再發布。
- 修改 [`worker/seed/recap-overrides.json`](worker/seed/recap-overrides.json) 後需重新部署，再重算受影響的期間。

### 前端 Web（`web/`）

```bash
cd web
npm install
npm run dev            # http://localhost:3000（用內建的 public/streams-sample.json 當資料）
npm run build          # 靜態輸出到 out/
npm test
```

部署到 **Cloudflare Pages**：build 指令 `npm run build`、輸出目錄 `out/`。資料來源以 `NEXT_PUBLIC_SNAPSHOT_URL` 指定，未設定時預設回退到 `https://data.oshi.tw/streams/v1/snapshot.json`（見 [`web/.env.example`](web/.env.example)）。提供快照的主機必須送出 `Access-Control-Allow-Origin`，因為瀏覽器是跨來源抓取的。

`npm run build` 會先下載已發布的直播回顧：快照網址旁 `recap/` 目錄裡的 `index.json`，以及索引列出的每個年度的各頻道文件，用來產生回顧頁的標題、分享預覽圖與首頁橫幅。索引回 404 代表還沒有發布任何回顧，build 改用通用預覽圖，照常完成；索引以其他方式失敗（連不上、非 404 的錯誤、格式不符）則 build 會停下來，不會悄悄做出一整套通用預覽。個別文件的回應若不是 OK（例如頻道在索引寫好之後被撤下），只會在輸出中記一筆並略過，該頁改用通用預覽圖；請求完全沒有得到回應（索引或文件都一樣）則 build 會停下來。

這個下載步驟（[`web/scripts/recap-build-data.mjs`](web/scripts/recap-build-data.mjs)）讀的是執行 `npm run build` 的行程環境變數，**不會讀 `.env.local`**，而且只看 `NEXT_PUBLIC_SNAPSHOT_URL`：未設定時用上面的預設網址；設成相對路徑（如 `.env.example` 的 `/streams-sample.json`）時沒有地方可以下載，build 會寫入空的索引。要在本機建出含回顧的版本，把變數寫在指令前：`NEXT_PUBLIC_SNAPSHOT_URL=https://… npm run build`。`next build` 本身仍會讀 `.env.local`；兩邊的值不同時，瀏覽器抓的快照和 build 時下載的回顧會來自不同的地方。

接著 build 會裁出時間軸用的字型（[`web/scripts/timeline-font.mjs`](web/scripts/timeline-font.mjs)，接在下載回顧之後、`next build` 之前）：向 Google Fonts 要一份裁成只含時間軸所需字元的 Huninn（字型子集），也就是可印的 ASCII、時間軸程式碼裡出現的字，加上 VTuber 與團體的名字（取自回顧索引、快照和別名名冊），存成 `web/public/fonts/timeline-huninn-<雜湊>.woff2`，並把檔名記在 `web/.recap-data/timeline-font.json`，頁面再依它預載並套用這個字型。直播標題和 Twitch 分類是資料，不在子集裡，仍用系統字型。這一步**不會讓 build 失敗**：連不上 Google Fonts、回應不是 woff2，或檔案寫不進去，build 都照常完成，舊的子集檔會被清掉，時間軸改用系統字型，原因印在 build 的輸出裡。要確認這次 build 帶的是哪一種字型，看輸出裡 `timeline font:` 開頭的那一行（`timeline font: N characters, X KB` 代表有子集，結尾是 `the timeline falls back to the system fonts` 代表沒有），或看 `web/out/index.html` 有沒有預載 `/fonts/timeline-huninn-*.woff2`。

## 分享篩選與 VTuber 別名

網址會保存搜尋、團體、VTuber、內容類型與歷史月份；重新整理和瀏覽器上一頁／下一頁會還原相同條件。例如：

```text
/?channel=UCjv4bfP_67WLuPheS-Z8Ekg&type=upcoming
/v/mizuki?type=upcoming
/v/mizuki?type=recent&month=2026-08
/?group=ungrouped&type=live
```

前兩個網址等價：`/v/mizuki` 是 channel ID 的固定別名，兩者共用 timeline。參數如下：

| 參數 | 值 |
|---|---|
| `channel` | YouTube channel ID；有 `/v/[slug]` 時以路徑指定的頻道為準 |
| `group` | 完整團體名稱；`ungrouped` 代表個人勢 |
| `type` | `live`、`upcoming`、`recent`（已完成）、`milestone`；省略為全部 |
| `q` | 搜尋名稱或 handle，與其他條件取交集 |
| `month` | 台北時區的 `YYYY-MM`，適用於全部、`recent`／`milestone` 的歷史瀏覽；省略時選最新有資料的月份 |

「分享目前篩選」會複製完整條件，歷史模式包含實際顯示的月份；「分享這位 VTuber」只保留人物識別。有別名時優先分享 slug，其他頻道仍可用 channel ID 分享。資料會持續更新，連結不會凍結當下直播狀態。不存在的頻道或指定月份會顯示說明，不會靜默改成其他結果。

「全部」的 `month` 只指定歷史紀錄的月份，直播、預定直播與未來里程碑仍顯示最新資料。類型上的數字是所有月份的總筆數；月份導覽另列當月筆數，歷史卡片會直接展開。

固定別名與預覽資料存放在 [`web/data/channel-aliases.json`](web/data/channel-aliases.json)，格式為 `channelId → { slug, aliases, name, avatar }`。初始資料取自 2026-09-19 公開名冊；`name`／`avatar` 用於靜態分享預覽，頁面內容仍讀取最新快照。Slug 區分大小寫，初始 slug 採小寫；中文 alias 由 URL 編碼處理。

新頻道的主要 slug 用小寫的 YouTube handle（去掉 @；handle 開頭是中文的，只取後面的英數字，完整的 handle 另外當別名）；快照裡沒有 handle 時用 prism 的 slug。已經發布的主要 slug 不改。每個頻道的別名都包含 YouTube channel ID、小寫的 handle 和 prism 的 slug，和主要 slug 相同的不重複列。

- 新增別名：加入該頻道的資料並重新 build／部署；完成前可使用 `?channel=...`。
- 更改主要 slug：把原本的 slug 留在 `aliases`，維持舊網址；別名不可重複使用於另一個頻道。
- 更新預覽：修改 `name`／`avatar` 後重新部署；社群平台可能繼續使用自己的預覽快取。

`generateStaticParams` 會產生所有主要 slug 與 aliases 的 HTML；每個入口都包含專屬 Open Graph／Twitter metadata，canonical 指向主要 slug。未知 slug 回傳 404。部署仍使用 `out/`，不需要新增執行期 API；直播資料刷新也不需要重建頁面。

`npm run build` 會逐頁驗證匯出的 alias HTML 與分享 metadata，避免把預先產生的 404 當成成功頁面部署；回顧頁和它們的預覽圖也一併驗證。

## 資料契約（v1.0.0）

當前狀態使用輕量快照（欄位定義見 [`worker/src/types.ts`](worker/src/types.ts) 的 `Snapshot`）：

```jsonc
{
  "version": "1.0.0",
  "generated_at": "ISO 時間",
  "heavy_refreshed_at": "ISO 時間",
  "channels": { "<channelId>": { "name", "handle", "avatar", "group", "nationality", "youtube_subs", "twvtuber_id" } },
  "groups": ["團體名稱", ...],
  "live":      [ /* SnapshotStream */ ],
  "upcoming":  [ /* SnapshotStream */ ],
  "recent":    [ /* SnapshotStream */ ],
  "milestones":[ { "channelId", "type": "debut|anniversary|graduate", "date" } ]
}
```

`SnapshotStream` 的時間欄位（`actualStart` / `scheduledStart` / `actualEnd` / `concurrentViewers`）為選填，值為 null 時直接省略。

永久歷史另由 `streams/v1/archive/index.json` 列出每月筆數；帶有 `facets: "channel"` 的索引也在每月 `by_channel` 提供逐頻道的直播／里程碑筆數，讓前端篩選後的類型、年份與月份統計保持一致。各月 `streams/v1/archive/YYYY-MM.json` 包含該月的 `channels`、已完成 `streams` 與 `milestones`，只在使用者切換到歷史類型時按需載入。

直播回顧由 `streams/v1/recap/index.json` 列出已發布的期間與各期間公開的頻道；各頻道的回顧位於 `streams/v1/recap/<period>/channels/<channelId>.json`，`<period>` 為 `YYYY` 或 `YYYY-MM`。欄位定義見 [`worker/src/recap/types.ts`](worker/src/recap/types.ts) 的 `RecapIndex` 與 `RecapDocument`。

## 專案結構

```
worker/                 # Cloudflare Worker — streams-cache 後端
  src/                  # refresh · onboarding · backfill · archive · YouTube/twvtuber/data adapters · D1/R2
  migrations/           # D1 結構與永久歷史 migration
  seed/                 # channels.json（初始頻道）+ seed.sql
  scripts/              # build-seed（名冊→channels.json）· import-seed（channels.json→seed.sql）
  test/                 # Vitest（workers pool）
  wrangler.jsonc
web/                    # Next.js 靜態輸出前端 — 部署於 Pages
  app/                  # App Router：page.tsx · layout · components/ · globals.css
  lib/                  # 快照抓取 · 篩選 · 河道分組 · 時間格式 · 型別
  public/               # streams-sample.json（開發用假資料）
  test/                 # Vitest + Testing Library
```

## 新增／更新頻道

正式環境以 `data.oshi.tw/vod/v1/manifest.json` 指向的 VOD directory 作為頻道名單來源。每次 heavy refresh 會：

1. 將 directory 中尚未追蹤、且不屬於 hololive 的 YouTube 頻道寫入 D1。
2. 建立持久化 onboarding job；同一輪最多處理一位，掃描 uploads playlist 並只保存直播／首播。
3. 成功後標記完成，不再重複掃描；失敗會在下一輪 heavy 自動重試。
4. 將回補到的舊月份一併發布至 R2 archive。

完整 uploads playlist 上限為 10,000 部影片；若碰到上限會標記為 `truncated`，留待 curator 人工處理。私人、已刪除或已不在 playlist 的影片無法由 YouTube API 復原。既有頻道在導入 migration 時標為 `legacy`，不會因部署新版而一次重掃全部歷史。

頻道種子 [`worker/seed/channels.json`](worker/seed/channels.json) 保留作為空資料庫的 bootstrap／手動備援。有兩種維護方式：

1. **手動**：直接編輯 `channels.json`（`{ channelId, handle }`）。
2. **從 prism 名冊重建**：`YOUTUBE_API_KEY=... npm run build:seed`——解析 prism registry 的 YouTube 連結為 channel id 並自動去除 hololive。

接著重建 SQL 並套用到 D1：

```bash
npm run import:seed    # channels.json → seed/seed.sql（idempotent INSERT）
wrangler d1 execute timeline-streams --remote --file seed/seed.sql
```

套用 seed 後，頻道會在下一次 heavy refresh 補齊 metadata；只要該頻道也存在 VOD directory 且尚無 onboarding 狀態，就會排入一次性歷史回補。

## 資料來源與致謝

- VTuber 名冊、所屬團體、里程碑資料來自 **[twvtuber](https://twvtuber.oshi.tw)**，其資料源自 **[TaiwanVtuberData](https://github.com/TaiwanVtuberData/TaiwanVTuberTrackingDataJson)**。
- 直播中／預定／近期的實況 metadata 來自 **YouTube Data API v3**（RSS 探索 + `videos.list`）。
- 設計語言取材自 **prism.oshi.tw** 的水晶玻璃質感。

## 授權

以 [Apache License 2.0](LICENSE) 授權。Copyright © 2026 hydai。
