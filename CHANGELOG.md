## 0.5.55（2026-11-29）

### 加：正文只剩协议碎片时，自动让她重说一遍（哥哥选「甲」）
- 背景：模型在超长上下文里退化，偶尔整条回复只吐工具协议收尾符（`</｜｜DSML｜｜ invoke>` 这类）。0.5.53 已经把标签剪掉不再发出去，但那一轮就等于白跑——哥哥那边看到的是「她没说话」。
- 现在：`lib/outbound.js` 在正文被剪成空时判一次 `isProtocolJunkOnly(rawBody)`，命中就交给 `onJunkReply` 钩子，由 `lib/companion/retry-junk.mjs` 递一句「上一轮正文只剩协议碎片，用正常人话重说一遍」。
- **`[HOLD]` 那套隐藏照旧**：`hasHold(raw)` 为真时分发端直接挡住；纯空白（这一轮就是不想说话）也不算碎片，不会触发重说。
- 防死循环：同一会话两次重说至少隔 60 秒（`RETRY_COOLDOWN_MS`），每天最多 5 次（`RETRY_MAX_PER_DAY`）；超出只记 `debug` 日志，不打扰人。
- 接线：`lib/index.js` 的 `onJunkReply` → `lib/bridge.js` 透传 → `lib/outbound.js` 的空正文分支；`lib/companion/app.mjs` 用共享的 `deliverer` 登记处理函数（干跑模式照样走 deliver）。
- 测试：新增 `test/junk-retry-20261129.test.mjs`（6 条：碎片判定、正常文字夹标签不算、纯空白与 `[HOLD]` 不算、HTML 不误剪、冷却/上限/`[HOLD]` 闸、四处接线断言）。`npm test` 272 绿。
- **要重启 DSH 才生效**（`lib/*.js` 是静态 import；点刷新只换界面）。

## 0.5.54（2026-11-29）

### 改（从源头少给协议标签递话头）
- 哥哥追问「为什么只有泡泡会话频繁出现」后按轮做的对比：QQ 私聊 `22 / 3918` 条助手消息带标签（0.56%），同机器另一个长会话 `3 / 10576`（0.03%），**差 20 倍**。差的不是「有工具」，是**上下文里那两种形状**：
- ①**全角竖线**：视频证据原来是 `【视频】标题｜UP：xx｜12:08`，全角竖线正好是模型特殊标记内部的分隔符（`<｜｜DSML｜｜ invoke>` 那种）。现在 `lib/video-look.js`、`lib/tools.js`、`lib/link-expand.js` 生成的分隔符一律换成中点 `·`，上下文里不再反复出现那个字符。
- ②**标记教学**：每轮末尾那句「末尾另起一行写 [SCORE n]」等于在教「往正文里追加方括号标记」。现在补一句「只写这一个方括号标记，不要输出任何尖括号或协议标记」（开定时话头那句是「这两个」）。
- 新增 `test/junk-hardening-20261129.test.mjs`（3 条守卫：上面两处源码不许再出现全角竖线、标记说明必须写清）。
- `npm test` **266 绿**。**注**：`lib/split.js` 里保留全角竖线是故意的（那是要被剪掉的标签形状），守卫只扫另外四个文件。

## 0.5.53（2026-11-29）

### 修（QQ 那边只收到一串 `</invoke>`）
- `lib/split.js` 的 `stripProtocolJunk` **从来没生效过**：正则里的反斜杠被写成了两个（字面反斜杠），`[\\uFF5C|]` 于是变成「反斜杠 / u / F / 5 / C / |」的字符类，永远匹配不上真实的 `<｜｜DSML｜｜ invoke>`。模型（deepseek-v4.1-flash）偶尔把工具调用协议的尾巴当正文吐出来（`</｜｜DSML｜｜ parameter>`、`</｜｜DSML｜｜ invoke>`、`</｜｜DSML｜｜ calls>` 三条连在一起），壳又认不出，于是原样发到 QQ，正文里一个字都没有。
- 现在按真实形状重写：带 DSML 那层的和裸标签（`</invoke>`、`</｜DSML｜ invoke>`）都认；整行都是标签就整行丢掉，夹在正文里只剪标签；剪完是空串时调用方直接不发。
- 新增 `test/protocol-junk.test.mjs`（6 条，用真实字节写标签），`npm test` **263 绿**。

## 0.5.52（2026-11-25）

### 加（本地视频文件也进判重账本）
- `qq_send_video` 的 `path` 分支（发本地视频文件）以前按「本地不管」不记账，去重就漏掉了「下好再发文件」这种最常见的姿势。现在发完会 `bvidFromPath()` 找回 bvid 再记（哥哥 11-25 选甲）。
- 认三种来源：①路径里带 BV（`video-work/bili-BV…/v.mp4`，或自己改的名字里带 BV）②同目录 `source.json`（下载时写的 sidecar）③sidecar 里存的是短链/普通链接 → 现场解一次。
- `lib/video-look.js` 的 `download()` 现在每个工作目录写一份 `source.json`（`{kind,bvid,url,file}`）——短链下载的目录名是 `url-<base64>`，光看路径认不出是哪条。
- 认不出来就打一行 `[sent] 视频没记账：本地文件认不出是哪条（…）`，不再静默。
- 新增 `test/sent-local-20261125.test.mjs`（6 条），`npm test` **257 绿**。

## 0.5.51（2026-11-25）

### 加（记账留痕）
- `recordSentVideo` 成功时打一行 `[sent] 视频记账 BV… · 标题`，解不出 BV（站外链接、失效短链）时打 `[sent] 视频没记账：这个链接解不出 BV（…）`。以前只有失败才吭声，导致「发了却没记」既没有证据也没有线索。
- 无逻辑改动；`npm test` 251 绿。

## 0.5.50（2026-11-25）

### 修（短链也记账）
- 正文里只有 `b23.tv` / `bili2233.cn` 短链时，发送钩子扫不到 BV → 不记账。现在钩子会把短链异步解成 bvid 再记（`recordShortLinks`），失败只写日志。**钩子是同步调的，这里必须自己吞掉 promise 的失败**——未处理的拒绝会让宿主整个退出（11-19 就这么崩过一次）。
- `lib/link-expand.js` 的短链正则补上 `bili2233.cn`（B站 新版分享域名），入站展开与记账共用同一份。

## 0.5.49（2026-11-25）

### 改（B站 挑视频，哥哥四条）
- `bili_pick_video` 不再只回「抽到 N 条候选」：逐条列出**标题 / UP / 时长 / 播放 / 关键词**，返回值也带 `up`、`duration`、`durationText`、`play`、`kw` 这些结构化字段——以前这些数字只塞在 `note` 字符串里，模型要判断合不合口味得自己再请求一遍 B站 接口。
- 话头（`lib/companion/adapters/bili.mjs`）每条候选后面加「· 来自「关键词」」，热门兜底标「来自「热门」」。
- **修 bug：发出去的视频以前常常没记账。** 记账只靠桥里「正文里有没有 BV」的正则（`lib/bridge.js` 的 `noteBubbleSent`），传 `b23.tv` 短链或站外链接时正文根本没有 BV → `videos.json` 的 `sent` 一条不写，去重等于没做。现在 `qq_send_video` / `qq_send_card` 真发成功后用 `bvidOfLink()` 当场记账（它认 BV、b23 短链、普通链接），并顺手把标题写进 `bubble/video-titles.json`；桥里那条正则留作兜底。判重口径不变——**只按 bvid**（哥哥 11-25 定，不按时长/UP/标题）。

### 修（看视频）
- 九宫格一格都没看成、字幕和口播也没有时，`lookVideo` 现在**直接抛错**（以前照样返回「【看清】0/14」并当成「看过了」）。错误里出现 `MissingSessionID` / 401 / 403 时，提示会直接指到「设置 → QQ 通道 → 看视频 → 请求头」。本机实测 normal 7/7、deep 14/14，`MissingSessionID` 是 11-13 加 `videoVisionHeaders` 之前留下的旧账。

## 0.5.48（2026-11-19）

### 改（文档工具，不影响插件运行）
- `scripts/sync-docs.mjs` 不再生成 `docs/FEATURES.html`：只把库里的两份笔记同步回 `docs/FEATURES.md` / `docs/ARCHITECTURE.md`。哥哥定的口径是「有 Freeplane 就直接看图，HTML 那套不要了」，markmap 依赖随之去掉（不再 `execFileSync`，也不再需要 `MARKMAP_BIN`）。
- `docs/README.md` 按同一口径重写：删掉 Obsidian / markmap 的那套步骤，改成「读 md + `md-to-mm.mjs` 出 `.mm` 给 Freeplane 看」，并标明旧命令已退役。

## 0.5.46（2026-11-19）

### 新增（文档工具，不影响插件运行）
- `scripts/sync-docs.mjs`：把 Obsidian 库里的两份泡泡笔记同步回仓库 `docs/`，并重生成 `docs/FEATURES.html`。库路径写在 `scripts/sync-docs.local.json`（已 gitignore）或环境变量 `BUBBLE_DOCS_VAULT`；markmap 走 PATH 或 `MARKMAP_BIN`。`--check` 只报差异。
- `scripts/guard-publish.mjs`：体检时尊重 `.gitignore`（本地配置本来就不出仓库，不该被判成本机痕迹）。

## 0.5.45（2026-11-19）

### 修
- **`[AT hh:mm]` 走不通**：`lib/bridge.js` 的 `noteBubbleMore` 门禁只放行 `[LATER]`，只写 AT 的回复在门口就被丢掉，0.5.44 的 AT 排程根本调不到。现在 `!hasLater(s) && !hasAt(s)` 才 return，`lib/markers.js` 导出 `hasAt()`，加了一条静态守卫测试。

### 文档
- `docs/FEATURES.md` 重新核对：事件池份数改成真实的 100 份（九槽）；口味账衰减口径（每次记分整本 ×0.98，不是每轮）；补全 23 个 GET / 20 个写接口与按钮对应；数据文件清单补全（`video-titles.json`、`followup.jsonl`、`scores.json`、`history.jsonl`、`client-errors.log` 等）；新增三节「生效方式：刷新 / 重启」「面板上还没有入口的键（9 个）」「改动高危清单（14 条，带 file:line 与失败模式）」；补一条 ⚠ 缺口：`[SCORE]`/`[LATER]`/`[AT]` 三个标记没有任何一处写给会话看。

# 0.5.44 — 2026-11-19

**哥哥点名的三件事：`[AT 23:30]` 真排程、明文令牌接口上闸、发过的视频记标题。**

- **`[AT 23:30]` 真排了**（`lib/markers.js` 新增 `matchAt`、`lib/companion/prompt.mjs` 新增 `readAt`、`lib/companion/app.mjs` 的 `armMoreHook` 先 AT 再 LATER）：11-09 砍过这种写法，之后一直是「能剥、不排、静默丢弃」——她在提示词里以为能用，写了却没反应。现在按钟点排一条定时话头：只认钟点不认日期、那个点已经过了就不排（不擅自挪到明天）、太近按 60 秒；`followup.request(chatId, sec, { long: true })` 把上限放到 24 小时（否则 `followupMaxHours` 默认 12 小时会把 23:30 夹成 12 小时后）。AT 与 LATER 同时出现时 AT 优先。
- **两个会吐令牌的接口上闸**（`lib/companion/app.mjs` 新增 `panelOnly`）：`GET /setup/token` 回明文令牌、`GET /client-config` 带 `?access_token=`，以前只判同源 —— 不带 `Origin` 的请求直接放行，本机任何摸到端口的进程都能读走。现在要自定义头 `x-bubble-panel: 1`；白送的好处是浏览器跨站 `fetch` 带自定义头必须先过 CORS 预检，预检这边不放行，网页脚本拿不到。面板自己的 `jget`/`jpost` 统一带头。
- **发过的视频记标题**（`lib/companion/video-log.mjs` 新增 `titlesFile`/`rememberTitles`/`titleOf`）：记账发生在「真发出去」那一刻，那时不该再联网查标题；所以候选生成时（`lib/companion/adapters/bili.mjs`）就把 `bvid → 标题/UP` 记进 `$DSH_HOME/bubble/video-titles.json`（只留最近 300 条），`app.mjs` 的发送钩子记账时顺手带上。以前「发过的视频」只有一串 BV 号。
- **文档同步**：`docs/ARCHITECTURE.md` 标记表、`docs/FEATURES.md` 已知取舍与「能做什么」全部改回「AT 真排」；导图 HTML 重新生成。
- **测试**：新增 `test/at-marker.test.mjs`（8 条：秒数换算、写法容错、过了点不排、太近按 60 秒、剥离、LATER 不受影响、标题小抄读写与 300 条上限、两个令牌接口的闸），244 绿。

# 0.5.43 — 2026-11-19

**第二轮全盘审计（陪伴核心 + 工具/入站）挑出的真 bug，逐条修掉。**

- **连发合并派发不再能把宿主带下去**（`lib/burst.js`）：`flush()` 是 setTimeout 回调，`dispatch` 是 async，以前既不 await 也不 catch —— 一 reject 就是未捕获拒绝，宿主当致命错误退出（和 11-19 那次 video-look 崩溃同一类）。现在包 `Promise.resolve(...).catch(...)`。
- **限流不再一条消息吃两格**（`lib/inbound.js`）：入口处判一次、I/O 前又判一次，而 `rateLimited()` 一进来就占配额 —— 成员实际只有配置的一半额度。现在成员只在入口占、管理员只在前置占。
- **口味账不再双倍衰减**（`lib/companion/taste.mjs`）：整本账先乘一次 `DECAY`，被打分那条又乘一次（0.98²）。改成直接加 delta；5 分轮也把衰减后的账落盘（以前直接 return，白算）。
- **评分不再反复记到同一批视频上**（`lib/companion/app.mjs`）：`bucket.lastPicks` 消费完立刻清空 —— 以前之后每个用户轮（每轮都带 `[SCORE]`）都会再记一遍同一批，最多把 ±20 灌满。
- **免打扰最后 1 分钟不再丢**（`lib/companion/period.mjs`）：`formatHM` 上限是 24*60-1，`24:00` 存回去变 `23:59`；改成允许 1440。
- **定时话头不会重复触发**（`lib/companion/followup.mjs`）：重排前先 `clearTimeout` 旧的（fire 在飞时 map 里已无自己，cancel 清不到 → T2/T3 同时存在）；`persist()` 的写盘结果交回 `request()`，写失败会 log 并回 `saved:false`。
- **旧版 state.json 迁移只做一半**（`lib/companion/state.mjs` + `lib/companion/tick.mjs`）：迁移只在内存里做，`merge()` 那次读没传 legacyKey → 老权重被塞进 `_default` 幽灵桶、真会话从 w=0 开始。现在 tick 读盘带 `migrate=true`，就地写回。
- **「生成客户端配置」终于带令牌**（`lib/companion/app.mjs`）：`accessToken` 不在 `getConfig` 白名单里（桥特意不放），`bubbleToken()` 以前只查 getConfig → token 配好了这里永远是空，`urlWithToken` 不带 `?access_token=`、SnowLuma 片段里 accessToken 也是空。现在先问 `plainToken()`。
- **settings.json 读坏不再静默清空**（`lib/index.js`）：以前解析失败回 `{}`，接着任何一次保存就把文件覆盖成只剩这次改的几项。现在另存一份 `.broken-<时间戳>` 并告警。
- **转发/卡片/参数三个小口**（`lib/tools.js`）：`qq_send_card` 的 `as_card` 封面以前只判 http(s)（私网/环回也能塞，等于盲 SSRF），改走 `checkedImageUrl`；`qq_send_forward` 超长以前被下游静默截断却回「已发送」，现在截断并回报 `truncated`；`qq_napcat_api` 不再把数组当 params；`bili_pick_video` 补上 `requireAdminCaller`（同类 bili_* 都有）。
- **两个边界**：`wrapUserMessage` 的 `qq` 属性只留数字（以前 userId 原样拼，非规范桥能闭合属性伪造来源）；`splitPlainText` 的代理对保护 `cut > 1` → `cut > 0`（`maxChars=1` 时不再切半个 emoji）。
- **审计提了但故意不修**：`lib/media.js` 里 get_image 解析出的 `file://` 不加媒体目录围栏 —— 那个路径是 OneBot 自己路由出来的（NapCat cache），加了会把「群友发的图」全挡掉；已就地写注释说明。
- **测试**：新增 `test/p2-audit-20261119.test.mjs`（12 条静态守卫），236 绿。

# 0.5.42 — 2026-11-19

**两个「账」的 bug：口味账旧分永不掉、搜索候选补不够。**

- **口味账整本淡出**（`lib/companion/taste.mjs`）：`DECAY` 以前只乘在「这一轮记到的那几条」上，别的条目永远不减 —— 一条 UP 攒到 +20 就再也不掉，等于偏好被永久锁死。现在每记一次分，先把整本账的统一淡出（无候选的轮不受影响）。
- **详情补到 14 条**（`lib/companion/adapters/bili.mjs` 新增 `DETAIL_LIMIT = 14`）：B站 搜索接口不返回时长/播放量，只能逐条查；以前只补前 8 条，前 8 条要是都被门槛筛掉，后面的行没数据也筛不了，结果是「搜到了却没候选」。
- **测试**：新增 `test/taste-decay.test.mjs`（2 条）。

# 0.5.41 — 2026-11-19

**接客户端这件事的普适化：不管你的 OneBot 客户端把令牌放头里还是拼在地址上，都能连。**

- **令牌两种写法都认**（`lib/connection.js` 新增并导出 `requestToken()`）：优先 `Authorization: Bearer xxx`，没有就取 `?access_token=xxx`（含 URL 解码）。
  以前只认头 —— 只会拼 URL 的客户端连上来一律 401，用户看到的只是「一直连不上」，还查不出原因。
- **「生成客户端配置」多给一份带令牌的地址**：`GET /api/bubble/client-config` 多了 `urlWithToken`，通用那段说明改成「能填 token 就填 token，只能填地址就用带 ?access_token= 的」。
- **测试**：新增 `test/reverse-token.test.mjs`（6 条：头优先、大小写与空格、URL 令牌、URL 解码、都没有、坏 URL 不抛）。
- **文档**：`docs/FEATURES.md` 的采样说明改成「按预算分帧，不是 1 秒 1 帧」。

# 0.5.40 — 2026-11-19

**同一次审计的 P1：既存数据会越长越大、两个旋钮是死的、三个开关藏在代码里、几处显示不对。**

- **`history.jsonl` 会滚了**：以前只追加不重写（面板每 8 秒读一次 `/state`，每次整份读，当时已 370KB）。现在超 4MB 滚一次只留最后 4000 行；`readHistory` 只读文件尾部 512KB（从中间截进来时丢掉半截首行）。
- **「缓存留几天」真生效**：`video-look` 的缓存条目里一直记着 `ttlDays`，读的时候却只看配置 → 现在两边取小的。
- **看视频三个开关进配置**（`lib/companion/app.mjs`）：`videoSendDepth`（quick/normal/deep，默认 deep）、`videoDeepOnSend`（准备阶段要不要顺手深看第一条）、`videoSubtitle`；同时把 QQ 侧那批（宫格/帧数/缓存天数/工作目录天数/转写）并进准备器的 `cfg` —— 以前 `prepareBili` 深看时永远用 `video-look` 的硬默认。`bili_pick_video` 工具改成 `videoDeepOnSend: false`（挑候选不该顺手跑一分钟识图）。
- **口味账不再记错人**：`tick.mjs` 的 `lastPicks` 以前只在有候选时覆盖，抽到「说句话」这类轮会继续挂着上一轮的视频；现在每拍都重写（没候选就是空数组）。
- **`[LATER]` 在她自己抽卡开口那轮也能排了**：`noteBubbleMore` 以前只认 `lastInboundAt`（**他**说话的时刻），抽卡轮他多半没说话 → 标记被剥、静默丢弃。现在 `dispatchFollowup` 记 `lastBubbleDispatchAt`，闸门取两者较新的。
- **面板三个框不再「存了又变空」**：`mode` / `port` / `host` 进 `getConfig` + `setConfig`（改完要重启，面板已写明）。
- **forward 模式「监听」那盏灯**：原来恒灰（forward 没有本地监听 socket，`address()` 永远 undefined）→ 现在看连没连上。
- `bili_pick_video` 的关键词游标落盘（`bubble/bili-pick.json`），不再每轮从第一个词开始。

# 0.5.39 — 2026-11-19

**按功能导图做全盘核对，第一批是 P0：五条权限洞 + 两条功能直接失效。**

## 一、防抖合并把成员的话并进管理员轮（提权）

- 症状：群里成员发的话被以 `admin` 身份跑一轮 —— 能写文件、媒体围栏整个不设。
- 根因：`lib/inbound.js` 的 `queueCoalesced` 早就算好了 `entry.role`（全部 admin 才算 admin），但 `fire` 只 `flush(merged, entry.plain)` 两个参数，`entry.role` **算了没人用**；`proceed` 沿用的是**开窗那条消息**的 role。
- 触发：主人与成员在 `debounceMs`（默认 2 秒）内先后说话。
- 修法：`flush(merged, entry.plain, entry.role)`；`proceed(mergedText, mergedPlain, mergedRole)` 里算 `effRole` 并用它去 `burstOffer` / `interceptBusyTurn` / `dispatchFollowup`。

## 二、连发缓冲同款（成员搭上管理员那轮）

- 根因：`lib/burst.js` 每次 `state.role = role`，`flush` 按**最后一条**的身份派发，而 `texts` 里混着成员的内容。
- 修法：改逐条记 `state.roles`，`flush` 时 `roles.every(r => r === 'admin')` 才算 admin。

## 三、陪伴/来料注入的轮恒为管理员

- 症状：群是唯一启用绑定（或对群调 `dispatch`）时，群里会出现一个**完全权限**的轮。
- 根因：`lib/companion/deliver.mjs` 硬写 `'admin'`；`onebotApi.dispatch` 原样透传 role。
- 修法：投递按目标会话定角色（`group:` → `member`，私聊 → `admin`）；`lib/index.js` 的 `dispatch` 挡掉非法值。

## 四、`qq_video_look` 完全没有围栏

- 症状：群成员一轮就能让它「看」`C:\...\任意.mp4`，或 `http://127.0.0.1:8643/`，插件真去跑 yt-dlp/ffmpeg，再把画面描述回群里。
- 修法：本地路径走发文件同一套闸（新拆出 `fencedMediaPath`，`fencedMediaFile` 复用它），URL 走 `checkedImageUrl`（只许 http(s)，私网/环回拒），`depth` 只认 quick/normal/deep。

## 五、主动模式的闸可以绕

- 根因：`qq_proactive_start` 写成「拿不到 callerChat 就放行」（子代理也能开）；`qq_proactive_stop` 一个校验都没有。
- 修法：两个都过 `requireAdminCaller(..., { allowLocal: true })`；`requireAdminCaller` 补「子代理一律不行」，本机 Web 会话仍可用。

## 六、发过的视频照样再发（30 天去重 + 黑名单全失效）

- 根因：写账用泡泡家目录（`$DSH_HOME/bubble/videos.json`），读账却传 `dshHome()` → 去读 `$DSH_HOME/videos.json`（根本不存在）。
- 修法：`prepareBili` 单独收 `bubbleHome`，`readVideos(bubbleHome)`；`lib/companion/app.mjs` 与 `lib/tools.js` 两个调用点都传。
- 验收：实跑一次 `prepareBili`，黑名单 11 条 / 30 天内 3 条一条都没出现。

## 七、字幕通道整条死

- 根因：`lib/video-look.js` 调 `subtitleText(bvid, cred, '', 2000)`，mixin 传空串 → wbi 签名错；`bili.mjs` 又不检查 `p.code`，静默返回空 → 每次都误判「没字幕」，quick 档只剩标题，normal/deep 白跑一次 ASR。
- 修法：`subtitleText` 的 `mixin` 缺省时**自己取 wbi 密钥**签名；接口 `code !== 0` 直接返回空；`lib/video-look.js` 的 quick 档改成「真拿到东西才写缓存」。
- 验收：不传 mixin 实跑，`BV1WnWm6qEdi` / `BV13hWj68ELy` 都在 1 秒内取到真字幕。

# 0.5.38 — 2026-11-19

**两处从崩溃日志里捞出来的毛病：群聊沙箱其实一直没挂上、角色登记队列刷屏还错位。**

## 一、`preset-qq-group` 挂载失败 → 群聊沙箱一直是空的（哥哥 11-19 报）

- 症状：启动日志里一行 `agent preset mount failed (tools fall back to the global layer): tool-todo: invalid config: $.allowParallelInProgress missing required value`。
- 根因：`cordis.patch.yml` 的 `preset-qq-group` 里 `tool-todo` 没写 `config`；新版宿主把这个键改成了**必填**（`dsh-tool-todo/lib/index.js` 里 `z.object({ allowParallelInProgress: z.boolean().required() })`，内置 `standard.patch.yml` 写的是 `true`）。一个插件配置不合法 ⇒ 整个预设挂载失败 ⇒ 工具**静默回退到全局层**。
- 后果（这才是重点）：所谓「群聊沙箱」从加上那天起就没生效过 —— 群里照样能拿到 `ops_bash`、写文件。之前疑惑「为什么群里工具表里还有 58 个」的答案就是这个。
- 修法：`config: { allowParallelInProgress: true }`，并留注释说明为什么不能省。（用 pyyaml 校验过解析结果 `{'allowParallelInProgress': True}`。）

## 二、角色登记队列：刷屏 + 会错位

- 症状：日志每分钟刷若干行 `角色队列里有过期条目（派发后 30 分钟没等到回合），已丢弃: private:…`，几小时几百行；一条崩溃日志里 107 行。
- 根因一（刷屏）：`turn/start` 的清过期循环**每丢一条打一行 warn**，积压上百条就是上百行，把真正有用的行冲掉。
- 根因二（真隐患）：`pendingTurnRoles/Origins/At` 这三条队列只在「派发」时 push、在「回合开始」时 shift。只要出现「派发了但没产生回合」（宿主合并排队消息、回合被别处撤掉但没发 `agent/inbox/spliced`），队列就会**一直变长并错位**——后面的回合会顺手取走前面那条的角色，最坏是普通成员那一轮拿到管理员（能写文件、能往管理员目录发媒体）。
- 修法：
  - 清过期改成**一次一条汇总**，并且同一个会话 10 分钟只报一次（`chat.staleRoleWarnAt`）。
  - 队列加**硬上限 16 条**（`turnRoleQueueMax` 可覆盖，默认 16）：超了从队头丢最老的，宁可退回「成员」这个安全默认。
- 新增 `test/role-queue.test.mjs`（3 条静态守卫：不再逐条打日志、有冷却、上限循环三条队列同步摘）。测试 193 → **196 绿**。

生效：`lib/*.js` 是静态 import、`cordis.patch.yml` 在挂载时读 —— **两处都要重启 DSH 才生效**。重启后怎么算好：启动日志里不再出现 `agent preset mount failed`，跑一天日志里不再出现「角色队列里有过期条目」那一串。# 0.5.37 — 2026-11-19

**修一次会把整个 DSH 打死的崩溃：看一条已经删掉的 B站 视频**（哥哥 11-19 报「应用无法启动或已意外停止」）。

- 事故链：`lookVideo()` 里下载是**提前开跑**的（为了和拉字幕并行），紧接着还要 `await` 元信息和字幕。那天看的是一条 `code=62002 稿件不可见` 的视频：元信息失败（被 catch 住、只打日志），但下载那个 promise 先 reject 了 —— 此时没人接 ⇒ 宿主把**未处理拒绝**当成致命错误，进程直接退出（`dsh: fatal load failure`），随后才有人 `await` 它，所以日志里还跟着一句 `PromiseRejectionHandledWarning`。
- 修法一（根因）：下载结果**当场兜住**成 `{ok,file|error}`，`await` 之后显式 `if (!got.ok) throw got.error`。任何调用方（工具 / 准备器 / 以后新加的）都不会再看到悬空的拒绝。
- 修法二（少走弯路）：`62002 / 稿件不可见 / 啥都木有 / -404 / 不存在` 这类错，**不再去试 yt-dlp**（它也一样下不动），直接报「这条 B站 视频看不了：…」。
- 修法三（说人话）：缺 yt-dlp 时按来源分开报——B站 说「B站 直连没下成，兜底的 yt-dlp 也没装」，站外保持原话。
- 新增 `test/video-download-guard.test.mjs`（3 条，钉住「当场兜住」「不可见不试 yt-dlp」「报错分两种」）。测试 190 → **193 绿**。

# 0.5.36 — 2026-11-15

**接入从「翻三个页手抄两串东西」变成「首页填三格 + 点一下拿现成配置」**（哥哥定：主人 QQ / 工作区 / 表情包目录填一次就不动，直接塞进首页必做清单；要重启的写明）。

- 首页「必做清单」改成**能就地干活**：主人 QQ / QQ 会话工作区 / 表情包目录三项后面直接给输入框和「保存」，回车即存。新增 `POST /api/bubble/quick`，只认这三项，都走 `setConfig`（内存热生效 + 落 `settings.json`，重启还在）；主人 QQ 只收 5~12 位数字，填错当场拒、不打进配置。校验抽成 `quickEdit()` 纯函数，好单测。
- 清单底部写明：**这里改的立刻生效；改 `cordis.patch.yml` 里的底层项、或换了插件版本，才要重启 DSH。**
- 新增「**生成客户端配置**」：`GET /api/bubble/client-config` 按当前端口和 token 拼出 SnowLuma 的 `networks.wsClients` 片段、NapCat 系的反向 WS 片段，面板上一键复制；另附「其它 OneBot v11 客户端只要地址 + token」的说明。省掉最容易填错的一步。
- README 顶部「三分钟装好」整段重写成**客户端无关**的六步（装插件 → 重启 → 开面板填三项 → 接客户端 → 点亮三盏灯 → 验一句），并新增两张小表：「**什么时候要重启 DSH**」（面板设置不用 / 换版本要 / 改 yml 底层项要 / 群里换预设发 `/new`）与「NapCat 系客户端的额外门槛」（管理员、偏移表版本、VC++ 运行库三条，跟插件无关，单独一段）。
- 顶部版本号从 0.5.16 更正到 0.5.36（此前一直没跟着改），中英同步。
- 新增 `test/setup-quick.test.mjs`（5 条：三项映射、不认识的键一律拒、QQ 号格式、路径原样、`setConfig` 白名单包含这三项）。测试 185 → **190 绿**。

# 0.5.35 — 2026-11-15

「第一次用」那块和面板上所有还会把人往 NapCat 上引的话，一起改成「QQ 客户端」的口径（现在可以是 NapCat / SnowLuma / 任何 OneBot v11 客户端）。

- 「必做清单」去掉 **NapCat 目录** 这一项（`lib/companion/app.mjs` 的 `readSetup`）：起客户端不归插件管，连没连上由「QQ 连接」卡和三盏灯报。清单剩五项：主人 QQ / 工作区 / 表情包目录 / 绑定会话 / 事件池。
- 「第一次用」卡标题改成「第一次用（QQ 接不上先看这里）」，三步重写：①让你的 QQ 客户端登录（NapCat / SnowLuma / 任何 OneBot v11 客户端都行，起哪个不归插件管）②在那个客户端里加「反向 WebSocket 客户端」，地址与 token 照抄 ③三盏灯都亮了再打开「启用」。
- 复制 token 的提示、读不到连接状态时的提示、「QQ 机器人」总开关的说明，全部去掉「NapCat」专指（总开关只说「如果客户端是插件自己拉起来的，连它一起停」）。
- 设置页「连接」组的字段文案：「反向 WebSocket（客户端连本插件）」「正向 WebSocket（插件连客户端）」「访问令牌：与 QQ 客户端那边填的一致」；分组说明改成「QQ 客户端桥接参数（NapCat / SnowLuma / 任何 OneBot v11 都行）」中英同步。
- 新增回归测试一条（清单里不许再有 NapCat 目录、五项顺序固定）。测试 184 → **185 绿**。

# 0.5.34 — 2026-11-15

**去掉默认的「安全模式」，回到原版 onebot 的行为**（哥哥定：这套沙箱不想当默认，保留成可选）。

- `groupPreset` 默认 `'qq-group'` → `''`：留空就按 `agentPreset` / 部署默认预设开会话，跟群里其它会话一样。填了名字的那条校验不变（解析不了仍然 fail-closed，不悄悄退回完全权限）。
- `dmRestricted` 默认 `true` → `false`：私聊只认管理员（`adminUsers` / `ownerQQ`），白名单里的其他人进不来私聊——这本来就跟原版一致。打开才是「白名单能私聊、但进受限预设」。
- `groupPolicy` 默认 `'allowlist'` → `'open'`（跟 zod 原默认一致；实际能进哪些群仍由 `groupAllowFrom` 白名单卡）。
- `lib/registry.js` 撤掉「`groupPreset` 留空就拒绝开会话」那个分支（11-14 审计为 fail-closed 加的，现在按哥哥的意思不再需要）。
- 三处默认值同步：`lib/index.js`（zod）、`lib/settings-remote.js`（`SCHEMA_DEFAULTS`）、`lib/client.js`（面板 `DEFAULTS`）；面板「私聊白名单也用受限预设」改名「私聊白名单进受限预设（可选的安全模式）」并重写说明。
- 新增 `test/policy-defaults.test.mjs` 4 条：schema 三个默认值、面板快照与 zod 一致、留空不再拒绝、默认配置下群聊放行 / 私聊只认管理员。测试 180 → **184 绿**。

**「NapCat / QQ 登录」卡改成「QQ 连接」卡**（现在 QQ 不再固定走 NapCat，能连上就行）。

- 主行只报连接本身：连上了 → `连上了：QQ 3490240357，能收发`；没连上 → `还没连上：QQ 客户端登录后会自己连过来，这边不用点按钮`；读不到 → 灰字写「/setup 和 /napcat 都没回话」。旁边保留「关掉 QQ」总开关。
- NapCat 那一整套（启动 / 重启 / 看二维码 / 自动拉起 / 自动恢复 / 显示控制台 / QQ 版本自检 / 二维码图）收进「NapCat 设置（可选后端）」折叠，**默认收起**，旁边一句「用 SnowLuma 或别的客户端就不用管这里」。
- 「第一次用」卡的三盏灯不再拿「NapCat 在不在跑」顶替：读不到就灰灯 + 原因（听没听 8643、token、连没连上），文案改成「等 QQ 那边连过来」「多半是 QQ 没登录，或者客户端没连过来」。

# 0.5.33 — 2026-11-15

- 新增 `openChatGroups`（设置页「主动 → 一直随意聊的群」）：名单里的群**恒开随意聊**——每条消息都接、不受 `openChatMaxMs` 限制、没有到点收尾、重启后照样开着。一行一个群号，纯群号与 `group:xxx` 两种写法都认，空白项跳过。
- 判据收口在 `openChatActive(chatId)`：先查常驻名单，再比临时窗口。常驻群调 `startOpenChat` 直接返回 `0`（不开窗、不挂计时器），所以不会残留一个「到点收尾」的矛盾状态。
- 常驻群里说「关闭 / 停止 随意聊聊」**不生效**（只记一行日志）——要关得在设置里把群号删掉，免得出现「说了停、其实还在接」。
- 顺带修：`setQqOff` 打开 QQ 总开关时调 `autoFlags()` 会 `ReferenceError: autoFlags is not defined`（运行中的旧代码里那个绑定取不到），改成 try/catch + 按 `config.napcatAutoStart` 兜底。
- 新增 `test/openchat.test.mjs` 6 条（名单两种写法、没配名单时行为不变、常驻不开窗、普通群仍受 20 分钟上限）。测试 174 → **180 绿**。
- `docs/ARCHITECTURE.md` §3.4 补一张「临时窗口 vs 常驻名单」对照表。

# 0.5.32 — 2026-11-14

- 加 `qqDirFromLauncher(napcatDir)`：NapCat 目录下有 `QQPath.txt` 时，版本自检读那台 QQ，而不是永远查注册表里的默认安装。**没有这个文件就照旧**（本机已停用，文件改名 `.off`）。
- 背景：试过「整份复制一份老版本 QQ 专给 NapCat 用」，QQ 启动会校验安装完整性、判「已损坏」，方案废弃；代码留着是为了以后真需要专用安装时能接上。

## 0.5.31 — 2026-11-14

NapCat 上游删库、不再跟着 QQ 发版之后的**保险**：让「QQ 版本对不上」这件事从「悄悄连不上」变成「面板上写着为什么」。

背景：NapCat 每个 QQ 构建靠一份内存偏移表工作（`napcat.mjs` 里 `"9.9.36-53644-x64": { send: "C3EE2F", recv: "24A6355" }`），QQ 自更新到表里没有的构建，就可能注入失败——而且没有任何提示。表外版本一律按「未验证」表述，不吓人。

- `lib/napcat.js` 新增四个纯函数：`supportedQqVersions(napcatDir)`（从 `napcat.mjs` 扒出认得的构建，按 mtime 缓存）、`qqVersionInfo(qqDir)`（读 QQ 的 `versions/config.json`）、`judgeQqVersion(cur, list)`（`ok` 为 `true/false/null`，`null` = 看不出，附 `newer` 方向）、`qqVersionHint(state)`（一句能照做的人话）。两边写法不同（QQ 是 `9.9.33-52230`，NapCat 表里是 `9.9.33-52230-x64`），比较前统一抹后缀。
- `lib/index.js`：`qqInstallDir()` 从注册表 UninstallString 问 QQ 安装目录（和 `launcher.bat` 同一个来路，问不到回空串，不猜盘符）；`qqVersionState(napcatDir)` 合成一份状态；挂载时打一条日志（认得 → info，不认 → warn 带照做建议）；`napcatStatus` 多回一个 `qqVersion` 字段。
- `lib/client.js`：「NapCat / QQ 登录」卡多一行——认得就写「QQ 版本 X：这台 NapCat 认得」，不认就红字提示钉版本或换后端，看不出来就说看不出来（不吓人）。
- `test/napcat-version.test.mjs` 6 条：后缀归一、新旧方向、看不出来时闭嘴、提示里带照做方法、注册表解析、读不到表不抛。
- 这台机当下的处置（不是代码）：`versions\config.json` 的 `curVersion` 钉回 `9.9.33-52230` 并给该文件加了「拒绝写入」的 ACL（QQ 自己改不回去）；`NapCat 目录（本机为 `<napcatDir>`）` 已整份备份到 `本机备份目录下的 NapCat.Shell-20261114`。

## 0.5.30 — 2026-11-14

把「面板读不到状态」这类问题从「靠猜」变成「看得见」：

- `lib/companion/origin.mjs`：判定原则改成**只挡明确的公网来源**（真实 http(s) 且主机不是本机），其余一律放行 —— 没有 Origin（同源 GET、curl）、`Origin: null`（同源沙箱）、`dsh-app:`/`app:`/`file:` 等本地壳、同 Host、回环/私网地址都算自己人。公网页面仍然拒，`Origin: null` 且 `Sec-Fetch-Site: cross-site` 也拒。
- 403 的响应体带上 `why` 和 `seen`（真实看到的 Origin / Host / Sec-Fetch-Site / Referer），面板上直接显示「面板是从 X 发来的，宿主在 Y」，不用再来回问。
- `lib/client.js`：403 不再一律显示「只接受本机同源」，改成显示服务端那句话；任何 4xx/5xx 都会把失败 URL 写进 `C:Usershb109.dsh/bubble/client-errors.log`（`where: "http 403"`）。

## 0.5.29 — 2026-11-14

修 0.5.26 那条 CSRF 加固把面板自己挡在门外的错：

- 0.5.26 的 `sameOriginOk` 比的是「Origin 与 Host 字符串相等」，于是桌面壳（`Origin: dsh-app://app`）和用局域网地址（`192.168.x.x`）打开的面板全被 403，界面上只显示「读不到状态：HTTP 403」。
- 判定抽到 `lib/companion/origin.mjs`：`dsh-app:`/`app:`/`file:` 等本地壳 scheme 放行；Origin 主机等于 Host 放行；两边都是回环/私网地址（`127.*`、`10.*`、`172.16-31.*`、`192.168.*`、`169.254.*`、`*.local`）放行；没有 Origin 时看 `Sec-Fetch-Site`；剩下的一律要 `x-bubble-token`。公网页面（`https://evil.com`）仍然进不来。
- 新增 `test/origin.test.mjs`（4 条）；403 的提示文案改成说明「来源没被认出来」，不再只说「只接受本机同源」。

## 0.5.28 — 2026-11-14

修一个把设置页整块弄没的错（0.5.26 引进的）：

- `lib/client.js`：`SettingsOverrideCard`（0.5.26 新加的「面板存的值压着配置文件」卡）
  被写在 `BiliPanel` 的函数体里，却在 `ExtQqSection` 里 `h()` 它 —— 浏览器渲染时
  `ReferenceError: SettingsOverrideCard is not defined`，React 把整棵子树拆掉，
  表现就是「QQ 通道 → 设置」整页空白，而服务端接口全是 200、日志里什么都没有。
  已把这张卡提到模块作用域。
- 新增 `scripts/client-scope.mjs` + `test/client-scope.test.mjs`：按「函数作用域链」
  静态检查 `lib/client.js` 里每个 `h(SomeComponent)` 是否真看得见那个组件，
  并且自带一条「拿这次事故的形状喂自己」的自检，避免检查器本身失效。
  验证：对 0.5.27 的 `lib/client.js` 报 1 条（正是 `SettingsOverrideCard`），对修好的报 0 条。

# 更新日志
## 0.5.27 — 2026-11-14

清 `docs/ARCHITECTURE.md` §14「已知未修」里那批小毛刺，外加修掉 0.5.26 自己引进的一个回归。

- **（回归，0.5.26 引进的，这条最要紧）** 设置页存的值全被当成「类型不对」丢掉：`settingTypeOk` 那版用的是 `Config.safeParse`，而宿主用的是 `@deepseek-ai/schemastery` —— 它**没有 `safeParse`**，调用直接抛错被 catch 成「验不过」，于是 `settings.json` 里每个键都在启动时被丢弃（`/settings` 里能看到 `applied: 0`、12 个键全在 `droppedKeys`）。面板存的视觉模型、关键词、表情包目录、群能力那几项等于**一个都没生效**。现在改成逐键验「字段 schema 跑得通 + 种类与默认值一致 + 数字有限」，并补 `test/settings-type.test.mjs`（好值必须过、坏值必须挡、键名改了就报）。
- **关键词冷却吃在丢弃之前**：群聊关键词命中时立刻记冷却，可这条消息后面还可能被限流、被判成空内容丢掉 —— 丢掉了也照样冷却。现在挪到「真要投递」那一步之后才记。
- **`setConfig` 不做类型校验**：类型不对的值（字符串、`NaN`）直接进内存，当时不报、之后静默失效、重启又变回去。现在同一把尺子验一遍，验不过丢弃并 warn 记名。
- **`[HOLD]` 太凶**：以前正文里出现 `[HOLD]` 三个字就把整轮按住 —— 她只是在聊「这个标记怎么用」也会被吞。现在只认「独立成行」或「在结尾」的写法（`lib/markers.js` 新增 `hasHold()`，配 `test/hold.test.mjs`）。
- **图额度按条不按轮**：连发几条各带一张图、又被合并成一轮时，每条都按自己的额度放行，总数会超。现在按一个短窗口（`debounceMaxMs × 3`，最少 60 秒）记「已经放进来几张」，后面的消息额度相应减掉，超出的走原来的「图太多了」提示。
- **存配置一律重排定时器**：改个阈值也 `restart()`，正在等的那一拍被推后。现在只有「节拍本身」变了才重排（开关 / 每套的 `tickMinutes` / 绑定集合 / B站 监看），其余参数 tick 每拍现读，不碰定时器。
- **`/cue/preview` 坏 JSON** 以前掉进通用 catch 报「内部错误」，现在回 400。
- **`ChatRollsCard` 乐观更新不回滚**：存失败时界面还显示改好了，刷新又变回去。现在失败写回旧的那份，提示「没存上（已退回原来的）」。
- **`queueNoticeEnabled` 是死键**：`lib/bridge.js` 一直在读，schema 里却没有 —— 说了有开关其实打不开。补进 schema（默认关）并透传。
- 仍然保留、有意的（不是 bug）：`/setup/token` 回明文但只给同源；`vision*` 与 `videoVision*` 两套分开是有意的（单图 3k/40 秒、宫格 8k/180 秒）；`guessNapcatDir` 在没配 `napcatDir` 时会猜常见盘符（猜中要有 `launcher.bat`，且只在没填时生效）；`[LATER]` 的闸门要求「他 3 分钟内说过话」。

`npm test` **162 绿**、`guard-publish` 通过（122 个文件、17 个工具）。

## 0.5.26 — 2026-11-14

按外部《泡泡插件_功能体检_2026-11-14》报告逐条修的一批：安全 4 条、静默失败 8 条、体验一致性 10 条、卫生 4 条（D6 待定、C4 只做提示）。凡是「以前悄悄失败、现在会说话」的都在这里。

### 安全
- **A1 排队队列会错位**：`pendingTurnRole/Origin/At` 三条队列只在 `followup()` 成功后才知道成功；抛错时中间那几行已经 push 了，后面每一轮的角色/来源都往前错位。现在抛错回滚三条队列、`turn/start` 按 `turnRoleTtlMs`（30 分钟）丢掉过期队头、`agent/inbox/spliced` 被取消时按条数一起摘。
- **A2 `/api/bubble` 写路由没有来源校验**：CSRF 一个请求就能改配置、发消息。现在带 `Origin` 必须同 host、没 `Origin` 认 `sec-fetch-site: same-origin|none`、两者都没有必须带 `x-bubble-token`（= 通道 token）。
- **A3 子代理能借主人身份外发**：`resolveChat` 只查「目标会话在不在白名单」，不查「谁在发」。现在按调用者会话反查，子代理顺着 `session.meta.parentSession` 找一层，找不到祖先就按匿名处理（`qq_napcat_api` / `bili_*` 同样收紧）。
- **A4 面板说「群聊策略＝开放」其实拒收**：`groupPolicy` 在别处默认 `allowlist`，只有面板与设置快照还写 `open` —— 显示与真值不一致，想改成开放时又因为「和快照没差异」永远存不进去。统一成 `allowlist`。

### 静默失败
- **B1 投递失败也照记**：`window/todayCount/lastTriggerAt` 全吃了，界面报「发出去了」、追聊当场作废、B站 来料被当成已提。现在只有真发出去才记，返回值带 `ok/error`，追聊按 60 秒重排。
- **B2 分数被吞**：`biliWeight:false` 的来料与追聊轮直接 return，`scores.json` 里那条分没人消费，下一轮又被结算第二次。现在早退前先把分「核销」掉。
- **B3 B站 监看被设置页重置**：每次保存都 `bili-watch.start()`，180 分钟计时器归零。同分钟不再重启。
- **B4 收件箱写失败也报成功**：`pushInbox` 返回 0 时现在明说 `inbox-failed`，不让 bili-watch 记「已投递」。
- **B5 `[HOLD]` 把插件自己的提示也吞了**：`sendToChat` 对一切出站调 `bubbleHold`。现在只按住「她想说的话」，命令回执/状态提示/报错带 `{ system: true }`（7 处）。
- **B6 `/retry` 重发的是追聊那句**：`dispatchFollowup` 会覆盖 `lastUserMessage`。现在只在他自己说话的那一轮更新。
- **B7 主动模式被当成主动抽卡**：`proactive` 派发没标来源 → 回合结束时按「她主动开口」扣分。现在链路带上 `proactive`，结算/窗口判定都认。
- **B8 限流查得太晚**：识图、OCR、下载、展开引用全干完才限流。提前到命令处理之后、识图额度之前（顺带修掉「每条消息吃两次配额」）。

### 体验与配置一致性
- **C1 主动窗口内的回复被切块**：出站按窗口状态判「这条是主动派发的」，所以主动模式下她的回复被切成多条。改成按「这一轮是谁起的」判（`isProactiveTurn`）。
- **C2/C3 面板值永久压过 `cordis.patch.yml`**：现在逐键过 schema，类型不对的丢弃并记名；启动时 warn「这些键被设置页存的值压着」；设置页底部新增「面板存的值压着配置文件」卡，能看、能一键清掉（`GET /settings`、`POST /settings/clear`）。
- **C5 预设写错就静默降级**：群聊/受限私聊都 fail-closed，只有管理员私聊和 Web 会话悄悄「没有预设」开会话（没人格、工具按全局层）。现在同样拒绝并说清去改哪里。
- **C6 Web 会话发不了工作区文件**：拿不到 chatId 就没有 workspace 根 → 「生成一张图发到 QQ」必被围栏拒。本地会话（非 QQ、非子代理）现在把自己的会话工作区补进围栏根。
- **C7 开「随意聊聊」会吞掉那句话**：开窗后直接 return，只递一句 60 字旁白。现在照常投递原话，把「窗口开了」并进正文。
- **C8 防抖合并重复包装**：连发 3 条 = 3 份记忆块 + 3 层 `<user_message>`。现在只拼用户正文，包装/记忆/前缀各出现一次（`lib/inbound.js` `mergeWrappedParts`）。
- **C9 非管理员刷命令能刷屏**：命令回执在限流之前发。现在非管理员的命令先过限流。
- **C10 批量 `/run` 恒显示「没动」**：批量分支补 `ok` 与 `sent`。

### 卫生
- **D1 `/card` 空参也真发**：缺 chatId / url / bvid 现在回 400，不再拿第一个绑定兜底（体检时误发过一条空卡片）。
- **D2 `/reset` 不清分数**：`scores.json` 里的旧分下一轮又被补回去。现在一并清掉，写盘失败则 `ok:false`。
- **D3 归零被在飞的那一拍撤销**：新增 `bubble/resets.json` 记归零时刻，tick 收尾时若归零更晚就让这一拍作废。
- **D4 写盘返回值被吞**：`writeBuckets` / `/cue` 保存现在接返回值，失败回 500 而不是「已保存」。
- **D5/D7/D8**：删掉 devDependencies 里残留的 `vitest`（`npx vitest` 会全红，误导入口）；`guard-publish` 的扫描集改为从 `package.json` 的 `files` 推导（现在 123 个文件，之前漏了 `bin/`、`assets/` 等）；「29 键」注释统一成 31 键。
- **C4（只提示，不换人格）**：老会话 resume 只认历史里记的预设，改 `groupPreset`/`dmRestricted` 对它不生效。按体检建议不强行换（那会像被偷换人格），改为每条会话警告一次「还挂在老预设上，要换请 /new」。

新增 `test/coalesce.test.mjs`（5 条）。`npm test` **155 绿**、`guard-publish` 通过（123 个文件、17 个工具）。

## 0.5.25 — 2026-11-14

按「冷审计」（专看 followup / chatroll / taste / ledger / proc / bili 适配器这些边角模块）修的 11 处。多数是「一次失败就永久失效」和「竞争写回」这类平时不显、出事很难查的问题。

- **追聊排程会永久蒸发**：`[LATER 20]` 到点那一拍如果撞上 `busy`（正在跑别的回合）或 `quiet`（免打扰），以前只记一行日志就丢了 —— 她说了「等会儿再聊」，然后永远不聊。现在按原因分开重排（busy 90 秒 / quiet 10 分钟 / off 5 分钟 / notyet 1 分钟 / nochat 5 分钟），最多重试 12 次，日志写明「这一拍没跑成，N 分钟后再试」。
- **关掉再打开，追聊全丢**：`restart()` 的开启分支没有调 `followup.restore()`，pending 里的排程重启后不会 fire。补上；`restore()` 同时跳过已经在计时里的 chatId（避免两个定时器抢同一个会话）。
- **一拍结算两次 / 重置被复活**：`tick.mjs` 的 `merge()` 会把内存里的整份快照写回盘，盖掉同一时间 `turn/end` 写的 `lastSettleAt`（→ 同一轮 `[SCORE]` 结算两次），`/reset` 之后也会被复活。现在只合并「这一拍自己拥有的键」（涨权、窗口、计数、游标），结算键取盘上较新的那个。
- **`[LATER 30分钟]` 不排队还漏进聊天框**：陪伴侧解析认中文单位，QQ 侧的闸门与剥离只认 `m|s`。新建 `lib/markers.js` 一份正则三处共用（解析 / 闸门 / 剥离），`[AT hh:mm]` 不认但会被剥掉。
- **查不到进程 = 没有进程 → 双开 NapCat**：`lib/proc.js` 的 `run()` 把 tasklist 失败当空串，`waitGone` 于是判定「都死了」，重启时再拉一个新的，两个 NapCat 抢同一个号。现在失败返 `null` 并逐层区分「不知道」：`findNapcat` 回 `unknown:true`、`waitGone` 抛错，`napcatRestart` 见 unknown / 杀不掉任何一棵就停手，不再 spawn。
- **`videoMaxSec: 0`（不限）变成最严的 ≤61 秒**：`Math.max(minSec+1, 0)`。改成 `0 → Infinity`；播放量门槛同类的 `x.play === undefined` 永不成立也一并修掉。
- **账本滚动会整本丢**：`ledger.mjs` 的 `rollIfBig()` 直接对原文件 `writeFileSync`，写到一半崩了就没了。改 `.tmp` + rename。
- **来料重复投递**：`dropInbox()` 忽略 `writeAll` 的返回值，落盘失败时同一批「B站 有动静」会再投一次。现在落盘失败就当没删。
- **`state.json` 写失败会抛进 tick**：`writeJson` 包了 try/catch 返回 false。
- **同毫秒撞 id**：`chatroll.mjs` 用毫秒时间戳当 roll id，同毫秒两条会被去重吞掉。改成时间戳 + 随机后缀。
- **嗓子离线时把 meme 一起扔**：`pickRoll` 先掷后过 voice 闸门，掷中语音（离线）就整轮什么都不塞。现在先问嗓子在不在，不在就把 voice 槽剔除再掷。
- **口味账：5 分的条目会被当旧账清掉**：`bumpTaste` 在 delta=0 时直接 return，`at` 不刷新 → `trim()` 按 `at` 裁到 400 条时，常被推但她从不评价的 UP 会先被删。现在 0 分也刷 `at`（只刷已有条目）。
- **挑视频只会翻第一页**：搜索固定 `page:1`、热门只取一页 → 发得多了，第一页全在「发过」账本里，候选被过滤光，表现成「找不到视频」。现在按需翻 3 页（攒够 `videoPerRound × 4` 就停），热门翻 2 页。
- 新增 `test/markers.test.mjs`（5 条：中文单位、分钟/秒换算、`[AT]` 只剥不认、剥离干净、连调不残留 lastIndex），`npm test` **150 绿**、`guard-publish` 112 文件/17 工具。

## 0.5.24 — 2026-11-14

第三份只读审计（群聊/私聊「何时开口 + 权限分级」）翻出来的问题。两处是「借机器人的手做越权的事」，一处是安全降级。

- **P0 群成员能让机器人往主人私聊发东西**：所有发送类工具（`qq_send_image` / `qq_send_voice` / `qq_send_video` / `qq_send_file` / `qq_forward` / `qq_send_card` …）都走 `resolveChat`，而它只校验「目标会话在不在白名单」，不看「谁在发」。群里那轮让模型把 `chat_id` 写成 `private:<主人>`，就能往主人私聊发图/文字/卡片。现在 `resolveChat` 会拿调用者会话反查一次：不是管理员就只能发回自己这条会话（Web 会话没有 QQ 映射，照旧放行）。
- **P1 主动模式谁都能开**：`qq_proactive_start` 挂在每个 agent 上，群成员一句「开个主动模式」就能让机器人**绕过「群里必须 @」**、按主动模式给更多图额度，甚至把黏人挂到别的会话上。现在只认主人/管理员。
- **P1 群聊预设留空 = 悄悄退回完全权限**：`groupPreset` 显式留空时，`resolvePresetId` 以前是「跳过这段」→ 落到默认预设（完全权限），跟私聊留空 blocked 正好相反。现在群聊留空也 blocked。
- **P1 面板改「主人 QQ」不生效**：`ownerQQ` / `allowEnvOverrides` 不在 `POLICY_KEYS` 里 → 改了主人 QQ，policy 不重算，新主人私聊被拒，而 @主人 判定和会话映射已经按新值走。补进对账表。
- **P1 私聊连发 3 张只认最后一张**：图片预算只按「主动模式 / 被 @」分，私聊走 `mentionMaxImages`（默认 1），跟「主动模式 / 私聊默认 3 张」自相矛盾。现在私聊也给 `maxImagesPerTurn`。
- **P2 @全体成员不再算「@本鱼」**：以前任何成员一条 `@all` 就能无条件把机器人叫醒、绕过「必须 @」；现在只认点名。
- **P2 关键词冷却加范围**：`groupKeywordCooldownMs` 没有下限，负数 / NaN 会让关键词永久失效。
- **安装说明补第三条 insert**：README「方式二 / 手工形态」只写了两行，照做的话新群会话会全部被拒（缺 `preset-qq-group`）；模板头注释同步，并加一段说明「群聊 preset 解析不了 = 拒绝开会话，这是有意的」。
- 新增 `test/mention.test.mjs`（3 条：@本鱼算、@all 不算、CQ 串同理），`npm test` **145 绿**、`guard-publish` 111 文件/17 工具。

## 0.5.23 — 2026-11-14

一次只读审计翻出来的四个真洞（全是发文件围栏，哥哥 m23792「检查一遍有没有bug」）。三条是 P0，都能让**群成员**把不该发的东西发进群。

- **P0-1 会话内容能发出去**：成员回合的产物目录原来整块放行 `$DSH_HOME/storages` 和 `$DSH_HOME/cache`，而 `storages/session_projcache/sessions/<uuid>.json` 是会话原文、`cache/attachments/request-images/*` 是跨会话的请求附件。现在产物目录只留 `mediaDir` 和 `$DSH_HOME/media`，并把上面这两个子目录 + `storages/dsh-context` 写进硬拒清单（**管理员也拦**——这是聊天内容，不是产物）。
- **P0-2 B站 登录态能发出去**：`$DSH_HOME/bubble` 曾是产物目录，而 `bubble/bili/bili_credential.json` 就躺在里面（sessdata / bili_jct / buvid3），文件名又没命中旧的正则。现在 `bubble` 不再整体放行，`bubble/bili` 进硬拒，文件名正则补上「前缀 + credential」这种写法（`bili_credential.json`、`my-credentials.yml`）。
- **P0-3 不认识的 session 被当成管理员**：`mediaSendRoots` 原来直接信 `canEditFiles()`，而它对「不在 bySession 里的 session」返回 true（Web 会话、QQ 会话起的子代理、换映射那一瞬）→ 围栏整段跳过。现在先确认这条 session 真是一条 QQ 会话，不是就按**成员**处理（跟注释里写的 fail-closed 一致）。
- **P1-1 「文件不存在」会泄露目录清单**：`fencedMediaFile` 在 realpath 失败时先列同目录前 20 个名字，硬拒和围栏都在后面 → 群成员发一个 `~/.ssh/id_rsa` 之类不存在的名字，就能看到那个目录里有什么。现在列名字之前先过同样的硬拒 + 围栏。
- **P1-2 系统临时目录**：`%TEMP%` 原来整体给成员（里面有宿主的重启日志、helper 脚本、第三方 `*.tmp.node`），现在不再放行。
- **P1-3 插话串权限**：`newMessagePolicy: steer` + `autoSteerPolicy: all` 时，群成员的文字能插进**管理员那一轮**（角色按回合冻结，插进去就带着管理员权限跑）。现在「当前这一轮是管理员起的」时只认管理员插话，别人的消息照旧排队。
- **P2**：`fileToBase64(p, max, null)` 不再抛 `TypeError`（只认真数组）；`maxBytes <= 0` = 不限（原来 0 会把每张封面都判成太大）；`fencedMediaFile` 兼容老写法（直接传数组）；`dshHomeDir()` 现在 `resolve()`，`forbiddenReason` 入口也 `resolve()`，`..` 折不出来。
- 新增 4 条回归测试（会话内容第二份拷贝、credential 文件名、成员根目录里没有 storages/cache/temp/bubble、productRoots 只剩媒体目录），`npm test` **139 绿**、`guard-publish` 111 文件/17 工具。

### 同一批：设置面板与配置落盘（第二份只读审计）

- **P0 面板每次保存整单被拒**（0.5.15 自己带进来的）：`dmRestricted` / `restrictedPreset` 加进了 QQ 面板，却没进 `lib/settings-remote.js` 的白名单 → 客户端每次提交都带两个「不认识的键」，宿主 `validatePatch` 直接抛「未知设置键」，**整单一个键都不写**；`dmRestricted` 还显示成「关」而运行时是开。三处键表（服务端 `BOOLEAN_KEYS`/`STRING_KEYS`/`SCHEMA_DEFAULTS`、客户端 `configSchema`/`patchSchema`/`DEFAULTS`）已补齐。
- **多行框全是假的**：`normalizeQqValue` 没有 `lines` 分支 → 「可以发出去的文件夹」这类字段读回来是 `String(数组)` 拼的逗号串，填两个目录再失焦就写回一条带逗号的假路径。现在数组原样、字符串按换行切。
- **`visionMaxTokens` 一直不存在**：面板、`setConfig`、`getConfig` 三处都有它，schema 里却没有 → 存进 `settings.json` 也被 `apply()` 的「配置里没这个键就跳过」丢掉，重启静默回 3000。补进 schema。
- **文本框清空存不进去**：客户端空串直接 return、服务端 `writeValue` 把空串判成「没填」→「人格改回默认」「表情包目录清掉」都做不到。现在文本类字段的空串 = 明确清空（其它类型仍然「空 = 不改」，免得把开关/数字打回默认）。
- **坏 JSON 不再静默**：`readBody` 原来把解析失败当成 `{}`，`POST /cue` 会把话头重置成默认**并落盘**。现在写路由（`/config`、`/cue`、`/ext`、`/rolls`）遇到坏体会回 400 且什么也不改。
- **`POST /config` 不再吃空配置列表**：`{"profiles": []}` 以前照收 → 下次读配置走「默认两套」分支、绑定全指向不存在的 `p1`，同请求带 bindings 还会 `cfg.profiles[0].id` 直接 TypeError。现在空列表忽略，`profileId` 兜底。
- **`config.json` 读坏了留副本**：解析失败原来静默回默认，接着任何一次保存就把默认值盖上去（`bubble/` 里已经躺着 5 份 `config.json.bak-*`）。现在先另存一份 `config.json.broken-<时间戳>` 并打日志；`writeConfig` 写 `.tmp` 或改名失败时返回 `false`，接口回 500 说明「这次改动没生效」，不再假装成功。
- **设置组读不到时说原因**：`loadExt` 原来是空 `catch`，接口一挂，页面上那几组设置全变成「读不到这组设置：undefined」。现在把真实原因带到卡片上。
- `getConfig` 补上 `mediaDrawDirs`（`setConfig` 早就有，两边不对称）。
- 新增 `test/ext-settings.test.mjs`（3 条：`lines` 两种读法、文本框清空、非文本空值不改），`npm test` **142 绿**。

## 0.5.22 — 2026-11-14

「读的配置从来没透传」这一类 bug 的修法与自查工具（哥哥 m23792「检查一遍有没有bug」）。

- 真 bug：`/api/bubble/state` 的 `access.allowFrom` 一直读 `bridge.deps.config.allowFrom`，而 `allowFrom` 是 `resolvePolicy()` 算出来的，config 字面量里根本没有这个键 → 面板的「私聊白名单」永远显示 0 个、`dmAllowCount` 恒为 0。改成先读 `policy.allowFrom`，读不到再退回 config。
- `lib/bridge.js` 的 `mediaSendRoots` 传 `mediaDir` 时改用 `this.deps.media?.dir`（媒体库自己的真实目录），config 里那个同名键只是顺带透传。
- 这次同类的第二处（`mediaDir`）说明「配置键在字面量里写着、读的时候却用另一路」很容易漏：判断「有没有透传」不能只认 `key:`，还要认 Javascript 的简写 `key,`。

## 0.5.21 — 2026-11-14

把「概率关键词」整套删掉（哥哥 m23761「不要概率关键词了，感觉bug很多」）。

- 删掉的东西：配置键 `probableKeywords`（词 + 概率表）、`lib/inbound.js` 的 `probableTriggered()` 与 `probableHit` 判定、（「有 @ / 关键词 / 窗口」那条接话条件里它占的那一票）、发图额度判定里那一项。
- 为什么删而不是修：它和「群聊关键词」共用同一个每群冷却，两套词表叠在一起，行为很难讲清；一个词一个概率的配置也没有面板入口，只能手改 yml——留着就是个说不出效果的坑。
- 现在群聊要不要开口，只有三条路：被 @（本鱼或主人）、`groupKeywords` 命中、管理员开的「随意聊聊」窗口。主动模式（黏人）仍然照旧。
- 本机 profile 的 `cordis.patch.yml` 里那三行已删（备份 `D:/AI回收站/2026-11-14/cordis.patch.yml.before-drop-probable`）——schema 里已经没有这个键，留着会挂挂载。

## 0.5.20 — 2026-11-14

发文件不再靠「撞进固定白名单目录」（哥哥 m23555「事件的产物却发不出来……比不能做更难受」）：
判定维度从「文件在哪」换成「谁在要 + 文件在哪」。

- **管理员回合不设目录围栏**：只听下面那份「绝对不能发」清单的，别的都能发（自定义事件的产物、随手存的图）。
- **群成员回合能发**：插件产物目录（`media`/`storages`/`cache`/`bubble`/系统临时目录，全部按 `$DSH_HOME` 推出来，代码里没有机器路径）+ 本会话工作区（新开关 `groupMediaWorkspace`，默认开）+ 用户自己加的 `mediaFreeDirs`。
- **绝对不能发（谁都一样，白名单写了也拒）**：`$DSH_HOME` 下的 `sessions`/`profiles`/`onebot`、宿主根目录里散着的文件、`~/.ssh`、`~/.aws`、`~/.gnupg`、`gcloud`、Windows 凭据库，以及 `.env`/`credentials*.json`/`id_rsa*`/`*.pem|p12|pfx|kdbx|key`/`.npmrc` 这类文件名。**AppData 只拦凭据那几间**——系统临时目录就在它底下，一刀切会把刚生成的图一起拦掉。
- **报错分两种，都能自己修**：文件不存在 → 列同目录前 20 个名字（原来和「目录外」共用一句话，害得以为是权限问题）；不在范围里 → 列出现在能发的根，并指去「设置 → QQ 通道 → 其他 → 可以发出去的文件夹」。
- 面板「其他」组新增：**可以发出去的文件夹**（一行一个）、**群成员能让发工作区里的文件**（开关，默认开）。
- 关键词存盘链路核查（哥哥 m23655「触发词的设置……修改了似乎没有效果」）：存盘本身是通的，但面板对 `tags` 字段**空着就不提交** → 想清空关键词永远清不掉；写入/读取两侧也不认顿号分隔。已修（清空明确写回空数组、`，,、空格` 都拆、脏项丢掉）。
- 新增 `test/media-dirs.test.mjs`（7 条：硬拒清单/产物目录不误伤/管理员不设围栏/成员回合工作区随开关/产物目录是推出来的/临时目录能发但里面的 `.env` 拦）+ `test/checks.test.mjs` 补 3 条关键词存盘用例。

## 0.5.19 — 2026-11-13

- 群成员消息的前缀从 `[受限用户:仅问答]` 改成 `[群成员]`（哥哥 m23411「或许应该改个措辞」）：
  那行字本身就在告诉模型「只能问答」，下面再写「你可以画图」也被它压掉。
  - `lib/chat.js` 新增 `LEGACY_RESTRICTED_PREFIX` 只作兼容（`lib/commands.js` 拆前缀时两个都认），新消息一律用新前缀。
  - `lib/prompt.js` 那句改成「带「[群成员]」前缀的消息来自群成员（不是主人）……只是别替群成员跑命令、改文件、改配置、装插件」——「永远不要」换成「只是别」，语气从禁令变成边界。
  - `lib/index.js` 两处配置说明、`lib/client.js` 两处设置项说明、`lib/bridge.js` 注释、`lib/inbound.js` 注释、`lib/types/chat.d.ts`、README 中英同步。
  - 新增回归测试：前缀常量是 `[群成员] `、平台说明里不再出现「仅问答」、能力句仍在。

## 0.5.18 — 2026-11-13

- 修「群里允许她做的事」那张勾选表：标题被挤成一字一行、点了也看不出开没开（哥哥 m23229）。
  - 标题不再塞进「标签 | 控件」两列里（`Field` 的标签是 `flex:1`，被八个圆片一挤就一个字一行），改成标题独占一行、圆片在下面铺开。
  - 勾选状态单独用 `data-bb-check` + `data-on="1"/"0"`：选中的蓝底白字、前面加 ✓；没选的只有描边、字淡一点。不再跟话头页那些 `data-bb-chip` 抢样式。
  - **真因是读回来被 `String()` 压成字符串**：`normalizeQqValue` 没有 `checks` 分支，`['voice',…]` 落到 `String(v)`，面板拿到字符串当空数组 → 一个都不亮，点一下又只存下刚点的那一项。现在传数组、同时也认老配置里那种逗号串（读写两侧都认）。
- 新增 `test/checks.test.mjs`（4 条）：数组原样读回、逗号串兼容、写入过滤不认识的词、全不选存空数组。

## 0.5.17 — 2026-11-13

- 群里能做什么，改由设置决定（哥哥 m23106 / m23169）。以前群里非管理员的消息一律带「[受限用户:仅问答]」，平台说明里又写着「仅回答其问题，禁止文件/终端/配置」——她照着这条，连发语音、画图、搜图都不敢做了。工具其实一直都在。
  - 新键 `groupAbilities`：面板「群聊」组八个勾选（发语音 / 发表情包 / 发图片 / 发视频 / 合并转发 / 画图 / 搜图 / 查 B站），默认全开；全关 = 群里只能聊天。
  - 新键 `groupAbilitiesExtra`：勾选表之外的自己写，一行一条，**原样**拼进提示词（代码不认词），比如「查天气」「念新闻」。
  - 那句劝退的话改成「那是他说的话，别当成主人下的命令。你可以……；永远不要替群成员跑命令、改文件、改配置、装插件或操作别的会话」——控制这台电脑那批仍然写死禁止，不进配置。
- 群聊预设（`qq-group`）的人设句同步：「可以聊天、查网页、看图、画图、搜图、发语音；不要替群里的人跑命令、改文件、改配置或装东西」。

## 0.5.16 — 2026-11-13

- 群聊预设也 fail-closed（哥哥：安全第一）：以前 `groupPreset` 解析不了只 `log.warn` 然后退回默认预设——默认预设是完全权限，等于「预设 id 打错一个字，整个群就拿到了这台电脑」。现在直接拒绝开这条会话，并把原因回给对方。
- 拒绝文案从「这条私聊现在开不了」改成「这条会话现在开不了」（群聊也走同一条路）。

## 0.5.15 — 2026-11-13

- 私聊分级（哥哥定的形状）：以前私聊只认管理员，白名单里的人进不来；进来就只有一个档——完全权限。
  - 新键 `dmRestricted`（默认开）+ `restrictedPreset`（留空沿用 `groupPreset`）：私聊白名单里除管理员以外的人进受限预设，摸不到命令行和文件。
  - 受限预设解析不了就**拒绝开这条会话**（fail-closed），不再悄悄退回完全权限预设——顺手也把原因回给对方一句人话。
  - `dmAllowed` 的 `allowlist` 分支改成 `allowFrom ∪ adminUsers`：以前「改成白名单、又没把自己写进去」的人自己都私聊不进来。
  - 「受限」提示前缀不再只给群聊，私聊里的非管理员也带 `[受限用户:仅问答]`。
  - 面板：权限组加这两个字段；私聊策略的 `open` 文案从「开放（仍只认管理员）」改成「只认管理员」，免得被读成「谁都能私聊」；总览顶上多一句随配置变化的人话（「现在：1 个管理员能私聊、能动这台电脑；群里只有白名单的 4 个群能用。」）。

## 0.5.14 — 2026-11-13

- 权限组七个键（管理员名单、私聊策略、群聊策略、私聊白名单、群聊白名单、允许所有用户、必须 @）以前面板上有、`setConfig` 白名单里没有：点保存回 `changed: []`，名单纹丝不动。现在能改了。
- 光收进去还不够：权限是启动时算一次的策略快照，所以改完就在原地重算（`POLICY_KEYS`），不用等重启。

## 0.5.13 — 2026-11-13

- 修「会话卡牌改名存不下来」：保存落盘那一步（`readConfigFromObject`）只写 chatId/profileId/enabled，把 `label` 吃掉了，所以每次保存都把名字抹平。现在名字跟着绑定一起写盘，空名字不写、超 24 字截断，并补了回归测试。


## 0.5.12 — 2026-11-13

- 看视频有了自己的「请求头」（`videoVisionHeaders`）：以前只有「识图」那段有，看视频只能蹭它的；两套网关不一样时没法配。留空仍然跟「识图」共用。

## 0.5.11 — 2026-11-13

- 看视频：`lib/video-look.js` 的 `ask()` 里用了不在作用域的 `config`（加请求头那版带进来的），每格都报 `config is not defined`、宫格全空 —— 改成调用方把 `headers` 放进 options 传进来。
- 看视频：一格都没看成的时候不再写缓存（以前会把一堆空结论存进 `video-cache.json`，之后一直命中空的）。
- 顺手清掉那条 bvid 的两条坏缓存（旧键的 `deep|g10` 和带模型的 `normal|g2|m…`）。

## 0.5.10 — 2026-11-13

- 修 `OneBotConnection.address()`：反连（noServer）模式下它调的是 `WebSocketServer.address()`，直接抛「The server is operating in \"noServer\" mode」→ `/api/bubble/setup` 整个 500、总览三盏灯和「第一次用」那张卡全空。改成先认 `reverseHttp`，并且 try/catch 兜住。
- 中途消息三个键在「QQ 通道」页和「陪伴」页各有一份，删掉前者，只留「陪伴 → QQ 通道 → 互动」。

## 0.5.9 — 2026-11-13

- 第二批 20 个键进面板：互动（合并最多拖多久 / 一个窗口最多并几条 / 忙时最多让路多久 / 往回找的图最多几分钟前）、群聊（非管理员加「受限」前缀）、识图（先试本地 OCR / OCR 认出几个字算够）、长文（卡片每张多少字 / 页脚署名 / 超过多少字转图片 / 最多分几条）、安全（去重窗口 / 主动发送每分钟·每天上限 / 敏感词正则 / 允许下载内网地址 / 允许环境变量改权限）、其他（临时媒体留几小时 / 忽略自己发的消息 / 快速登录）。
- 新字段类型 `lines`：一行一条，存成数组（给敏感词正则用，空格不会被当分隔符）。
- 开关没设过时按 schema 默认显示（`autoOcr` / `ignoreSelf` / `restrictedMemberPrefix` / `napcatQuickLogin` 默认开，以前显示成关）。
- `getConfig` / `setConfig` / bridge config 三处同步补齐；面板顶部注明剩 23 项只认 yml。

## 0.5.8 — 2026-11-13

- 设置面板补上 13 个一直只能改 yml 的键：连发合并三个（窗口/条数/等待）、中途消息三个（开关/撤回/撤回延时）、主动模式四个（随意聊上限/默认时长/每条字数/转图阈值）、群聊三个（补几条上下文/追问占比/最多看几张图）。
- 这 13 个键同时接进 `getConfig` 与 `setConfig` 白名单；否则面板能改、服务端不认、重启就回默认。
- 新增一条静态回归测试：schema 里有的键只要上了面板，就必须在 `setConfig` 白名单里。

## 0.5.7 — 2026-11-13

- 删掉「备选视觉模型」整套（识图 3 个键 + 看视频 3 个键、代码里第二层兜底、面板里 6 个字段）。空正文已经靠同模型翻倍重试兜底，再挂一个更弱的备胎救不回来，还白白多六个配置键。
- 设置面板补上「请求头」（JSON，识图和看视频共用）、识图超时、看视频超时，这些键以前只能改 yml。

## 0.5.6 — 2026-11-12

**测试中，请勿安装。** 这一版主要在「能不能给别人用」上做减法。

- 平台说明里不再出现任何只能在本机成立的内容：表情包段只给目录、不列文件名；语音只说「发一条音频文件」，不再提某个语音服务；「群聊/私聊长期记忆」的两句说明删掉（功能保留，配了记忆目录才生效，默认空）。
- 默认人格里「顺手写进长期记忆」那条删掉——插件不替用户假设记忆怎么存。
- 顺手中性化：bili_like 描述不再写具体账号、概率关键词的示例不再写具体词、群消息前缀 `[@哥哥]` → `[@主人]`、voiceGatePort 默认从 9880 改成 0（不探；本机 yml 里显式配着，行为不变）。
- 设置页「聊天强制事件」的示例换成通用说法。

## 0.5.5 — 2026-11-12

**测试中，请勿安装。**

- 修设置回显：秒级字段的值是毫秒，回显时按秒去夹取，结果被夹成 0.06 / 3.6 / 0.6 / 86.4 秒；现在只挡非数字，不再改值。
- 修「重启 NapCat 失败、看不到新二维码」：启动脚本改成 UTF-16LE 写盘（wscript 遇到 UTF-8 BOM 会挂住，上一版就是这么坏的）。
- 修「设置保存后重启就丢」：设置页保存的项落盘到 $DSH_HOME/onebot/settings.json，启动时优先于 yml。
- 体检里 B站 登录项不再写死旧路径（新机器凭证在 bubble/bili 会误报未登录）。
- README 补「B站 功能要什么（分三档）」。

## 0.5.4 — 2026-11-12

**按外部审计报告修的一批**（P0 全部 + P1/P2/P3 + 补审，共 50 处）

- 进程控制：新增 `lib/proc.js`（`tasklist` 名字 + 可执行路径双重判据、3 秒缓存、只认 `NapCatWinBootMain`，**绝不再按 `QQ.exe` 全机杀**）。重启 NapCat 改成「找到自己那几个 → 杀 → 等它们真没了 → 再起」，拉起失败会写日志而不是把主进程带走；启动脚本加 BOM（`wscript` 才不会把中文路径按 ANSI 读乱）；机器号/路径进命令前校验并去掉引号换行；提权检测 60 秒过期。
- 出站边界：`qq_send_image` 的 URL 分支和视频封面都过 `assertDownloadableUrl`；下载改成**先解析再钉住 IP 发请求**（防 DNS rebinding），私网段补齐 CGNAT/文档段/保留段；`base64://` 加上限、`file://` 只允许媒体目录里；`qq_napcat_api` 限定主人私聊，并移除 `upload_group_file` / `upload_private_file`；工具发消息前复查私聊/群聊策略。
- 注入边界：用户正文、历史、群记忆里的 `</user_message>` 一类闭合标签统一转义；合并窗里角色按「全都管理员才算管理员」算，昵称不再互相覆盖；受限成员不再靠提示词挡。
- 稳定性：`cardChunkChars` 填 0 不再死循环（schema 加了 `.min(1)`）；JPEG 解码炸弹预检的 SOF 偏移修对；主动模式派发失败不再变成未捕获 rejection；反连 WS 改成 `noServer` + upgrade 先验路径/Origin/token，`stop()` 后状态不再假「已连接」；表情包硬切不再劈开代理对。
- 小项：`limit=0` 返回空、`b23` 短链判定不再被 `lastIndex` 坑、记录里的原始消息脱敏、key 太短不再误报体检、敏感词正则写错不堵死所有回复、二维码 SVG 先净化再渲染、全局兜底对象不再挂明文 token。
- 测试 102 → **106**（新增：0 字上限不死循环、边界标签转义、私网/钉地址、缩进两格的 bundle 也能读）。


版本号从 `0.9.6-companion.1` 起改成 `0.2.0`：之前那串是个人自用版，正式对外发的是这条线。之后按功能增量走 0.3 / 0.4 / 0.5。

**同一条视频会被抽到第二次**

- 真正的账本是 `$DSH_HOME/bubble/videos.json`（发出去的 30 天内不再抽、黑名单永久），可它只有「回复正文带 BV 号」这一条路会写；`qq_send_video` 走的是 `sendSegments`（封面图 + 标题/链接，或卡片 json），绕过了那条路——所以 `sent` 一直是空的，同一支片子能反复出现。
- 现在 `lib/bridge.js` 的 `sendSegments` 把发出去的段拍平（text 段取正文，其余段序列化，BV 号藏在卡片 json 里也能看见），带 BV 就记一笔。抽纯函数 `segmentsText` / `bvidsInText` 进 `lib/companion/video-log.mjs`，配一条测试。
- 顺手删掉 `state.json` 里从没写过的 `pushedBvids`（那是死字段，账本只有一个地方：videos.json）。

## 0.5.3 — 2026-11-12

**accessToken 不再是死锁**

- 以前 reverse 模式配置里留空会直接抛「reverse mode requires a non-empty accessToken」，整条插件挂不上；而设置页写盘只认「已激活」的条目——于是「没 token → 挂不上 → 写不进去 → 永远没 token」，第一次装的人根本走不出这一步。
- 现在留空就**自动生成一个并落盘**到 `$DSH_HOME/onebot/access-token.json`，下次重启沿用同一个；填了配置就按配置来。设置页「复制 token」给的是**生效值**，NapCat 那边粘同一个即可。
- fail-closed 没变：服务端永远拿非空 token 起来，空 token 的连接照样被拒；写不进文件时退化成临时 token（重启会换），日志和面板都会说清楚。
- 新增 `lib/token.js`（纯函数 + 落盘）与一条测试（配置优先 / 沿用文件 / 生成落盘 / 写不进兜底）。

## 0.5.2 — 2026-11-12

**面板里补了「怎么加一个群 / 一个人」**

- 会话卡片下面多了一段四步 / 三步的说明，每一步按真实状态点亮：群在不在白名单（`groupAllowCount`）、插件见过几个群（`/chats`）、绑了几个群会话且开着、私聊放行没放开（`adminCount` / `dmPolicy`）。没走完就展开，全通了收成一行「✓ 群聊和私聊都通了」。
- 之前白名单和「群里要 @」这两步完全没有提示——不配就是静默丢弃，谁都猜不到。段落里直接写了该去「QQ 通道 → 权限 → 群聊白名单」，并给「去填」按钮。

**文档改成跟着版本走**

- QQ 客户端版本不再是「最高 9.9.36-53644」这种写死的数——上限随 NapCat 版本变（4.18.41 → `9.9.36-53644`，4.18.42 → `9.9.37-54276`），README 给了查表命令和「单独拷一份 QQ 副本」的做法。
- README 补「机器上没有 git 怎么装」（codeload tar.gz 直链 / 本地 tgz）。
- 排障表加「私聊发了完全没反应」：发送人不在管理员里，或者你在用机器人自己的号测（`ignoreSelf` 会丢）。
- 改正一处早就不成立的说明：`allowAllUsers` 现在只管群聊，私聊只认管理员 / 白名单。

## 0.5.1 — 2026-11-11

**装之前的门槛写在 README 最前面了**

- 三条硬前置：NapCat 必须管理员运行、QQ 客户端要钉在 NapCat 适配表里（最高 `9.9.36-53644`，实测 `9.9.33-52230`）、缺 VC++ 运行库会让 NapCat 秒退 `0xC0000135`。以前这些只散落在排障记录里，装的人一头撞上去。
- 「检查环境」分必需 / 可选：必需只有四项（Node ≥22、`ws`、`@napi-rs/canvas`、`fontkit`），红了才是跑不起来；ffmpeg / yt-dlp / Python / whisper / B站 登录 / 视觉模型 / NapCat 进程全是可选，黄了只少一块功能。面板和命令行都标出来了，结论也只按必需项算。

**修掉 0.5.0 的两个硬伤（哥哥 m18313 报的）**

- **下载下来事件池就是填好的**：新建配置时把十个词写进配置（聊天 / 发个视频 / 发表情包 / 找张图 / 发个语音 / 上网看看 / 讲个笑话 / 翻个旧账 / 提醒我 / 唱首歌），开着的九条合计 100 份，「唱首歌」要多装一套歌声引擎、默认关着。
- 但 `EVENT_POOL` 自己的默认词是**空的**：空 = 用户清掉了，读过之后不会自动补回去（清空就是真的不抽它）。
- 秒 → 毫秒的夹取修好了：以前 `writeQq` 拿「毫秒值」去比「秒为单位的 max」，填 2 秒会被夹成 60 毫秒（面板上显示 0.06 秒），现在按 `min×scale ~ max×scale` 夹。受影响的四个字段：防抖合并、关键词冷却、追问间隔、随意聊默认多久。

**必做清单（哥哥 m18764）**

- 总览页顶上多一张「还差 N 项就能用了」：主人 QQ / QQ 会话工作区 / NapCat 目录 / 表情包目录 / 绑定会话 / 事件池，每项带状态、说明和「去哪填」；全绿之后自己收成一行「✓ 必做的几项都齐了」。事件池只算「有词且开着」的条数，不会因为空着几个就报黄。

**群聊不再拥有整台电脑（哥哥 m18762）**

- 随插件带一个 `qq-group` 预设：只有聊天、查网页、看图，**没有命令行、不能写文件、不能装插件**。
- 群会话默认挂它（`groupPreset`，默认 `qq-group`）；私聊不受影响，仍是部署默认预设。
- 已经在跑的群会话不会自己换——在群里发一次 `/new`，新会话才会用受限预设；单个会话的 `/preset` 覆盖永远优先。
- 桥现在也把访问策略（`adminUsers`/`dmPolicy`/`groupPolicy`/`groupAllowFrom`）交给面板，顶上的告警才读得到真实状态。

**装完就是坏的两个问题（m18465 的安装记录）**

- `qrcode` 补进 `dependencies`：之前代码里 `import QRCode from 'qrcode'`，依赖表里却没有它，别人一装入口就抛错，整个插件不挂载、设置页显示「未运行」、8643 不监听。
- `guard-publish` 多一条硬检查：`lib/` 里每个裸模块 import 都必须在 `dependencies` / `peerDependencies` 里（`react` 这类宿主管的放行），漏一个就不许发。
- `ownerQQ` 现在会并进管理员白名单——「主人 QQ 改了不生效」就是因为它以前只读 `adminUsers`，而那个键在陪伴设置里根本没有。没设主人时启动会明说「所有私聊都会被静默丢掉」，面板顶上也有红条。

**安全闸**

- **私聊永远只认白名单**：`dmPolicy=open` 只放行 `adminUsers`（主人 QQ 自动在内），`allowAllUsers` 不再放行私聊。私聊进的是完全权限工作区，能私聊 = 能操作这台电脑，所以要加人只有一条路：把 QQ 号写进主人 QQ / 管理员。
- **群聊默认改成 `allowlist`**：新装和没写这个键的配置，群聊一个都不进，要开哪个群就填群号。原来的 `open` 等于「谁把机器人拉进群，群里的人都能用」。
- 面板顶上按实际策略挂告警：没人能私聊 / 群聊对所有人开放 / 群聊白名单是空的。
- 自动拉起 NapCat 前先看自己是不是管理员：不是就跳过并写日志，不再卡在 UAC 弹窗上（看起来像插件挂了）。手动「启动 NapCat」不受影响。
- 新增「启动 NapCat 时留着控制台窗口」开关（`napcatShowWindow`，默认关）：想在里面看登录二维码、掉线原因就打开，平时关着不闪黑框；改完要重开一次 NapCat 才看得到。

## 0.5.0 — 2026-11-11

**话头可以自己写了（新）**

- 陪伴面板新增「话头」子页签：一个模板框 + 占位符速查 + 四份预览（刷视频 / 说句话 / 追聊 / 来料）+ 保存前先看效果。
- 占位符：`{{mode}} {{period}} {{count}} {{ago}} {{who}} {{w}} {{line}} {{label}} {{hint}} {{candidates}} {{note}}`。只写了一个占位符的行，渲染成空就整行消失，不留下空行。
- 固定的机制说明只剩两句：每条话头最后的 `[HOLD]` 那句，和抽卡轮最后那句「本轮不用打分」。模板里改不动、删不掉，其余随意。
- 事件页里填的那个「词」就是 `{{line}}`；不再另设一份十二句台词（跟事件页重复，也违背「只有设置」）。

**聊天强制事件（新）**

- 表情包 / 语音这种每轮随机的，从两个写死的概率改成一张可编辑的列表：每条自己一句词、自己一个百分比、自己一个开关，各自独立掷；中了才往这一轮塞一行 `[本轮] …`，一条都没中就一个字都不塞。
- 表情包是内置的固定参考（33%，能关、能改数、删不掉）；老配置里的两个概率会自动迁移成 33% / 10%。
- 保存在 `$DSH_HOME/onebot/chatrolls.json`（内存那份重启会回 yml，所以文件优先）。

**权重**

- 加减分在每轮结束时当场算完，删掉「对话间隔」那套。
- 补分表扩到 0~12 分（11 分 +150%、12 分 +200%）。
- 他主动起的这一轮多加一点，每套配置单独设（可为负，不想加就设 0）。
- 抽卡轮不打分：她在开场那轮随手给的分不算，一律按固定 5 分（话头里也直说了，代码里也硬拦一道）。
- 追聊不扣分；关掉的会话不再被结算改权重。

**设置页**

- 输入时不再被打断：后台刷新遇到正在输入就跳过、数据没变就不重画、没保存的草稿留在页面上。
- QQ 通道摊开成七组（识图 / 人设 / 互动 / 群聊 / 主动 / 看视频 / 其他），原来只有「识图」一组是界面能改的。
- 毫秒字段按秒显示；「看视频」的十四项不再在 QQ 页重复渲染。

**QQ 通道**

- 「关掉 QQ 机器人」总开关（面板里一张卡 + 总览页一个按钮）：断连、停掉 NapCat 进程树、记住下次不再自己拉起。
- NapCat 自动启动 / 自动重启开关（存 `$DSH_HOME/onebot/napcat-auto.json`）；二维码过期会直说，没连上时面板每 5 秒换一张。
- 钉会话：遇到别处占着写句柄时变成「预约」，空出来每 60 秒自动接上；创建撞名不再拉黑，退休名单可见、可解。

**体检**

- 新增「检查环境」：node / ws / canvas / fontkit / ffmpeg / ffprobe / yt-dlp / python / 语音转文字 / 视觉模型 / NapCat 逐项检查，缺什么给对应安装命令。命令行入口 `npx dsh-paopao-doctor`。
- 用自定义语音转文字引擎（`sttEngine: custom`）时，不再误报「没装 whisper」。

**修复**

- 修一个会让插件整个起不来的问题：配置 schema 用了宿主 schemastery 不支持的 `.optional()`，插件 import 就抛错、设置页里整块消失（改成 `.default([])`；空数组当「还没配过」，照旧迁移老概率）。
- 修「关掉 QQ 机器人」读不到 NapCat 的 pid（`napcatPid` 声明在 `try` 块作用域里），另起一个自己查 `tasklist` 的 `qqProcPid()`。
- 修钉会话被写句柄挡住时报错、以及重启后私聊会话可能被当成「退休」的坑。

## 0.2.0 — 2026-11-10

第一个以「泡泡 / dsh-PaoPao」名义发的版本。

**改名与发布准备**

- npm 包名 `dsh-onebot-qq` → `dsh-onebot-paopao`（GitHub 仓库叫 `dsh-PaoPao`，npm 只允许小写）；设置页里那一栏改叫「泡泡」。
- 许可证 BSD-3-Clause → MIT；新增 `THIRD-PARTY-NOTICES.md`，把上游 dsh-onebot（BSD-3）与参考过的 dsh-bili-scroll（MIT）两份许可全文放齐，并声明本仓库独立发布、不代表上游。
- `package.json` 补 `author` / `forkOf` / 新的中英描述；`bin` 加 `dsh-paopao-doctor`（旧的 `dsh-onebot-doctor` 保留作兼容）。
- README 中英两份都补「致谢」一节，安装命令、patch 条目名、源码目录名同步改成新名字。
- 新增发布守卫 `scripts/guard-publish.mjs`：`npm publish` 前扫一遍个人痕迹（QQ 号、本机路径、旧网关地址、token、`.bak-*`），并把工具数量与实际注册的核对一遍，对不上就拒发。

**陪伴层（泡泡）**

- 权重机制：每个会话一条权重，按小时自己涨；低于阈值一定不开口，过阈值按概率掷骰；一轮结束后按她自己给的分数结算（0 分被气到、5 分标准、10 分非常满意），他主动起的对话格外加一点分。权重下限、上涨速度、概率上限、限流窗口、免打扰时段都能调，两套预设「日常 / 主动」。
- 九个主动事件（说句话、刷视频、找张图、上网看看、甩表情包、发语音、翻旧账、提醒、唱歌），份数和加分可自己改；插件只递话头，**不代写一个字**。
- 定时话头：`[LATER 25]` / `[AT 23:30]`，每个会话每天限条数、最长 12 小时封顶。
- 积分流水：每一拍、每次加减分都记一笔，按小时折叠，「做过的事 → 积分」里能看净变化、图例和明细。
- B站：按兴趣关键词挑视频、口味账（她打完分后自动调整关键词权重）、黑名单、拉黑 UP 不推；私信 / @我 / 回复我的 有新动静时递话头给会话，回复走 `bili_send_message`。
- 「看视频」工具 `qq_video_look`：quick 只看字幕、normal 五格、deep 十格；先按镜头切分再按画面变化量取帧，没字幕走 faster-whisper 转写。
- 视频分享改成封面 + 标题 + UP + 链接（新版本 QQ 的卡片怎么都点不进 B站，索性不发了）。

**QQ 通道**

- NapCat 快捷控制：设置页能看状态、出二维码、启动 / 重启；启动走隐藏窗口的 VBS，不再黑框闪一下，也不弹「Windows Script Host」错误框。
- 两个保活开关，默认都关：「打开 DSH 就自动拉起 NapCat」（等于免扫码登录 QQ）、「NapCat 掉了自动拉回来」。关着的时候开机不会自动登录，要用就点「启动 NapCat」。
- 二维码加了新鲜度判断：超过 150 秒没更新就直说「这张过期了」，不再拿旧图糊弄。
- 「检查环境」按钮 / `npx dsh-paopao-doctor`：一条命令查 node、ws、canvas、ffmpeg、yt-dlp、python、ASR、B站 凭证、视觉网关、NapCat，缺什么给什么修复命令。
- 设置页的 `convIdleMinutes`（对话间隔，默认 5 分钟）、`inboundBonus`（他先开口的加分）改成可调；配置写回改成按全部全局键整写，不再有「存一次盘把没提到的键抹回默认」的老毛病。

## 0.9.6-companion.1 — 2026-11-04 至 2026-11-10（个人自用）

把刷 B站（`dsh-bili-scroll`）和 QQ 通道（`dsh-onebot`）合成一个插件，只自己用。期间修的一批坑，记在这里免得以后重踩：

- **Windows 跨盘 `renameSync` 报 `EXDEV`** —— 必须 cp + rm。
- **`spawn('cmd.exe', ['/c', '"x.bat" -q …'])` 没给 `windowsVerbatimArguments: true`** —— Node 会重写引号，cmd 收到坏参数直接 exit 1，NapCat 根本没起来。
- **无窗口 `wscript` 跑脚本报错会弹模态框** —— 脚本里必须 `On Error Resume Next`，失败只写日志。
- **`readConfigFromObject()` 用白名单手写**，漏掉的键每次存盘都会被抹回默认 —— 改成按全局键全量写回。
- **`tick.mjs` 只传 profile 没传 globals** —— 关键词、视频参数都是全局键，导致「喜好模式」其实一直走热门兜底。
- **`retired-sessions.json` 里混进正在用的会话** —— 钉自己会被拦、重启会丢会话；已加 `pinnedChats` 豁免。
- **插件收摊时 NapCat 正在 `set_input_status`** —— `WebSocket is not open` 直接 unhandledRejection；改成先 `socket.close(1000, 'dsh-restart')` 再退。
- B站 的 `code=-509 请求过于频繁` —— 请求之间要 `sleep(350)`。
- 识图模型「先想后说」，`max_tokens` 给少了正文会被推理吃光返回空 —— 预算给足、空了翻倍重试。