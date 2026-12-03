# Landing 改版：indie 質感、文風對齊、隱私區塊 — 設計文件

**狀態：** 設計待確認，尚未動任何程式碼
**日期：** 2026-12-03
**相關：** `components/landing/*`、`messages/{en,zh-TW,zh-CN}.json`、
`app/[locale]/globals.css`、`docs/superpowers/specs/2026-11-25-application-tracking-outcomes-design.md`

---

## 意圖

Ruby 的要求有四件事，優先序是他自己定的：

1. landing 往 indie 方向改，目標是**讓台灣人願意相信這個站**。
2. 中文文案對齊他自己的文風（參考 `@ruby.0322` 的 Threads）。
3. 加一個隱私區塊，承諾和說明都要更具體。
4. **但隱私不比功能重要**——溝通功能與優勢仍然排在前面。

### 診斷：問題不在配色

實際看過線上 zh-TW 版之後，現有的視覺系統沒有「太 SaaS」的問題：
`--paper #f6f1e8` 配 `--clay #a35c3a`、標題走 Noto Serif CJK TC，本來就不是
SaaS 藍。讓它讀起來像 AI 生成的是三件事：

1. **版型本身**：kicker ＋ 玻璃徽章 ＋ 大標語 ＋ 三個 CTA ＋ 右側產品圖 ＋
   底下一整面 logo 牆，就是那個模板。
2. **`.landing-kicker` 的 `letter-spacing: .18em` 與 `text-transform: uppercase`。**
   CJK 沒有大寫，`uppercase` 對中文是空操作；實際殘留的效果只剩下把
   「為拚頂尖公司的工程師而做」撐開成企業標籤。
3. **hero 副標的「從…到…再到…，Offerfy 全程都在。」** 這個三段式串接是 LLM
   中文的典型句型，和 features 的 `「忠實、個人化且出色的 AI 決策」`（三形容詞
   疊加）是同一類。

### 公司牆的誤讀，是這次最值得修的一條

`CompanyWall` 的文案沒有錯（標題就是「現在有缺」），但 95 顆有框藥丸鋪滿三排的
**視覺語言**第一眼就是「這些是我們的客戶／合作夥伴」。一個台灣讀者看到沒聽過的
求職站掛著 Stripe、OpenAI、Microsoft，直覺是「真的假的」。它想借的信任借不到，
反而會賠掉——而這正是本次改版要解決的那個東西。

Ruby 已指定**藥丸樣式不動**，所以這條只能靠文案拆。

### 既有文案有一半已經到位

不要整頁重寫。這些是 Ruby 自己的聲音，保留：

- `landing.features.digestBody`：「配不到就留空。」
- `landing.cta.headline`：「現在這些全部免費。\n以後會不會，我們不敢保證。」
- `landing.faq.items[1].a`：「沒有一個字是你沒看過就進 PDF 的。」

---

## Goals

1. zh-TW landing 文案對齊 Ruby 文風（規則見〈文風規則〉一節），但只改讀起來像
   AI 的句子，不動已經到位的。
2. 新增隱私區塊，位置在 FAQ 之前；承諾具體、可驗證，且**包含兩條對自己不利的
   事實**。
3. hero 副標換成 Ruby 指定的 slogan，並改寫 FAQ 第五題讓它撐得住。
4. 拆掉公司牆的「這些是我們的客戶」誤讀——只動說明文字。
5. 拿掉 CJK 上的 SaaS 模板記號（kicker 字距）。
6. 三個 locale 的 message key 保持同步。

## Non-goals

- **不改版面骨架。** 區塊順序維持 Hero → CompanyWall → Demo → Features →
  （新）Privacy → Faq → FinalCta。B 案（換開場、公司牆後移）與 C 案（整頁長文）
  都已否決。
- **公司牆藥丸樣式不動**（`.landing-chip` 完全不碰）。
- 不改 `/terms`、`/privacy` 兩個法律頁，也不改 `legal.*` 任何字串。
- 不實作 auto-apply。
- en / zh-CN 不套台灣口語。
- 不碰 `Demo.tsx`、`Features.tsx`、`FeatureShot`、`feature-art.tsx` 的結構與插圖。

## Anti-goals（技術上做完了，但算失敗）

- 功能與優勢被隱私承諾稀釋——Ruby 明說隱私不比功能重要。
- 已核可的文案被重寫。（2026-12-02 的教訓：把一個窄回饋當成全站授權，連續三輪
  把核可過的東西改壞。見 memory `offerfy-copy-voice-is-indie-blunt`。）
- landing 出現產品做不到的承諾。整頁在拚信任，一個當場可驗證的假承諾傷得最重。
- zh-TW 下版面擠爆或按鈕換行。CJK 比拉丁寬約 1.5 倍，English 是簡單情況。

## 限制（來自既有程式與既有決定）

| 限制 | 來源 |
|---|---|
| 雇主數必須 live read，不可寫死 | `Features.tsx` docstring：曾寫死 91，一天內就錯了 |
| 不可執行 prettier；手工斷行約 90 欄 | memory `never-run-prettier-on-this-repo` |
| 新 CSS 要注意 unlayered `globals.css` 會贏過 Tailwind utility | memory `tailwind-loses-to-unlayered-globals-css` |
| 持有標籤的控制項不可給固定 `w-`，用 `min-w-` ＋ `whitespace-nowrap` | memory `design-and-verify-in-zh-tw-not-english` |
| 三個 locale 的 JSON key 必須完全一致，否則 next-intl 在缺鍵的 locale 直接炸 | 既有慣例 |
| JSON 合併時陣列內的修改會被整個吃掉 | memory `json-message-merges-drop-modified-values`（FAQ `items` 是陣列，**高風險**） |
| landing 的 `/en` 是 ISR，部署後可能被舊 process 寫回舊版 | memory `isr-prerender-poisoned-during-next-swap` |
| 部署吃的是共用工作樹，不是你的 commit | memory `deploy-ships-the-working-tree` |

---

## 方案

### A（採用）— 骨架不動，只換手感，加一塊隱私

區塊順序完全不變，只在 FAQ 前插入 Privacy。其餘改動是字距、分量、文案。

**取捨：** 改動面最小、風險最低、保住所有已核可的東西；代價是「太像 AI 寫的
SaaS」這個感覺只會好一半，因為它有一部分來自版型本身。Ruby 選了這個，並說
「先 A」——B 留給之後。

### B（否決於這一版）— 換開場，公司牆後移

hero 第一螢幕改成一段人話，95 顆 logo 移到 Features 之後。能根治公司牆的誤讀，
但第一螢幕少了產品畫面，整個要靠文字撐住，寫壞了比現在更糟。Ruby 選 A 時說
「先 A」，所以這個方向保留，不是永久否決。

### C（否決）— 整頁寫成一篇長文

最 indie，整頁就是 Ruby 的文風本身。但功能與優勢會被敘述稀釋，掃讀的人抓不到
「它到底做什麼」——與 Goal「功能排在承諾前面」直接衝突。

---

## 要改什麼

### 1. Hero（`components/landing/Hero.tsx`、`landing.hero.*`）

| key | 現在 | 改後 |
|---|---|---|
| `kicker` | 為拚頂尖公司的工程師而做 | 專為在科技業奮鬥的你而做 |
| `headline` | 拿下夢幻工作 | **不動**（Ruby 明示維持舊的） |
| `sub` | 從找到來自 Stripe、OpenAI、NVIDIA 等 80 多家頂尖公司的合適職缺，到改出一份令雇主信服的履歷，再到投遞與面試進度，Offerfy 全程都在。 | 量身推薦職缺、一鍵客製、連結你的 Claude 自動投遞 |
| CTA 三顆 | — | **不動** |

副標從 60 字降到 22 字，順帶移除寫死的「80 多家」——那個數字本來就和
`fetchJobEmployerCount()` 讀到的值不同步。

**結構上唯一的一個小動作：** `landing-badge`（OpenAI for Startups）從 `.landing-eyebrow`
那一行移到 CTA 底下。**樣式完全不變**——還是那顆玻璃藥丸，`.landing-badge` 的 60 行
漸層 CSS 一個字都不改，只是在 `Hero.tsx` 裡換個位置。徽章與它的連結保留（它連到
`/blog/openai-for-startups`，是可查證的憑證，不是貼紙）。

（草稿原本寫「改成一行低調小字」又寫「玻璃 CSS 不刪」，這兩句互相矛盾：變成純文字
就會讓那 60 行成為死碼，而 `.landing-badge` 全站只有 `Hero.tsx:22` 一個使用者。
改成「只搬位置、不改樣式」，矛盾消失，死碼也不會出現。）

`.landing-eyebrow` 搬走徽章後只剩 kicker 一個子元素。它是 `display:flex` ＋
`flex-wrap`，單子元素下行為正確，不需要刪——但如果 Ruby 否決這個搬移，整個改動就
是「不動」，kicker 的 CSS 改動不依賴它，可以獨立成立。

**這是 A 案裡唯一碰到 hero 結構的改動，Ruby 可否決。**

### 2. 公司牆說明（`landing.companies.note`）

```
現在：精選 {count} 家大家都在關注的頂尖雇主
改後：我們每天讀這些公司的徵才頁，{count} 家現在有缺。
```

`{count}` 仍由 `fetchJobEmployerCount()` live 供給，fallback 仍是 `EMPLOYER_COUNT`。
`.landing-chip`、`wallRows`、`chipHref` 一行都不碰。

**為什麼不是「這 {count} 家現在有缺」（草稿原本的寫法）：牆上的集合和 `{count}`
不是同一個集合。** `companies.ts` 的 `WALL_ITEMS` 是整份目錄，`fetchJobEmployerCount()`
數的是「現在有開缺的雇主」，而 `EMPLOYER_COUNT` 又是第三個意思（收錄的職缺板
數量）。`CompanyWall.tsx` 的 `chipHref` 存在的理由就是有些 chip 現在沒有缺（它的
註解寫「今天是 95 顆裡的一顆（Eventbrite）」）。所以「這 {count} 家現在有缺」對
至少一顆看得見的 chip 是假的，點一下就被抓到。

改後的句子把兩件事分開講：牆＝我們讀的徵才頁（對整個 `WALL_ITEMS` 為真），
`{count}`＝其中現在有缺的家數（對 live 值為真）。

**也不寫「我們不認識他們」。** 同一個畫面上就掛著 OpenAI for Startups 徽章，而
OpenAI 也在牆上。

**而且用肯定句講機制，不要用「這不是合作名單」這種否認句。** 中間那版寫過
「這不是合作名單，是我們每天讀的徵才頁」，否認一個讀者還沒說出口的指控，跟被砍掉
的隱私 intro 是同一個毛病。直接講我們做什麼——「我們每天讀這些公司的徵才頁」——
誤讀自己就散了，不需要先否認它。

### 3. 新增 `components/landing/Privacy.tsx`

插在 `<Features />` 與 `<Faq />` 之間。純靜態，無 state，無 fetch，Server Component。
新 message namespace `landing.privacy`。

**zh-TW 文案（全部可在 `legal.privacy` 找到對應出處）：**

- kicker：隱私
- title：我們拿你的履歷做什麼
- **沒有 intro 段落。** 標題下面直接是六條。完整政策的連結放在最後，一行純連結。

> **不准寫評論文案自己的句子。** 草稿原本在標題下放了「從隱私權政策抄出來的，
> 不是行銷。整份在這裡。」Ruby 當場砍掉：「言之無物 空說屁話」。那句話沒有講任何
> 產品的事，它講的是這段文字的出處和姿態，而宣告自己不是行銷本身就是行銷。
> 這是站規，不是這一段的特例——見 memory `offerfy-no-meta-copy-on-the-site`。
> 刪掉就好，不要換一句比較好的同類句子。

六條承諾（`promises`，物件陣列 `{ lead, rest }`）：

| lead | rest | 出處 |
|---|---|---|
| 「開放媒合」預設關閉。 | 你沒自己打開，履歷不會出去。 | 人才推介段：「此功能預設關閉」 |
| 給雇主的那份沒有聯絡方式。 | 想找你，我們幫你轉。 | 「絕不包含你的電子郵件、電話或連結」 |
| 被誰看過，你查得到。 | 次數在設定裡，是誰、什麼時候在個人檔案頁。 | 「我們都會記錄是誰讀取」 |
| 配對分數只有你看得到。 | 雇主永遠收不到。 | 「只會顯示給你，雇主永遠不會收到」 |
| 我們不會代你投遞。 | 只在你點出去那刻記一筆。 | 服務條款：「我們不會代你投遞」 |
| 不賣個人資料。 | 沒有這條生意。 | 「我們不出售個人資料」 |

腳註（`analytics`）之外沒有別的內容。六條之後直接收尾。

> **不要加「不好看的事實」那一段。** 草稿曾在六條之後加一塊自曝缺點的區塊（履歷
> 會送給語言模型、刪帳號要寄信），論點是「肯講第七條才會被信任」。Ruby 整段砍掉：
> 「這整段都不是我會說的話 完全是自砸招牌」。landing 是產品講自己做什麼的唯一
> 機會，列自己的缺點等於拿那個版位告訴第一次來的人為什麼要走。這些事實在隱私權
> 政策和服務條款裡都寫得完整，那才是它們的位置。見 memory
> `offerfy-no-meta-copy-on-the-site`。
>
> GA 那一行留著，它是另一類：陳述事實並以保證收尾（「履歷內容不會」），不是自曝
> 缺點。

腳註（`analytics`）：
網站有裝 GA，你開了哪些頁和 IP 會傳給 Google，履歷內容不會。

**這兩條不利事實是整個區塊的重點，不是附註。** 六條漂亮承諾任何網站都寫得出來，
所以它們本身不產生信任；會產生信任的是肯寫第七條。這也正是 Ruby 自己賣二手
Meta Quest 那篇貼文的寫法——先講它躺在角落積灰塵。

刪帳號那條所描述的缺口是真的（`legal.privacy` 保存期間段：「目前沒有應用程式內的
帳號或資料刪除功能」）。**它一旦被實作，這行字就要同步刪掉**，和 `Faq.tsx`
docstring 講的是同一種取捨。

### 4. FAQ 第五題（`landing.faq.items[4]`）

這題是讓 hero slogan 的「自動投遞」站得住的東西，兩者必須同批改。

```
現在：不會。投遞一定是在雇主自己的系統上完成。我們做的是在你點出去的那一刻記
      一筆，然後幫你盯有沒有人回。

改後：我們不會。投遞一定在雇主自己的系統上完成，我們只在你點出去的那一刻記一
      筆。但你可以把 Offerfy 接到你自己的 Claude：職缺內容、客製好的履歷、PDF
      連結，它都拿得到。要不要讓它把表單填完送出，是你和你的 agent 之間的事，
      不經過我們。
```

**接法要有路可走。** 「連結你的 Claude」是整頁最大膽的新主張，而 `/mcp` 設定頁
早就存在（`app/[locale]/mcp/page.tsx`，nav 也有入口）。但 hero 副標是一句 slogan，
在那裡加連結等於第二個 hero 結構改動（本案只允許一個），所以**連結放在 FAQ 第五題
的「接到你自己的 Claude」上**，用 `t.rich` ＋ `<link>` placeholder，三個 locale 同步。
`Faq.tsx` 目前是 `<p>{item.a}</p>` 純文字，需要改成 rich text 渲染——這是本案對
`Faq.tsx` 唯一的結構改動。

**這句話有東西撐著：** `search_jobs` / `read_job` 給職缺內容，`create_tailor` 客製，
`export_resume` 回一個十分鐘有效的**完整** PDF URL——commit `b0360f2` 就是為了
「an agent filling in an application form」拿到相對路徑抓不到檔案而修的。MCP 的
14 個工具沒有任何一個會送出表單，所以「我們不會」仍然是真話。

### 5. CSS（`app/[locale]/globals.css`）

```css
/* 基礎規則不動，英文維持現狀。 */
.landing-kicker { /* letter-spacing: .18em; text-transform: uppercase; 保留 */ }

/* 只有中文拿掉。layout.tsx:61 有 <html lang={locale}>，所以 :lang() 選得到。 */
:lang(zh-Hant) .landing-kicker,
:lang(zh-Hans) .landing-kicker {
  letter-spacing: 0.01em;
  text-transform: none;
  font-size: 0.78rem;
}
:lang(zh-Hant) .landing-kicker-mark,
:lang(zh-Hans) .landing-kicker-mark { /* 6×6 方塊 → 14×1.5 短橫線 */ }
```

**為什麼要 scope（草稿漏了這件事）：`.landing-kicker` 不只在 hero。** 它用在
`Hero.tsx:16`、`Features.tsx:116`（四列各一次）和 `FinalCta.tsx:25`，總共六處，而且
每個 locale 都吃。無條件改規則等於順手重設計了已經上線、已經核可的英文版六個地方，
同時也違反 Non-goals 的「不碰 `Features.tsx`」。

診斷本身就是 CJK 專屬的（「CJK 沒有大寫」），所以 scope 到中文既正確又把改動範圍收到
最小。英文的 kicker 維持原樣，不需要重新驗證。

新增 `.landing-privacy*` 一組規則，沿用既有 token（`--sheet`、`--rule`），不新增
顏色變數。

**大面板補圓角（Ruby 看 mockup 時主動指名喜歡）。** `.landing-demo-frame`、
`.landing-feature-figure`、`.landing-cta-block` 現在都只有 `border` 而沒有
`border-radius`，可是框裡的 `.landing-feature-shot` 是 `0.625rem`——目前是圓角圖片
裝在方角框裡。三個外框補上同一個 `0.625rem`，新的隱私卡片也用它。**不新增數值**，
就是系統裡已經有的那個。

### 5b. 兩句功能文案刪除（Ruby 指定）

- `features.ingestBody`：刪「五套 ATS，一天重掃四次。」
  → 「{count} 家頂尖雇主的官方徵才頁。名單一家一家挑，非技術職進不來。」
- `features.agentBody`：刪「許多功能背後都有 AI，但不是 AI slop。」與
  「模型也你自己選。」
  → 「完整的原生工具生態系加上系統化的 context，組織出忠實、可解釋又有效的決策。」

**`faq.items[0]` 裡同一句話留著。** 那題問的是「多久更新一次」，刪掉之後答案就不
回答問題了。刪除的指令是針對功能列那處；要連 FAQ 一起刪，那題得重寫。

### 6. en / zh-CN

兩個 locale 補齊 `landing.privacy` 全部 key，並同步 `hero.sub`、`companies.note`、
`faq.items[4]`。

**我的決定：只有 zh-TW 套 Ruby 的文風。** en 走平實英文；zh-CN 是忠實的簡體翻譯，
不套台灣口語——zh-CN 的讀者不是台灣人，那些語助詞對他們只是噪音。三個 locale 的
**事實**必須一致，語氣不必。

---

## 文風規則（寫 zh-TW 文案的人照這個走）

從 17 篇 Threads 原文整理：

1. **兩種語域。** 長文標點齊全、句子完整；短句沒有標點，用換行代替逗號。landing
   用長文那套，短句那套只用在 kicker。
2. **先否定再給答案。**「我並不覺得這是一個不專業的失誤，我反而覺得這是一個非常
   高明的切入角度。」
3. **自問自答。**「難道不清楚遺漏重要細節能帶給聽者怎樣的誤導嗎？答案顯然是否定的」
4. **英文詞夾著用，不翻譯。** insights、genuine、co-work、side projects、diff、agent。
5. **條列前先口語引導。**「他給的建議和 insights 都滿 genuine 的，簡單條列一下：」
6. **括號裡自己拆自己台。**「（但我還是會繼續準備啦！要不要去明年再想吧）」
7. **賣東西先講缺點。**「結果這台躺在角落，連灰塵都沒機會沾到⋯」
8. **反行銷式自介。** bio：「我不是豆漿怪人 / 銅板披薩也不是我開的」

**人稱：「我們」**（Ruby 指定）。Threads 全部是「我」，但站上三個頁面都是「我們」，
統一比貼近來源重要。全站用「你」不用「您」。

---

## 驗證

1. **zh-TW 截圖為準。** 依 memory `offerfy-frontend-visual-verification` 起 headless
   Chrome 看 `/zh-TW`，不要只看 `/en`。
2. **換行偵測用 line box 數，不要用高度。** 對 Range 取 client rects，不同 `top` 值
   就是行數；CJK 的 line box 比同字級的拉丁高，用高度判斷會誤報。
3. **三個 locale key parity**：寫一個一次性 script 比對三份 JSON 的 key 集合，
   差集必須為空。FAQ `items` 是陣列，是這次最容易靜默壞掉的地方。
4. 既有 `pnpm test` 照跑。Privacy 是純靜態元件，沒有邏輯，不加測試——
   `Faq.tsx`、`FinalCta.tsx` 同樣沒有。
5. 部署前先在 scratchpad 複本 pre-flight build（`deploy-ships-the-working-tree`）。

---

## 我替你做的決定（可以推翻）

1. ~~**kicker 文案不動**，只改 CSS。~~ **已推翻兩次，最終由 Ruby 指定：**
   先是他要求「改得不要那麼局限」，我提「給正在找工程職的人」（拿掉「頂尖公司」
   與「拚」，留下「工程師」，因為 `ingestBody` 寫著「非技術職進不來」）。他接著
   直接給了定稿：**「專為在科技業奮鬥的你而做」**。它把讀者從「工程師」放寬到
   「科技業」，也保留了原句「為⋯而做」的句式。目錄本身仍然只收技術職，但那件事
   由功能列那句話負責講，kicker 講的是讀者不是目錄。
2. **OpenAI 徽章移到 CTA 下方**。這是 A 案裡唯一碰 hero 結構的改動。
3. **en / zh-CN 不套文風**，只同步事實。
4. **隱私區塊放 FAQ 前面**而不是更上面——Ruby 說隱私不比功能重要，所以它不該在
   Features 之前出現。
5. **FAQ 第五題跟著 slogan 一起改**。不改的話，hero 說「自動投遞」而往下三個畫面
   說「不會」，讀者會當場抓到。

以下五條是 builder check 之後補的：

6. **公司牆文案改成「這不是合作名單，是我們每天讀的徵才頁。{count} 家現在有缺。」**
   —— 牆上的集合 ≠ `{count}` 的集合，而且「我們不認識他們」跟同畫面的 OpenAI 徽章
   打架。
7. **隱私承諾第三條拆成兩個位置**：次數在設定頁，是誰在個人檔案頁。
8. **OpenAI 徽章只搬位置、不改樣式**，玻璃 CSS 原封不動，不產生死碼。
9. **kicker 的 CSS 用 `:lang()` scope 到中文**，英文版六個 kicker 完全不動。
10. **`/mcp` 連結放在 FAQ 第五題，不放 hero**；代價是 `Faq.tsx` 要改成 rich text
    渲染。

## 待你決定

### 1. 「履歷會送給模型」這條要寫多白？

builder check 抓到草稿寫錯了（詳見〈新增 Privacy 元件〉裡的註記）。正確的事實是：
**媒合本身就會把履歷送給語言模型，一天數次，跟聊天無關**——而媒合正是 hero 第一句
「量身推薦職缺」在賣的東西。

所以這條不只是改字，它等於在 landing 上講出主打功能的代價。我的建議寫法：

> 履歷會送到語言模型供應商，兩種情況：你用聊天的時候，還有我們為了幫你媒合而重讀
> 履歷的時候（有變動就重讀，一天數次）。聊天可以不開；媒合那條把求職狀態設成
> 「暫停」就會停。

它準確、附了兩個關掉的方法、而且維持「兩件不好看的」這個框。替代方案是縮短成
「履歷會送到語言模型供應商，這是功能本身」，不展開細節——比較不痛，但也就不再是
這個區塊的重點了。

### 2. 這批要上線，還是只進 commit？

共用工作樹現在有 20 個檔案未提交，其中 `messages/{en,zh-TW,zh-CN}.json` 三份各有
20 行是**投遞追蹤那批功能**的改動。本案要動的也正是這三個檔案。

- 部署吃的是工作樹而不是 commit（memory `deploy-ships-the-working-tree`），所以
  現在部署會把別人沒做完的東西一起推上去。
- 用 pathspec 提交這三個檔案也會順手帶走那批改動（memory
  `offerfy-pathspec-commits-sweep-in-half-features`），之後合併時會無聲刪掉。

要我只做改動不提交、還是連同提交、還是一路部署，差別很大，而且這是你才知道答案的
事（那批投遞追蹤是不是你自己的、要不要一起走）。
