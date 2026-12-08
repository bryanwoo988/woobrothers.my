# 所有 App 都要有的功能 · Standards for every app

Woo Brothers 的每一个 App，现有的和以后新做的，都要符合这里的要求。

## 1. 更新后弹出「更新了什么」

App 一更新，使用者下次打开时就要看到一个弹窗，写清楚：

- **版本号**，例如 `v1.2.0`
- **更新日期和时间**，例如 `2026-10-13 10:54`（按使用者手机的时区显示）
- **更新了哪些功能 / 修好了什么**，用 App 支持的每一种语言写（华文 / English / BM）

另外，App 的「关于 / 设置 / Info」页面要显示目前的版本号和日期，并能打开全部更新记录。

第一次安装 App 的新用户不用看到这个弹窗，因为他们没有旧版本可以比较。

### 怎么做

1. 把 [`shared/whatsnew.js`](shared/whatsnew.js) 复制到 App 里，用 `<script src="whatsnew.js"></script>` 载入，并把它加进 service worker 的离线缓存清单。
2. 在 App 里放一份更新记录，最新的放最前面：

   ```js
   const RELEASES = [
     { v: "1.1.0", date: "2026-10-13", at: "2026-10-13T02:54:00Z", notes: {
       zh: ["新增：……", "修好：……"],
       en: ["New: …", "Fixed: …"],
       ms: ["Baharu: …", "Dibaiki: …"] } },
     { v: "1.0.0", date: "2026-09-30", notes: { zh: ["第一版"], en: ["First release"], ms: ["Keluaran pertama"] } },
   ];
   ```

   - `at`：这一版上线的时刻，用 UTC 写（`date -u +%Y-%m-%dT%H:%M:00Z`）。更新记录会把它换成使用者手机的时区，显示日期和时间。
   - `date`：上线那天在**马来西亚（UTC+8）**的日期，不是电脑的 UTC 日期。UTC 16:00 以后，马来西亚已经是隔天。
   - 没有 `at` 的旧记录照旧只显示 `date`，不用回头补。

3. App 启动后调用一次：

   ```js
   WhatsNew.init({
     version: RELEASES[0].v,
     releases: RELEASES,
     key: "<app代号>.seenVersion",      // 记住上次看过的版本
     lang: () => currentLang,            // 'zh' | 'zht' | 'en' | 'ms'
     isNewUser: () => firstEverLaunch,   // 第一次打开时为 true
   });
   ```

4. 在「关于」页面显示 `WhatsNew.label(RELEASES)`（例如 `v1.1.0 · 2026-10-13`），并放一个连结调用 `WhatsNew.history()` 打开全部更新记录。

### 每次发布新版本

- 在 `RELEASES` 最前面加一条：新的版本号、今天的日期（`date`）和上线时刻（`at`）、每种语言写改了什么。写给一般使用者看，不写技术细节。
- 版本号规则：只修 bug 加最后一位（1.1.0 → 1.1.1），加新功能加中间一位（1.1.1 → 1.2.0），大改版加第一位。
- App 要能自己发现新版本并更新（或提示「有新版本，立即更新？」），不能要使用者手动清缓存。

### 目前的 App

| App | 更新记录放在 |
|---|---|
| CompareCast | `app.js` 的 `RELEASES` |
| NDVI | `index.html` 的 `RELEASES` |
| Oil Palm Wiki | `js/releases.js` |
| Oil Palm Basics (SawitBasics) | `releases.js` |
| Meteorology | `data/releases.json` |
| Crop Physiology · 植物生理学 | `data/releases.json` |
| Bugs · Entomology | `data/releases.json` |
| Bible | `js/releases.js` |
| Learn Statistics | `index.html` 的 `RELEASES` |
| SUHU | 还没有，需要开发者加上 |
| ENSO Monitor | 还没有，需要开发者加上 |
| SkewT Sounding | 还没有，需要开发者加上 |
| TerraDurian | 还没有，需要开发者加上 |
| Durian Borer Action | 还没有，需要开发者加上 |
| Durian Trunk Disease Triage | 还没有，需要开发者加上 |
| InsectEye | 还没有，需要开发者加上 |
| C:N Learning Garden | 还没有，需要开发者加上 |
| FormuLab | 还没有，需要开发者加上 |
| ChemLog Lab 2 | 还没有，需要开发者加上 |
| Durian IPM（取代 AgriPro DIPM） | 还没有，需要开发者加上 |
| AgriPro Notebook | 还没有，需要开发者加上 |
| DroneDose | 有更新提示，但还没有按版本列出更新内容 |
| Wind Accumulation | 自动更新，但还没有「更新了什么」弹窗 |
| Durian Tree Science | 还没有，需要开发者加上 |
| Pest MoA | 还没有，需要开发者加上 |
| AMIS | 有更新提示，但还没有按版本列出更新内容 |
| RainLog Lab | 还没有，需要开发者加上 |
| Tropical Fruit Hormone Charts | 有更新提示，但还没有按版本列出更新内容 |
| Taijiang Insects | 还没有，需要开发者加上 |
| RainScore Lab | 还没有，需要开发者加上 |
| Grass Cutting | 有「已更新到某版本」提示，但还没有列出更新内容 |
| TyphoonWatch | 还没有，需要开发者加上 |
| Nutrient Triage | 还没有，需要开发者加上 |
| Offseason Durian | 还没有，需要开发者加上 |
| DurianExport | 还没有，需要开发者加上 |
| China MRL | 还没有，需要开发者加上 |
| Soil Recovery | 还没有，需要开发者加上 |
| EM Brew Lab | 还没有，需要开发者加上（目前页脚只显示版本日期） |
| RainBulletin | 还没有，需要开发者加上（目前页脚只显示版本日期） |
| Ganoderma BSR Manager | 还没有，需要开发者加上 |
| HumusLab | 还没有，需要开发者加上 |
| Soil Science | 还没有，需要开发者加上 |
| ModelDuel | 还没有，需要开发者加上 |
| The Sound of Durian | 还没有，需要开发者加上 |
| Durian Ripening | 还没有，需要开发者加上 |
| Orchard GPS | 还没有，需要开发者加上（目前页脚只显示版本日期） |
| DroneInvest | 还没有，需要开发者加上 |
| Plant Physiology · 作物生理 | 还没有，需要开发者加上（目前「关于」只显示版本号和内容更新日期） |
| Fieldwise | 有更新提示（「新版本已就绪」），但还没有按版本列出更新内容 |

## 2. 有新版本时先问一句

App 开着的时候如果服务器上有新版本，要出现提示「有新版本可以更新 [立即更新] [稍后]」，不能突然重新载入、打断使用者。

- App 自己没有更新检查的，调用 `WhatsNew.watch()`：打开时、回到画面时、每 15 分钟检查一次 `index.html` 的 Last-Modified。
- Service worker 换新版本后要重新载入的，改成调用 `WhatsNew.offerUpdate(reload)`。

## 3. 分享区和版本

每个 App 都要有一个「**分享此应用 / Share this app / Kongsi aplikasi ini**」区块：放在设置 / 关于 / Info 页，或首页底部（例如 Plant Physiology），也可以是按分享图标打开的分享窗（例如 Soil Recovery）。里面由上到下：

1. **二维码**：扫描就打开 App 的网址。用离线产生的 `qr.svg`（例如 `node NDVI/tools/make-qr.mjs <网址>`）或在手机上产生（OilPalmWiki `js/qrcode.js`），不要用外部网站产生。下面一行小字：「用手机相机扫描此二维码即可打开应用。」
2. **网址**文字。
3. 三个按钮：
   - **通过 WhatsApp 分享**（主按钮）
   - **复制链接**
   - **更多分享方式**：手机有分享功能就打开系统分享，没有就复制连结
4. 最下面一行：「**更多应用：Woo Brothers · woobrothers.my**」，规定见第 7 节。

另外在设置 / 关于页放**版本号、更新日期和时间**：`WhatsNew.label(RELEASES)` 会给出 `v1.2.0 · 2026-10-13 14:05`（时间是这一版在 GitHub Pages 上线的时间），旁边放「更新记录」连结。

## 4. 离线缓存只能清理自己的

同一个 GitHub 帐号的 App 都放在同一个网址下面（例如 `bryanwoo988.github.io`、`stanleywoosweeleong.github.io`），共用同一个浏览器缓存。Service worker 清理旧缓存时，**只能删自己的**（缓存名字用 App 自己的前缀，例如 `bible-`、`pphys-`），不能把别的 App 的离线资料删掉。

## 5. 统计从主屏幕打开的次数

用户可以把喜欢的 App 加到手机主屏幕，以后直接从图标打开，不再经过 woobrothers.my。为了知道哪些 App 真的有人常用，每个 App 都要在从主屏幕打开时，向 GoatCounter（`woobrothers.goatcounter.com`，不用 Cookie，不记录个人资料）记一次事件 `home-<App 代号>`。

### 怎么做

1. 打开 [`shared/homescreen-count.js`](shared/homescreen-count.js)，把从 `(function () {` 开始的整段复制到 App 的 `index.html` 里，放在 `<head>` 中的一个 `<script>` 里面。
2. 把 `var APP = "your-app-id";` 改成这个 App 在 `apps.json` 里的 `id`，例如 `"durianripening"`。
3. 照第 1 节发一个新版本（只修小东西，加最后一位），更新记录写明「开始统计从主屏幕打开的次数（不用 Cookie，不记录个人资料）」。

- 只有从主屏幕图标打开才算，用浏览器分页打开不算，也不会多下载任何东西。
- 每次打开只算一次，重新整理不会重复算。
- 没网时打开，会先记在手机里，有网时再补发。
- 在 GoatCounter 的 Events（事件）里可以看到每个 App 的 `home-…` 次数。网站本身记为 `home-woobrothers`。

### 目前的 App

| App | 主屏幕打开统计 |
|---|---|
| woobrothers.my 网站 | 有（`home-woobrothers`） |
| CompareCast、NDVI、Bugs · Entomology、Meteorology、Crop Physiology、Oil Palm Wiki、Oil Palm Basics | 有（2026-12-01 加上） |
| Stanley 的 40 个 App（包括 Fieldwise） | 还没有，需要开发者加上 |

## 6. 在 woobrothers.my 上架要准备的图片

网站首页会**自动**用 `apps.json` 里的资料展示每个 App，新 App 加进去就会出现，不用改网页：

- **首页的三部手机**：一次展示**同一个 App 的 3 张截图**（从左到右：第 1、2、3 张），每 3 秒换下一个 App，最新上架的先出现。下面写着 App 名字，按一下打开那个 App 的介绍页。
- **App 列表**：显示 logo、名字和一句介绍（`tagline`），最新的排在最前面。
- **新 App 通知**：标题是 App 名字，内容是 `tagline`（见 README「新 App 通知」）。

所以每个 App 上架时都要有：

| 东西 | 要求 |
|---|---|
| logo | 正方形，240×240 WebP |
| 截图 | 手机**直式**截图，**3 张**（最多 5 张），宽 780 WebP（约 780×1688）。**前 3 张会一起显示在首页的三部手机里**（从左到右），请放最能看出这个 App 做什么的画面；不要放启动画面、空白页或设定页。**少于 3 张的 App 不会出现在首页的手机里** |
| 截图按语言 | App 有几种语言，就尽量每种语言各截一组（`{"en": [...], "zh": [...], "ms": [...]}`），网站会按用户选的语言显示；缺的语言显示英文那组 |
| `tagline` | 三种语言各一句，短而清楚，说这个 App 帮农友做什么 |
| 小图 | 上传图片后运行 `python3 tools/make-small-images.py`，在 `img/sm/` 做好手机用的小图。忘了做也能显示，只是慢一点 |

## 7. 每个 App 都要连回 woobrothers.my

每个 App 都放一个回到 woobrothers.my 的连结，让 Google 知道这些 App 都属于 Woo Brothers。所有 App 都连回来，搜索「Woo Brothers」「woobrothers」时网站才更容易排在前面。

### 写法

放在第 3 节分享区的最下面一行，前面的说明跟着 App 的语言，后面的连结文字三种语言都一样，不翻译：

| 语言 | 这一行 |
|---|---|
| 华文 | 更多应用：**Woo Brothers · woobrothers.my** |
| English | More apps: **Woo Brothers · woobrothers.my** |
| Bahasa Malaysia | Lebih banyak aplikasi: **Woo Brothers · woobrothers.my** |

```html
<p class="more-apps">更多应用：<a href="https://woobrothers.my/">Woo Brothers · woobrothers.my</a></p>
```

### 一定要做到

- **网页一打开，这个连结就要在 HTML 里。** 分享区直接在页面上（Plant Physiology）没问题；放在分享窗里（Soil Recovery）也可以，但那个窗要本来就写在网页里、只是先藏起来（例如 `<dialog>` 或 `hidden`），**不能等用户按了分享才用程序生成**，否则 Google 看不到。
- 用普通的 `<a href="https://woobrothers.my/">`，不要只放图片，也不要用按钮加程序跳转（Google 看不到）。
- 不要加 `rel="nofollow"`。
- App 的网页 `<title>` 或 `description` 里可以提一次 “by Woo Brothers”。

Stanley 已经把第 3 节的分享区和这一行做成 Claude skill，新 App 用那个 skill 就会自动有。

### 怎么检查

在浏览器打开 App，**不要按分享**，右键选「查看网页源代码」（View Page Source），按 Ctrl+F / Cmd+F 搜 `woobrothers.my`。找得到 `<a href="https://woobrothers.my/">` 就对了。
