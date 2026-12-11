# woobrothers.my

Woo Brothers 农业 App 网站。免费、非营利。

## 文件

| 文件 | 用途 |
|---|---|
| `index.html` | 网站页面（首页、App 目录、App 详情页） |
| `apps.json` | **所有 App 的资料**。加 App 只改这个文件 |
| `img/` | logo、封面、截图 |
| `img/sm/` | 封面和截图的小图，给手机、首页三部手机和 App 详情页用。由 `tools/make-small-images.py` 自动生成，不要手动改 |
| `img/brand/` | 网站 logo、主屏幕图标、WhatsApp 分享图。`logo-source.png` 是原图 |
| `favicon.ico` `apple-touch-icon.png` `site.webmanifest` | 浏览器图标和加到主屏幕的设定，不要删 |
| `CNAME` | 域名 woobrothers.my，不要删 |
| `robots.txt` `sitemap.xml` | 给 Google 等搜索引擎用，不要删。`sitemap.xml` 由 `tools/make-app-pages.py` 自动生成 |
| `app/` `apps/` `ms/` `zh/` | 每个 App 自己的网页（英文、马来文、华文各一页）和「全部 App」页，给 Google 找得到。由 `tools/make-app-pages.py` 自动生成，不要手动改 |

## 加一个新 App

朋友要加 App：请他们照 [`app-template.md`](app-template.md) 填好，连同图片发过来。

1. 把图片转成 WebP 再上传到 `img/`，例如 `img/myapp-logo.webp`：logo 240×240（质量 85），封面最宽 1280、截图最宽 780（质量 80）。WebP 比 JPG/PNG 小一半以上，网站打开得更快。
   然后运行 `python3 tools/make-small-images.py`（需要 `pip install pillow`），它会在 `img/sm/` 做好小图，一起 Commit。忘了做也不会坏，只是那个 App 的图片会慢一点。
2. 打开 `apps.json`，复制一整个 `{ … }` 区块，贴在最后一个 App 后面。
3. 前一个 App 的 `}` 后面要加逗号 `,`。
4. 修改内容，然后 Commit。大约一分钟后网站会更新。
5. 不用做：GitHub 会自动运行 `tools/make-app-pages.py`（`.github/workflows/app-pages.yml`），做好这个 App 的三个网页、更新 `sitemap.xml` 和首页的 App 数量，再自己 Commit 一次。要在自己电脑先看，也可以运行 `python3 tools/make-app-pages.py`（不用装别的）。

## 每个字段

| 字段 | 意思 | 例子 |
|---|---|---|
| `id` | 代号，小写英文、数字、`-`，不能重复 | `"comparecast"` |
| `name` | App 名字。可以写成「英文名 · 中文名」，网站选英文或马来文时会自动隐藏中文那一段 | `"CompareCast"`、`"RainBulletin · 雨情"` |
| `ms.name` | 可选。App 在马来文界面里自己用的名字，网站选马来文时显示它；没有就显示英文名 | `"Sains Tanah"` |
| `category` | 类别：`weather`（天气与气候）`field` `pest` `learn` `manage`。类别按钮按这个顺序排列 | `"weather"` |
| `url` | App 网址；还没有就写 `null` | `"https://…"` |
| `added` | 加进网站的日期（马来西亚时间）。用途：「最新在前 / 最旧在前」排序；详情页显示「上架日期」；7 天内加的 App 名字旁边自动显示「新」标签；首页列表显示最新的 8 个。同一天的按 `apps.json` 里的先后，所以新 App 一律加在最后 | `"2026-10-22"` |
| `author` | 谁做的：`"bryan"`（Bryan Woo）或 `"stanley"`（Stanley Woo）。App 目录和详情页会显示「开发者」，首页「关于我们」会算出每人做了几个，搜索名字也找得到。要加新的开发者，在 `index.html` 的 `AUTHORS` 里加一行 | `"stanley"` |
| `logo` / `cover` | 图片路径；没有就写 `null` | `"img/myapp-logo.webp"` |
| `cover` 多张 | 放几张图片就会自动轮播（每 5 秒换一张，也可以左右滑） | `["img/myapp-cover.webp", "img/myapp-cover-2.webp"]` |
| `notify` | 可选。写 `false` 就**不**发「新 App」通知给订阅的手机；不写就会发（加进网站后 5 分钟内）。每次加新 App 前先问 Bryan 要不要发 | `false` |
| `languages` | 支持的语言 | `["BM", "EN", "华"]` |
| `keywords` | 额外搜索关键字，用空格分开 | `"rain hujan 下雨"` |
| `screenshots` | 截图路径列表。**前 3 张**会一起显示在首页的三部手机里（从左到右），少于 3 张的 App 不会出现在那里，所以请放 3 张（见 APP-STANDARDS 第 6 节） | `["img/myapp-1.webp"]` |
| `cover` / `screenshots` 按语言 | 想让图片跟着网站语言换，就按语言分开写。网站选哪个语言就显示哪一组；没有那个语言（例如 app 没有马来文）就显示 `en` 那一组 | `{"en": ["img/myapp-en-1.jpg"], "zh": ["img/myapp-zh-1.jpg"]}`，封面 `{"en": "img/myapp-cover-en.jpg", "zh": "img/myapp-cover-zh.jpg"}` |
| `zh` / `en` / `ms` | 三种语言的 `tagline`（一句话）、`description`（介绍）、`features`（功能列表） | |
| `demo` | 互动图表，不需要就写 `null` | 见下面 |

## 互动图表 `demo`

- `"type": "compare"`：柱子 = 实际值，线 = 几种预测，自动算准确度。需要 `xLabels`、`bars`、`lines`。
- `"type": "trend"`：几条线随时间变化。需要 `xLabels`、`lines`。

文字可以写一种（`"ECMWF IFS"`），也可以三种语言（`{ "zh": "…", "en": "…", "ms": "…" }`）。

## 常见错误

- 两个 App 之间少了逗号，或者列表最后一项后面多了逗号。
- 用了中文引号 `“ ”`。必须用英文 `" "`。
- `null` 不要加引号。

格式出错时，App 目录页会显示红色提示和出错的行号。

## 访问统计

网站用 GoatCounter 统计（不用 cookie，不追踪个人）：<https://woobrothers.goatcounter.com>

- 页面浏览：首页记为 `/`，App 目录记为 `/apps`，每个 App 的详情页记为 `/app/<代号>`（也就是「查看详情」的次数）。
- 按钮点击（Events）：`open-<代号>` 是列表的「打开」或详情页的「打开 App」，`share-whatsapp` 是分享网站按钮，`share-app-<代号>` 是详情页的「分享」，`contact-whatsapp` 和 `contact-whatsapp-stanley` 是联系按钮。
- 要统计新的按钮，在按钮上加 `data-gc-event="名字"` 就行。

## 速度

- 字体放在 `fonts/`（自己托管，不连 Google Fonts）；中文用手机自带的系统字体，不用下载。
- `apps.json` 在页面一开始就并行下载；下载完之前，首页列表和 App 目录显示灰色占位行，QR 分享区和页脚先隐藏。
- App 图片全部用 WebP；logo 和封面要到画面里才下载（`loading="lazy"`）。
- 封面和截图有两种大小：手机和电脑屏幕够用小图时就下载 `img/sm/` 里的小图（封面 720 宽、截图 540 宽，大约是原图的一半），屏幕很清晰时才下载原图。小图不见了会自动改用原图。
- 离线缓存（`sw.js`）：网页和 `apps.json` 先上网拿最新的，断网或超过 1 秒就先用手机里存的（新的下载完会存起来，下次打开就是新的）；字体和图片存在手机里，第二次打开几乎立刻出来。平常更新 app 资料或图片**不用改** `sw.js`；只有 `PRECACHE` 列表里的文件改名时，才把 `VERSION` 加 1。

## 外观（颜色）

右上角两个按钮：**华 / EN / BM** 按一下换语言；半黑半白的圆圈打开「外观」，可以选 自动 / 浅色 / 深色，再各选一个颜色（跟 Entomology App 一样）：

- 浅色：经典、纸张、**薄荷**（默认）、薰衣草
- 深色：**午夜**（默认）、纯黑 OLED、石板、葡萄

选择存在手机里（`wb-look`），下次打开还是一样；以前按过旧的月亮按钮的人，会沿用当时的浅色或深色。颜色都在 `index.html` 开头的 `:root[data-palette=…]` 里。

## 首页

由上到下：通知横条 → 标题和三部手机（一个 App 的第 1、2、3 张截图，每 3 秒换下一个 App，最新的在前；截图少于 3 张的不出现；点手机进那个 App 的介绍页）→ 数字（App 数量 / RM 0 / 3 种语言）→ 最新 App 列表（可按类别筛选）→ 关于我们 → 我们看到的问题 → 我们的承诺 → 常见问题 → 联系 → 分享。

列表的每一行：点 logo 或名字进 App 介绍页；点「打开」直接在新分页打开 App。

## 搜索引擎（Google）

- 网页标题写 「Woo Brothers (woobrothers) · Free farm apps for Malaysia · Aplikasi pertanian percuma · 免费农业 App」，开头有结构化资料（`application/ld+json`），告诉 Google 这个网站叫 Woo Brothers，也写作 woobrothers。
- 网页里的文字先写好英文版本，所以 Google 不跑程序也看得到标题和介绍；用户选了华文或马来文，打开时会马上换成那个语言。**改 `index.html` 里 `T` 的英文文字时，HTML 里对应的英文也要一起改**（`data-i18n` 那些元素里面的字）。
- `robots.txt` 和 `sitemap.xml` 给搜索引擎用。首页里的 App 介绍页网址是 `#app-代号`，Google 不把 `#` 后面当成独立网页，所以每个 App 另外有自己的普通网页：
  - 英文 `/app/代号/`、马来文 `/ms/app/代号/`、华文 `/zh/app/代号/`，还有「全部 App」页 `/apps/`、`/ms/apps/`、`/zh/apps/`（首页最下面有连结）。
  - 这些网页不跑程序，Google 直接看得到名字、介绍、功能和截图，每页互相标明是哪个语言的版本（hreflang）。按「了解更多」回到首页里的介绍页。
  - 全部由 `tools/make-app-pages.py` 照 `apps.json` 生成，也会更新 `sitemap.xml`（所有网页都在里面）和首页的 App 数量。改了 `apps.json`，GitHub 会自动运行它；**不要手动改这些网页**，改了下次会被盖掉。
  - GoatCounter 里这些网页显示为 `/app/代号/`、`/ms/app/代号/`、`/zh/app/代号/`。
- Google Search Console 由 Bryan 管理（2026-12-07 已验证，类型：整个域名 Domain property）：提交 `https://woobrothers.my/sitemap.xml`。
- 验证靠 Hostinger 的 DNS 记录，**不要删**，删了 Google 就会取消验证。要是不见了，在 hPanel → Domains → woobrothers.my → DNS / Nameservers → Manage DNS records 照这样加回去：

  | Type | Name | Value | TTL |
  |---|---|---|---|
  | TXT | `@` | `google-site-verification=_nbeBmpGaT5Q3AB9kPeVHBAi_OI93_6sMwhV8Mp3y0Q` | 14400 |

  这串不是密码，公开也没关系（任何人都查得到 DNS 记录）。整个域名类型只能用 DNS 验证，放在网页里没有用。
- 每个 App 都要连回 woobrothers.my（APP-STANDARDS 第 7 节）。

## 新 App 通知（推送）

首页最上面有一条「🔔 有新 App 时通知我」横条（开了通知后不再出现；按 ✕ 只是这次不显示，下次打开网站会再出现）。开了通知的人在页面底部有「关闭通知」。开了通知的手机，在 `apps.json` 出现新 App 后 5 分钟内会收到通知（中文、英文、马来文各自的）。

- 推送服务在 `push/`，跑在 Bryan 的 Cloudflare（Workers 免费方案）：`woobrothers-push.hockhynnwoo.workers.dev`。
- 只发**新 App**。同一个 App 只发一次；改旧 App 不会发。一次加 4 个以上只发一条汇总。
- **加新 App 前先问 Bryan 要不要发通知**。不要发就在那个 App 加 `"notify": false`。
- iPhone 要 iOS 16.4 以上，并且先把网站「添加到主屏幕」、从主屏幕打开再按「开启通知」。Android 直接按就可以。
- GoatCounter 事件：`notify-on`、`notify-off`、`notify-closed`（按了横条的 ✕）、`push-open-<id>`（从通知点进来）。
- 改推送服务：`cd push && npm test && npx wrangler deploy`。密钥（VAPID 私钥、ADMIN_KEY、INTERNAL_KEY）只存在 Cloudflare 的 secrets 里，不在仓库。
