# Landing indie / 信任改版 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不動版面骨架的前提下，改掉 landing 上讀起來像 AI 的 zh-TW 文案、新增一塊隱私區塊，並拿掉 CJK 上的 SaaS 模板記號。

**Architecture:** 區塊順序只多插一個 `Privacy`（Features 與 Faq 之間）。其餘全部是
message 檔的字串替換加兩處 CSS。唯一的元件結構改動是 `Faq.tsx` 從純文字改成
`t.rich`，以及 `Hero.tsx` 把徽章移到 CTA 下方。

**Tech Stack:** Next.js App Router、next-intl、純 CSS（`app/[locale]/globals.css`，
不使用 Tailwind utility 做這些改動）、`node --test` ＋ `tsx`。

**Spec:** `docs/superpowers/specs/2026-12-03-landing-indie-trust-design.md`

## Global Constraints

- **不准跑 prettier。** 專案沒有設定檔，手工斷行約 90 欄。
- **雇主數一律 live read**（`fetchJobEmployerCount()`，fallback `EMPLOYER_COUNT`）。
  任何 message 字串裡不得出現寫死的家數。
- **`.landing-chip` / `wallRows` / `chipHref` 一行都不准碰。** 公司牆藥丸樣式是
  Ruby 明示保留的。
- **不准新增「不好看的事實」那類自曝缺點的段落**，也不准寫評論文案自己的句子
  （「不是行銷」「老實說」「我們相信」）。見 memory
  `offerfy-no-meta-copy-on-the-site`。
- **三個 locale 的 key 必須完全一致**，含陣列長度。`lib/i18n-parity.test.ts` 會擋。
- 持有標籤的控制項不得使用固定 `w-`；用 `min-w-` ＋ `whitespace-nowrap`。
- 新 CSS 寫進 `globals.css` 既有的 landing 區段，沿用既有 token，不新增顏色變數，
  不新增圓角數值（用已存在的 `0.625rem`）。
- 本計畫**不提交也不部署**。工作樹另有 20 個未提交檔案（投遞追蹤那批）且與本案
  共用三個 message 檔；提交與部署等 Ruby 指示。

## Review Focus

1. **`:lang(zh-Hans)` 選不到 `lang="zh-CN"`。** CSS `:lang()` 走語言標籤比對，
   `zh-Hans` 要求有 script 子標籤，而 `<html lang>` 實際吐出的是 `zh-CN`／`zh-TW`。
   用 `html[lang^="zh"]` 才確定兩個中文 locale 都吃到。Task 4 的測試釘住這點。
2. **某個 locale 的 FAQ 第五題漏掉 `<link>` 標籤。** `t.rich` 遇到訊息裡有標籤而
   元件沒給 handler（或反之）會在 render 時丟例外，整頁 500。Task 2 的測試釘住
   三個 locale 都有且只有第五題帶 `<link>`。
3. **徽章搬走後 `.landing-eyebrow` 只剩一個子元素。** 它是 `display:flex` ＋
   `gap`，單子元素時 gap 不生效，但 `margin` 若原本靠 gap 撐就會塌。Task 1 的
   截圖步驟要看這一處。
4. **hero 副標從 60 字變 22 字**，`max-width` 若還是 `38ch` 會在一行內留大量空白，
   CJK 下尤其明顯。Task 1 指定收到 `30ch`。
5. **Privacy 插在 Features 和 Faq 之間，兩邊的垂直節奏。** `.landing-section` 的
   `padding-bottom: 3.5rem` 是區塊間距的唯一來源；新區塊若自己又加 margin 就會比
   其他區塊鬆。Task 3 要求只用 `.landing-section`，不另加外距。

---

## Task 1: Hero、公司牆、功能四列的文案（三個 locale）

**Files:**
- Modify: `apps/frontend/messages/zh-TW.json`（`landing.hero`、`landing.companies`、`landing.features`）
- Modify: `apps/frontend/messages/en.json`（同樣的 key）
- Modify: `apps/frontend/messages/zh-CN.json`（同樣的 key）
- Modify: `apps/frontend/components/landing/Hero.tsx`
- Modify: `apps/frontend/app/[locale]/globals.css`（`.hsub` 的 `max-width`）

**Interfaces:**
- Consumes: 無。
- Produces: 無新介面。`landing.hero.badge` 仍然存在，只是在 `Hero.tsx` 裡的位置改變。

- [ ] **Step 1: 改 zh-TW 的五個字串**

| key | 新值 |
|---|---|
| `landing.hero.kicker` | `專為在科技業奮鬥的你而做` |
| `landing.hero.sub` | `量身推薦職缺、一鍵客製、連結你的 Claude 自動投遞` |
| `landing.companies.note` | `我們每天讀這些公司的徵才頁，{count} 家現在有缺。` |
| `landing.features.ingestBody` | `{count} 家頂尖雇主的官方徵才頁。名單一家一家挑，非技術職進不來。` |
| `landing.features.agentBody` | `完整的原生工具生態系加上系統化的 context，組織出忠實、可解釋又有效的決策。` |

`landing.hero.headline`（`拿下夢幻工作`）不動。

- [ ] **Step 2: 改 en 與 zh-CN 的同五個 key**

事實必須與 zh-TW 一致，語氣不必：en 走平實英文，zh-CN 走忠實簡體，兩者都不套台灣
口語。`{count}` placeholder 在三個 locale 都要保留。

- [ ] **Step 3: 在 `Hero.tsx` 把徽章移到 CTA 下方**

把第 20–31 行那個 `<Link className="landing-badge">` 整塊從 `.landing-eyebrow`
移出，放進 CTA `<div>` 之後的一個新 `<div>`。`className`、`href`、`title` 與內部
的 `<svg>` 都原封不動——`.landing-badge` 的 CSS 一個字都不改。

- [ ] **Step 4: 副標寬度收到 30ch**

`Hero.tsx` 的副標 `<p>` 目前是 `max-w-[38ch]`，改成 `max-w-[30ch]`。

- [ ] **Step 5: 跑 parity 測試**

Run: `cd apps/frontend && pnpm test`
Expected: PASS，`every locale has the same key set` 與其 indexed 變體都綠。
（這一步抓的是手改 JSON 時打壞結構，不是抓文案。）

- [ ] **Step 6: 不提交**

本計畫全程不提交。見 Global Constraints。

---

## Task 2: FAQ 第五題改寫與 rich text 渲染

**Files:**
- Modify: `apps/frontend/messages/{zh-TW,en,zh-CN}.json`（`landing.faq.items[4].a`）
- Modify: `apps/frontend/components/landing/Faq.tsx`
- Create: `apps/frontend/components/landing/faq-copy.test.ts`

**Interfaces:**
- Consumes: 無。
- Produces: `landing.faq.items[].a` 從此可含 `<link>…</link>`。任何之後新增的
  locale 或題目都必須遵守 Task 2 Step 1 的測試所釘的規則。

- [ ] **Step 1: 寫會失敗的測試**

```ts
import assert from "node:assert/strict";
import test from "node:test";
import en from "../../messages/en.json";
import zhCN from "../../messages/zh-CN.json";
import zhTW from "../../messages/zh-TW.json";

const LOCALES = { en, "zh-CN": zhCN, "zh-TW": zhTW };
const items = (m: typeof en) => m.landing.faq.items as { q: string; a: string }[];

test("每個 locale 都只有第五題帶 <link>，而且成對", () => {
  for (const [name, m] of Object.entries(LOCALES)) {
    const answers = items(m as typeof en).map((i) => i.a);
    assert.equal(answers.length, 5, `${name} 題數`);
    answers.forEach((a, index) => {
      const open = (a.match(/<link>/g) ?? []).length;
      const close = (a.match(/<\/link>/g) ?? []).length;
      assert.equal(open, close, `${name} 第 ${index + 1} 題標籤不成對`);
      assert.equal(open, index === 4 ? 1 : 0, `${name} 第 ${index + 1} 題的 <link> 數量`);
    });
  }
});
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `cd apps/frontend && pnpm test`
Expected: FAIL，`zh-TW 第 5 題的 <link> 數量` expected 1, got 0。

- [ ] **Step 3: 改三個 locale 的第五題答案**

zh-TW：

```
我們不會。投遞一定在雇主自己的系統上完成，我們只在你點出去的那一刻記一筆。但你可以<link>把 Offerfy 接到你自己的 Claude</link>：職缺內容、客製好的履歷、PDF 連結，它都拿得到。要不要讓它把表單填完送出，是你和你的 agent 之間的事，不經過我們。
```

en 與 zh-CN 寫同樣的事實，各自帶一組 `<link>`。

- [ ] **Step 4: `Faq.tsx` 改用 `t.rich`**

把 `<p className="landing-faq-a">{item.a}</p>` 換成 `t.rich` 的渲染，`link` handler
回傳一個指向 `/mcp` 的 `<Link>`（用 `@/i18n/navigation` 的 `Link`，與 `Hero.tsx`
同一個）。`items` 已經是 `t.raw` 取出的陣列，所以要用索引回到 `t.rich`：key 形如
`items.${index}.a`。同時更新 `Faq.tsx` 檔頭 docstring 的第五條事實——它現在寫的是
「nothing is ever submitted on the person's behalf」，要補上 MCP 這條路。

- [ ] **Step 5: 跑測試確認通過**

Run: `cd apps/frontend && pnpm test`
Expected: PASS。

- [ ] **Step 6: 不提交**

---

## Task 3: 新增 Privacy 區塊

**Files:**
- Create: `apps/frontend/components/landing/Privacy.tsx`
- Modify: `apps/frontend/app/[locale]/page.tsx`
- Modify: `apps/frontend/messages/{zh-TW,en,zh-CN}.json`（新 namespace `landing.privacy`）
- Modify: `apps/frontend/app/[locale]/globals.css`（`.landing-privacy*`）

**Interfaces:**
- Consumes: `.landing-section`、`.landing-section-title`、`.landing-kicker` 與
  `landing-kicker-mark`，與其他區塊同一套。
- Produces: `<Privacy />`，無 props，Server Component，無 state 無 fetch。

- [ ] **Step 1: 加 `landing.privacy` 到三個 locale**

zh-TW 的值：

- `kicker`：`隱私`
- `title`：`我們拿你的履歷做什麼`
- `promises`：六個 `{ lead, rest }` 物件，依序
  1. `「開放媒合」預設關閉。` / `你沒自己打開，履歷不會出去。`
  2. `給雇主的那份沒有聯絡方式。` / `想找你，我們幫你轉。`
  3. `被誰看過，你查得到。` / `次數在設定，是誰在個人檔案頁。`
  4. `配對分數只有你看得到。` / `雇主永遠收不到。`
  5. `我們不會代你投遞。` / `只在你點出去那刻記一筆。`
  6. `不賣個人資料。` / `沒有這條生意。`
- `analytics`：`網站有裝 GA，你開了哪些頁和 IP 會傳給 Google，履歷內容不會。`
- `policyLink`：`完整的隱私權政策`

**沒有 intro key。** 標題下面直接是六條。

- [ ] **Step 2: 跑 parity 測試確認失敗**

Run: `cd apps/frontend && pnpm test`
Expected: 若只加了 zh-TW 就 FAIL，列出 en／zh-CN 缺的 key。三個 locale 都補齊後
PASS。這是本任務的測試：`promises` 是陣列，`flattenIndexed` 會逐一比對，所以少寫
一條會被抓到。

- [ ] **Step 3: 寫 `Privacy.tsx`**

Server Component，`getTranslations("landing.privacy")`。結構：
`<section className="landing-section mx-auto max-w-[72rem] px-5">` 內一張
`.landing-privacy` 卡片，裡面是 kicker、`<h2 className="landing-section-title font-display">`、
一個 `<ul className="landing-privacy-list">` 跑 `t.raw("promises")`（每條
`<b>{lead}</b><span>{rest}</span>`），最後一段 `.landing-privacy-foot` 放
`analytics` 與一個指向 `/privacy` 的 `<Link>`。

檔頭 docstring 要寫明：六條各自對應 `legal.privacy` 的哪一段，以及**這裡不放
產品缺點**（連同原因），否則下一個人會把它加回來。

- [ ] **Step 4: 掛進 `page.tsx`**

在 `<Features />` 與 `<Faq />` 之間加 `<Privacy />`，並更新上面那段說明註解
——它現在寫的是「問題接在功能之後」，要改成反映新的順序。

- [ ] **Step 5: 寫 `.landing-privacy*` CSS**

卡片用 `background: var(--sheet)`、`border: 1px solid var(--rule)`、
`border-radius: 0.625rem`。清單用 `grid` ＋ `repeat(auto-fit, minmax(265px, 1fr))`，
每條 `border-top: 1px solid var(--rule)`。**區塊外距只靠 `.landing-section`**，
`.landing-privacy` 本身不加 `margin`。

- [ ] **Step 6: 跑測試並確認頁面可以 build**

Run: `cd apps/frontend && pnpm test`
Expected: PASS。

- [ ] **Step 7: 不提交**

---

## Task 4: 兩處 CSS

**Files:**
- Modify: `apps/frontend/app/[locale]/globals.css`
- Create: `apps/frontend/lib/landing-css.test.ts`

**Interfaces:**
- Consumes: 無。
- Produces: 無。

- [ ] **Step 1: 寫會失敗的測試**

這兩條規則都沒有可執行的行為可測，但**選擇器寫錯是靜默失效**（Review Focus 第 1
條），所以測 CSS 原始碼本身：

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/[locale]/globals.css", import.meta.url), "utf8");

test("kicker 的字距只對中文拿掉，且用 lang 前綴比對", () => {
  assert.match(css, /html\[lang\^="zh"\] \.landing-kicker/);
  // :lang(zh-Hans) 選不到 lang="zh-CN"，用了就等於 zh-CN 沒套到。
  assert.doesNotMatch(css, /:lang\(zh-Han[st]\)/);
});

test("三個大面板跟它們裡面的截圖同一個圓角", () => {
  for (const sel of ["landing-demo-frame", "landing-feature-figure", "landing-cta-block"]) {
    const block = css.match(new RegExp(`\\.${sel} \\{[^}]*\\}`));
    assert.ok(block, `找不到 .${sel}`);
    assert.match(block[0], /border-radius: 0\.625rem/, `.${sel} 沒有圓角`);
  }
});
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `cd apps/frontend && pnpm test`
Expected: FAIL，兩個 test 都紅。

- [ ] **Step 3: 加 kicker 的中文覆寫**

基礎的 `.landing-kicker`（約第 1201 行）**不動**，英文維持現狀。在它後面加一組
`html[lang^="zh"] .landing-kicker`，把 `letter-spacing` 設成 `0.01em`、
`text-transform` 設成 `none`、`font-size` 設成 `0.78rem`；另一組
`html[lang^="zh"] .landing-kicker-mark` 把 6×6 方塊改成 14×1.5 的短橫線。

註解要寫清楚為什麼是 `html[lang^="zh"]` 而不是 `:lang()`，否則下一個人會「順手
改成更標準的寫法」而讓 zh-CN 靜默失效。

- [ ] **Step 4: 給三個大面板加圓角**

`.landing-demo-frame`、`.landing-feature-figure`、`.landing-cta-block` 各加
`border-radius: 0.625rem`。註解寫明這個值不是新發明的，是框裡的
`.landing-feature-shot` 本來就在用的，現在外框跟內容物對齊。

- [ ] **Step 5: 跑測試確認通過**

Run: `cd apps/frontend && pnpm test`
Expected: PASS。

- [ ] **Step 6: 不提交**

---

## Task 5: zh-TW 視覺驗證

**Files:** 無（只讀）。

**Interfaces:** 無。

- [ ] **Step 1: 本機起站並以 zh-TW 開啟**

依 memory `offerfy-frontend-visual-verification` 的做法（headless Chrome over CDP
＋ stub API），開 `/zh-TW`，**不要只看 `/en`**。注意該 memory 記的 `tailors` 與
sessionStorage 分頁兩個陷阱。

- [ ] **Step 2: 逐項對照五個 Review Focus**

看 hero 徽章搬走後 `.landing-eyebrow` 那一行沒有塌、副標在 `30ch` 下不留大片空白、
Privacy 區塊與上下兩區的間距跟其他區塊一致、三個大面板的圓角有出現、六個 kicker
的字距在中文下都變窄了。

- [ ] **Step 3: 換行偵測用 line box 數**

對 CTA 與 kicker 這些持有標籤的元素取 `Range` 的 client rects，不同的 `top` 值就是
行數。**不要用高度判斷**——CJK 的 line box 比同字級的拉丁高，用高度會誤報
（該 memory 記了第一次試就產生 8 個假陽性）。

- [ ] **Step 4: 同樣流程看一次 `/en` 與 `/zh-CN`**

`/en` 是已上線已核可的版面，這次改動理應完全不影響它——如果英文的 kicker 看起來
變了，就是 Task 4 的選擇器寫錯了。`/zh-CN` 則必須和 `/zh-TW` 一樣套到窄字距；沒有
的話同樣是選擇器問題。

- [ ] **Step 5: 把結果回報給 Ruby，等他決定提交與部署**

工作樹仍有投遞追蹤那批未提交的改動，與本案共用三個 message 檔。提交與部署都等指示。
