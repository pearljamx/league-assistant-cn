# 验收记录

2026-12-22 更新。只记录实际结果，实战验收单独列出。

## v0.6.4 登录窗口与只读资格检查

[公开预发布](https://github.com/pearljamx/league-assistant-cn/releases/tag/v0.6.4) · [版本提交 ad1cefd](https://github.com/pearljamx/league-assistant-cn/commit/ad1cefdec139436a12f7624a5617322ea3c3f3e9) · [Windows CI 50959169968](https://github.com/pearljamx/league-assistant-cn/actions/runs/50959169968)

- 在独立空白 Electron 分区复现 0.6.3 的显示问题。1140 宽窗口中官网头部最小宽度为 1230 CSS px，登录链接从 x = 1188 开始，可用宽度只有 1112。最大化后可见。
- 修复后在[英雄联盟官网](https://lol.qq.com/main.shtml)和[英雄联盟道聚城](https://daoju.qq.com/lol/)核对登录链接的可见边界和中心点命中元素。覆盖 100%、125%、150% 和 200% 缩放，每个页面从启动到多次调整尺寸共 9 次检查。没有点击或提交登录。
- 断网模拟了官网登录未通过、重查、道聚城入口、只读资格检查、启用、模拟回执、重启去重和退出。回环服务测试中，关闭窗口前后的 4 种模拟会话都可被原分区识别，另一分区不可用。真实登录的有效性取决于腾讯商城。
- 本地 `npm test` 32 个文件共 268 项、`npm run ocr:test` 29 项、类型检查、OCR 构建与 `npm run build:win` 均通过。外观、渲染、双窗、历史、实时、浮层、桌面、便携 8 组检查通过。Windows CI 的 20 个步骤均成功。
- 提取的安装包中 700 个文件与构建目录完全一致，68 份许可文件与索引一致。OCR 自检通过。隔离的安装版验证关于页和更新器均为 0.6.4，无登录时开关关闭，过期页面请求被拒绝。
- 原安装目录后续已运行 0.6.4。核对注册版本、运行版本、700 个安装文件、设置摘要、开始菜单快捷方式及 OCR 自检均通过。未观察到升级过程，无法据此确认采取了哪种安装方式。
- 保持自动领取关闭，在已保存大区的实际安装版中点击「只检查资格」，结果从「正在核对」变为「商城未确认登录」。**没有向真实商城提交领取。** 未确认个人剩余次数或蓝色精萃到账。
- 预发布 ID `492184392`。公开下载的 3 个附件与本地构建和 GitHub 服务端摘要一致，220 个源码文件逐一匹配提交，仅两个 PowerShell 脚本按仓库声明转换换行。隔离的 0.6.3 副本下载校验通过，停在「重启并安装」，未执行安装。0.6.4 副本确认当前版本最新。

| 公开附件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| [PearljamHex-0.6.4-x64-Portable.exe](https://github.com/pearljamx/league-assistant-cn/releases/download/v0.6.4/PearljamHex-0.6.4-x64-Portable.exe) | 189925500 | `861c78933059913ec8226682cbed727445930ab8cba966f1a26fbe299f2410a4` |
| [PearljamHex-0.6.4-x64-Setup.exe](https://github.com/pearljamx/league-assistant-cn/releases/download/v0.6.4/PearljamHex-0.6.4-x64-Setup.exe) | 208270915 | `6725dc01e11e898507c06e55186f94e48b08069217499c4c773a002bdae1d0a6` |
| [SHA256SUMS](https://github.com/pearljamx/league-assistant-cn/releases/download/v0.6.4/SHA256SUMS) | 199 | `d4ba28063639fee19fb11cd0aa3814be2788dccdbc10f72c8df7091c08e1b38f` |

## v0.6.3 每日免费宝箱

[公开预发布](https://github.com/pearljamx/league-assistant-cn/releases/tag/v0.6.3) · [版本提交 07104f7](https://github.com/pearljamx/league-assistant-cn/commit/07104f74942d07c2937ad7ed4055035c788e0b7e) · [Windows CI 50864698105](https://github.com/pearljamx/league-assistant-cn/actions/runs/50864698105)

- 本机只读确认国服客户端已连接。通用商城目录与两版报价未包含这件商品。另行核对[腾讯商城](https://lol.qq.com/act/mall/index-list.html)的[公开清单](https://apps.game.qq.com/daoju/igw/main?_service=goods.hs.res&_app_id=1006&_act_id=22565&_biz_code=lol&set=2)，商品对应免费类型、0 点券及每账号每区每天限领 1 次。解压内容与腾讯版本标识一致。重复校验通过。
- 在空白 Electron 分区只读访问官网成功，个人限购查询返回未登录。**未登录真实官网账号，未发起真实领取，未验证个人限领响应和奖励到账。** 公开目录校验成功不能代表账号有资格。
- `npm run typecheck`、`npm test`（32 个文件、262 项，其中宝箱 26 项）、`npm run ocr:test`（29 项）、`npm run ocr:build` 与 `npm run build:win` 通过。隔离测试覆盖价格变化、无资格、未知回执、超时、重启、换号、跨天和断线。
- 单独断网运行登录窗口、商品校验、领取与重启流程。账号、大区响应、宝箱回执均为模拟，第二次读取未重复提交。界面覆盖浅色、深色、1040 × 700 小窗口、选择大区、退出和只读核对。
- `test:appearance`、`test:renderer`、`test:companions`、`test:overlay`、`test:history`、`test:live`、`test:desktop`、`test:portable` 均通过。桌面和便携副本使用隔离目录。安装包提取副本在空闲大厅显示默认关闭，过期界面请求被拒绝。
- 安装包中 700 个文件与未压缩目录逐项校验一致，68 份上游许可文件与索引一致，OCR 健康检查通过。此阶段仅提取安装包。提取的 app.asar 主程序与本地构建逐字节相同。安装包与 OCR 归档均不含早期的宝箱窗口识别或点击原型。
- 另用本地回环服务和全新模拟登录状态检查 Chromium 独立分区。重启后仅原分区能使用有效的持久会话，默认分区和另一测试分区无法使用。清理后原分区也不再携带该状态。腾讯实际会话的有效期取决于官网。
- Windows CI 全部 20 步通过。标签 `v0.6.3` 对应的公开源码压缩包内 220 个文件与 Git 对比通过，两个 PowerShell 文件按 `.gitattributes` 处理声明的换行符差异。
- 发布 ID `491628752`。三份附件的 GitHub 摘要及从公开链接下载后的大小、SHA-256 均与本地一致。隔离的 0.6.2 副本通过“设置 → 关于”识别新版并下载校验至“重启并安装”，没有执行安装。0.6.3 隔离副本识别自身为最新。
- 另经用户授权，在原安装目录用已核验的 Setup 完成 0.6.2 → 0.6.3 更新，退出码为 0。程序注册版本与重启后的进程版本一致，700 个程序文件逐个比对通过，设置文件 SHA-256 未变化，开始菜单快捷方式指向原路径，OCR 自检正常。此项使用安装包单独重启，未测试更新器的自动重启。
- 用户随后自行完成官网登录，关闭网页后，助手显示商城未确认登录。重启 0.6.3 后已恢复所选大区，保持自动领取关闭并点「检查资格」，从「正在核对」回到登录提示。未确认个人剩余次数，未提交领取。原窗口宽度下登录链接位于可视区外，最大化后可以看到。

| 公开附件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| [PearljamHex-0.6.3-x64-Portable.exe](https://github.com/pearljamx/league-assistant-cn/releases/download/v0.6.3/PearljamHex-0.6.3-x64-Portable.exe) | 189923217 | `65bc5f8badec446dacb5333ed917070753936024716fee565bfff0fc01c1305d` |
| [PearljamHex-0.6.3-x64-Setup.exe](https://github.com/pearljamx/league-assistant-cn/releases/download/v0.6.3/PearljamHex-0.6.3-x64-Setup.exe) | 208270293 | `e99049f15829b03e7bb21ae21020d821bff48accd01d10711dc2a56ee93e7f23` |
| [SHA256SUMS](https://github.com/pearljamx/league-assistant-cn/releases/download/v0.6.3/SHA256SUMS) | 199 | `efb4e1516a2afc8f881b0f9175d9e43db0f4358fc25ce908826d95870bb706e8` |

## v0.6.2 局内推荐、三选一提示与投降面板

[公开预发布](https://github.com/pearljamx/league-assistant-cn/releases/tag/v0.6.2) · [版本提交 87d3002](https://github.com/pearljamx/league-assistant-cn/commit/87d30023cf6bf9681cd8947c3a3bac40c9ff3fe4) · [Windows CI 50627446083](https://github.com/pearljamx/league-assistant-cn/actions/runs/50627446083)

2026-12-20 已下载公开的安装版、便携版和校验清单。文件大小和 SHA-256 与本机构建及 GitHub 服务端一致。标签源码包中 210 个文件与版本提交一致，仅两个 PowerShell 脚本按仓库声明转换换行符。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| PearljamHex-0.6.2-x64-Portable.exe | 189909284 | `59c87b4061eae5571e1170872eeed1bfb91fec78c6bc221a71c1e3c1ee3902b3` |
| PearljamHex-0.6.2-x64-Setup.exe | 208262680 | `3894d087149ab4234ee92fd78f21e59439fe618d30b374688f8443577e9d4f6e` |
| SHA256SUMS | 199 | `067fbaa3de4243a762a450ddd2468b4774ba3143d1c3d39f1136401cbee38dd0` |

- Windows CI 的构建和界面测试均通过。六组隔离界面测试共 69 项，分别为 live 15、history 14、companions 19、appearance 6、renderer 9、overlay 6。
- 独立运行安装包解出的 0.6.1 副本，确认能发现 0.6.2，完整下载 208262680 字节并通过校验，显示「重启并安装」。另用 0.6.2 副本确认「已是最新版本」。未点击安装。
- 将 `ASSISTANT_SMOKE_EXE` 指向解出的 0.6.2 再运行 `npm run test:desktop`，在国服大厅只读验证英雄和装备目录、推荐、符文预览与强化排行。包内 68 份许可文件逐个核对通过。两个 EXE 未做代码签名。

- 本地通过 `npm run typecheck`、`npm test`（28 个文件，236 项）、`npm run ocr:test`（29 项）、`npm run ocr:build` 和 `npm run build:win`。
- 构建后依次通过 test:overlay、test:companions、test:renderer、test:appearance、test:history、test:live、test:desktop、test:portable。前六组使用隔离模拟环境，后两组只读检查连接。未测试真实客户端写操作。
- 额外使用本机缓存的佐伊数据检查 320×420、360×600、620×700 三种尺寸。aramgg 与可用目录合并后共 239 项，能搜索并滚动。合成数据另测 T0～T5、未分级、切换来源、进局与重连。条数和分级以实际数据为准。
- 三选一用本地正式词库，未填参考答案。在 720、1080、1440、1600、2160 像素高度均正确识别“终极九头蛇、无限循环往复、泰坦的坚决”。原图 2560×1600、桌面 125% 缩放下，徽章落在卡片下部。对真实渲染的识别中画面及已标注画面重复识别，结果一致。
- 投降截图中仅核对游戏原生五格，读取到赞成 4、反对 0、未显示 1、本人赞成。多种缩放回放和匿名名单测试通过。未观察到不能当成未投或反对。其他程序面板上的名字不能作为校验依据。
- 从安装程序提取的 700 个文件与未压缩目录逐项核对 SHA-256。提取的识别程序通过健康检查、预热、显示器查询及三个尺寸的合成识别。未覆盖本机旧版。
- 仍需在真实游戏中确认首次弹窗、刷新后重新识别、重连和不同 HUD 缩放下的投票面板。截图回放不能证明当时未弹窗的唯一原因，不能推断匿名发起人或逐人混合票。

## v0.6.1 结算回房与实时单局详情

[公开预发布](https://github.com/pearljamx/league-assistant-cn/releases/tag/v0.6.1) · [版本提交 1179cac](https://github.com/pearljamx/league-assistant-cn/commit/1179cacb14f89f76829dff85dfa452eed42ac182) · [Windows CI 50608897265](https://github.com/pearljamx/league-assistant-cn/actions/runs/50608897265)

2026-12-20 已从公开地址下载以下三个文件，与本机构建及 GitHub 服务端的大小和摘要逐一核对。标签源码压缩包内 200 个文件与版本提交一致，仅两个 PowerShell 脚本按仓库声明转换换行符。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| PearljamHex-0.6.1-x64-Portable.exe | 189719470 | `a0fa2fd6557958330e26ee7cc915ba5095ac8588e0d4641ee179184508d1cee1` |
| PearljamHex-0.6.1-x64-Setup.exe | 208177926 | `113278ec12f81369094b1868a044c537bddafc1b605f0b40472d79c34306c6f0` |
| SHA256SUMS | 199 | `a085fc1f32a83c980f07bbd1953fca8927fe70adf25b06e36cc191d7388519a6` |

- Windows CI 的全套构建和界面测试通过。独立配置下运行 0.6.0 安装包解出的程序，检查更新、下载并校验 v0.6.1，显示「重启并安装」。0.6.1 副本检查显示「已是最新版本」。两次均未执行安装。

- `npm run typecheck`、`npm test`（26 个文件，224 项）和 `npm run ocr:test`（22 项）通过。模拟九名候选人、四票的赞誉页，覆盖迟到选票、已有手动选择、断线切号、回房未就绪、迟到轮询、重复事件和回房后按条件匹配。收到 Lobby 事件后不再补发。
- 通过 `npm run ocr:build` 与 `npm run build:win` 构建。六组 Electron 隔离检查共 66 项通过，分别为 live 15、history 14、companions 18、appearance 6、renderer 9、overlay 4。1380 × 900 浅色和 1040 × 700 深色检查了单局弹窗、十人数据、错误重试、焦点、滚动恢复和切区。
- 国服大厅只读验证了新版选票字段和空选票状态。本人最近一页 20 场，选取其中一场，用内存缓存和清空该临时缓存后直读分别验证，均返回相同编号、两队 10 人、完整胜负与 K/D/A。未保存身份和原始响应。
- 便携版 `npm run test:portable` 启动并显示 0.6.1，首页、三档外观、图标、更新器、双显示器识别通过。用 `ASSISTANT_SMOKE_EXE` 指向 win-unpacked 执行 `npm run test:desktop`，英雄与装备目录、推荐、符文预览和强化排行通过。安装包内 700 个文件逐个比对一致，68 份许可文件与清单一致，OCR 健康检查通过。解出的安装版在独立配置下显示 0.6.1。构建未配置代码签名。
- 未向真实客户端提交选票、回房或排队操作。实战仍需观察正常游戏结束能否直接进入原房间，以及实际十人对局的卡片详情。未覆盖安装或终止正在运行的旧版助手。

赞誉流程参考 [LeagueAkari 的选票与赞誉接口](https://github.com/LeagueAkari/LeagueAkari/blob/45edbb4a4bb7f7725634db80f15783713ae67fdd/src/shared/http-api-axios-helper/league-client/honor.ts) 和 [结算阶段处理](https://github.com/LeagueAkari/LeagueAkari/blob/45edbb4a4bb7f7725634db80f15783713ae67fdd/src/main/shards/auto-gameflow/lobby-flow-controller.ts)。本项目只结束空票或提交兼容的 OPT_OUT，不替用户选择玩家。

## v0.6.0 公开预发布

[发布页](https://github.com/pearljamx/league-assistant-cn/releases/tag/v0.6.0) · [版本提交 1b9ef79](https://github.com/pearljamx/league-assistant-cn/commit/1b9ef79410884bcd442bb34e104ef84dce9c664e) · [Windows CI 50502038516](https://github.com/pearljamx/league-assistant-cn/actions/runs/50502038516)

2026-12-19 已完整下载两个程序和校验文件。公开下载、本地构建和 GitHub 服务端三方核对一致。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| PearljamHex-0.6.0-x64-Setup.exe | 208173647 | `b4816e3c209c34e0774378f90173b0bcf54d6160afd76fd4471a47346460715a` |
| PearljamHex-0.6.0-x64-Portable.exe | 189709190 | `9efe5d5f3b7c313cc4500e6e82e6982e8406370c5ebca4fe39d3f0e4b96580dc` |
| SHA256SUMS | 199 | `4c99b2f0e4123251a73f17523f3e116b17f9299fecb5b5695078926e548b76bc` |

- `npm test` 通过 190 项，`npm run ocr:test` 通过 22 项。依次完成 `npm run ocr:build`、`npm run build:win` 和六组隔离界面测试（58 项）。Windows CI 对同一提交执行构建和六组界面测试，全部通过。
- `npm run test:portable` 使用 dist 的便携版，首页、图标、三档主题、版本号及便携更新限制通过。将 `ASSISTANT_SMOKE_EXE` 指向 dist 的 win-unpacked 程序执行 `npm run test:desktop`，验证未登录时的英雄与装备目录、推荐、九项符文预览和强化排行。
- 解开 Setup 的应用包，与测试过的 win-unpacked 逐一核对 700 个文件。68 份许可文件与许可清单一致。包内 OCR 健康检查返回 `ocr_ready: true`。程序未签名。
- 以独立配置运行 0.4.2、0.5.0、0.6.0 安装包中解出的应用。前两版在「设置 → 关于」均发现 0.6.0，0.4.2 完整下载并校验安装包，显示「重启并安装」。0.6.0 显示「已是最新版本」。保留已有安装，未执行静默覆盖、卸载和安装后自动重启。
- 迁移测试用合成配置，0.4.2 直接升级时会按既有规则首次开启海克斯自动识别，关闭后重启仍关闭。0.5.0 保存的关闭状态会保留。比对了自动操作、等待秒数、英雄列表和数据来源等设置，新版手动选择深色后重启仍生效。
- 公开源码 ZIP 对照标签核对 197 个文件。仅两个 PowerShell 脚本按 .gitattributes 声明转换换行。发布页引用的两张未登录首页截图也已核对。真实十人对局、游戏内多屏标注及客户端写操作仍需在正常游戏场景中验收。

## 发布前的本地界面预览（0.5.0）

- 项目版本仍为 0.5.0。使用 `npm run build:preview` 输出到 `dist/ui-preview`，安装包与便携版按该目录的 `SHA256SUMS` 校验。根目录 `dist` 原有发布文件保留，未上传新版本。
- `npm run build` 通过，包含主进程和渲染进程类型检查。`npm test` 通过 25 个文件、190 项。`npm run ocr:test` 通过 22 项。运行 `npm run ocr:build` 并从打包后的 OCR 程序执行 `--healthcheck`，返回 `ocr_ready: true`。
- 隔离窗口依次运行 `test:appearance`、`test:renderer`、`test:history`、`test:companions`、`test:live`、`test:overlay`。覆盖 Windows 标题栏、主题切换、弹窗焦点、快捷键、原功能、十人布局、匿名与同局记录、离开对局后的旧响应。1380 × 900 下每队 5 张，1040 × 700 下每队分为 3 张和 2 张，选人备选席位于卡片下方。
- `test:desktop` 使用 `ASSISTANT_SMOKE_EXE` 指向预览目录的 `win-unpacked/PearljamHex.exe`。游戏客户端未连接时仍可读取英雄与装备目录，打开装备、九项符文预览与海克斯排行。桌面和便携版检查使用独立测试配置，未向真实游戏客户端写入。
- `npm run test:preview` 从便携包启动，检查首屏、图标、外观设置和显示器枚举。测试图见 `artifacts/screenshots/`。安装程序仅构建和校验，没有覆盖现有安装或执行卸载。
- 真实国服十人对局、游戏内遮挡、自动操作和读写能力仍需在本人主动进入游戏时验证。隔离的拒绝访问、异标签和超时测试不代表已取得对方私密历史。

## v0.3.0 新增验证

[v0.3.0 公开预发布](https://github.com/pearljamx/league-assistant-cn/releases/tag/v0.3.0)已上线，Release ID 428939062，标签 84975d2。三附件服务端摘要与本地一致，公开校验文件实际下载一致，两个 EXE 公开 HEAD 200；未完整下载两个 EXE 重跑。

- GitHub Windows 检查 [41045158378](https://github.com/pearljamx/league-assistant-cn/actions/runs/41045158378) 全流程通过，代码输入 84975d2。附件在本地构建自 615f67b，与 84975d2 的差异仅为 scripts/smoke-portable.mjs（不进安装包）。
- 本地：类型检查、Vitest 149 项；`test:renderer`、`test:companions`、`test:history`、`test:live` 均 0 错误；全部为隔离合成服务，无真实客户端写入。
- 便携版启动通过：OCR 就绪、2 个显示器；当时客户端未运行，状态为 disconnected，本轮**未**验证真实国服连接。便携版首次启动解压约 39 秒。
- 安装/卸载烟测：检测到已有正式安装后主动拒绝覆盖，本轮未执行，不能将旧版安装验证当作本轮已重跑。
- 实时对局新版面只用合成十人数据验证，未进入真实对局。自动选择/禁用/锁定、抢备选席、工具集写接口、换英雄、符文写入与多屏 OCR 仍待实战验收。

```text
226c21dc1dfa404ea74376c6c59f9324cc0ef7c0f1cae52c85848a762ce4b362  PearljamHex-0.3.0-x64-Portable.exe
7fd3c504612e2dd7d72f03cda3a05566e9a00c380573fccf3eab08a1d99570b0  PearljamHex-0.3.0-x64-Setup.exe
```

## v0.2.0 新增验证

[v0.2.0 公开预发布](https://github.com/pearljamx/league-assistant-cn/releases/tag/v0.2.0)已上线，Release ID427438841；最终标签e1fb30c。三附件服务端摘要均与本地一致，公开校验文件实际下载一致，程序链接HEAD200，源码ZIP110文件核对通过。没有将服务端摘要及HEAD描述为完整下载两个EXE再运行。

- 类型检查及 98 项 Vitest 通过；包含双窗阶段/显隐/重开、DIP多屏边界、换用并发与写前重核、实时身份与缓存失效、查分单位/限流/权限错误、符文备份后切号/重连保护。
- `test:companions` 8 项通过，`test:history` 6 项通过（含1440px/1100px响应布局入口），原 `test:renderer` 5 项回归通过；全部为隔离合成服务，无真实换英雄或符文写入。
- 实际打包程序四窗口启动，双小窗在国服大厅可见；英雄202跨窗浏览同步、收起和重新打开、战绩页实时入口通过，无页面异常。用户旧实例仍在运行，烟测使用独立用户目录，不关闭用户实例。
- 真实只读实时数据接口：TENCENT、海克斯大厅、queueId=3270，返回idle、0成员。不能据此声明实战十人列表已验收。
- Hexdata无公开第三方文档；AramHex官方配置200、实际查分403。已按真实错误显示权限状态；[接口核对](companion-reference.md)不代表服务接通。
- 完整 v0.2.0 Windows 双包构建成功，便携启动验证连接 TENCENT、OCR 就绪；本轮安装/卸载烟测检测到已有正式安装后主动拒绝覆盖，不能将旧版安装验证当作本轮已重跑。打包程序的实际双窗验证使用单独用户目录通过。
- GitHub Windows 检查[40815051966](https://github.com/pearljamx/league-assistant-cn/actions/runs/40815051966)全流程通过，代码输入为8fa4121；后续仅更新验证/发布记录，不修改运行代码或已构建资源。包含新队列编号回退、宽/窄屏玩家入口验证。

```text
4188e7deaf62fb9f3793db1e83f56dc82f9a627fe0e644390cb485ccdae07831  LeagueAssistantCN-0.2.0-x64-Portable.exe
9b02873a17608f6ba6b5a18b0ef94f69e7b7fbd9dd42497100e210601fe099f8  LeagueAssistantCN-0.2.0-x64-Setup.exe
```

## v0.1.0 已完成检查

- TypeScript / Vue 类型检查通过。
- npm ci 锁定依赖重装成功，审计 0 漏洞；Vitest 9 个文件 56 项通过，覆盖实时游戏身份匹配、接受/符文保护、换人/切号/大区乱序、OCR 过期事件、进程重启与重试恢复后的清理，以及连接中的 WebSocket 中止。
- npm run ocr:test：Python 13 项通过。除名称匹配外，覆盖单像素刷新、模型中断清缓存、相同画面移屏时更新位置、显示器断开和游戏失去前台；这些捕获状态测试使用模拟图像，不读取真实屏幕。
- 使用本项目的 Koffi 发现模块连接真实国服客户端，读取到 TENCENT、HN1、大厅、当前召唤师及两类排位数据；未打印身份或凭证。
- 腾讯峡谷推荐（英雄 202、全部段位、下路）返回出门装 5 组、核心装 5 组、完整符文 12 组及加点 2 组，统计日期 2026-10-27。
- 腾讯海克斯推荐（英雄 202）返回出门装 5 组、核心装 10 组及加点 6 组；此来源未提供常规符文统计。
- SGP 当前账号战绩连续两页各 20 场、无重复、单局详情 10 人；本人 Riot ID 查询匹配。此前的 503/500 已恢复，但未确认故障根因，保留回退和错误提示。
- 同区公开玩家查询追加实测通过：按公开战绩可见的完整 Riot ID 搜索，结果 PUUID 与战绩一致；SGP 20 场、私有场次 0、单局详情 10 人。没有推断隐藏身份，没有在日志打印名字或 PUUID。
- npm run dev 实际启动 localhost:5173，HTTP 200，Electron 主窗口标题为“英雄联盟助手”；验证后关闭开发进程。
- 普通大乱斗 173 位英雄统计读取成功；当前来源缺少出装和常规符文推荐，明确显示缺失。
- AramHex SHA-256 校验通过，173 英雄，全部/娱乐/中分/前5% 四组，英雄 202 有 118 个强化组合，名称目录 229 项，快照 2026-10-28。
- npm run ocr:build 以及完整 OCR EXE 的 --healthcheck 通过，模型与 ONNX Runtime 已包含在包中。
- 完整 OCR EXE 合成卡片：1080p、1440p、4K 均识别出三个预设名称，本次重建后推理约 0.79 / 0.93 / 0.97 秒。合成样本不能代替实际游戏截图验收。

## 尚未通过的外部或实机场景

按完整需求逐项核对见 [acceptance-matrix.md](acceptance-matrix.md)。

- 真实对局的自动接受、专用符文页写入、换人和备选席同步：没有主动排队或改动用户客户端，等待用户操作场景验证。
- 真实海克斯弹窗、刷新卡片、跨屏和缩放：目前只有逻辑测试和合成样本基准，等待实际画面验收。
- Hexdata 数值分：没有正式接入资料与许可，仅提供其官方查分页。

2026-10-29 发布后追加只读观察 60 秒：TENCENT 客户端连接正常，大厅海克斯模式、queueId=2400；始终未进入选人或游戏，英雄与备选席为空。此项仅证明当前大厅模式读取，不构成换人、自动接受或三选一实战验证。观察进程已结束，未发起排队或游戏配置写入。

## 打包与界面

生产界面构建、开发程序与打包后程序桌面冒烟通过：国服连接、173 英雄和 878 装备目录、推荐界面、九项符文预览、118 行海克斯榜、拒绝越界设置，无页面异常；未执行真实客户端写操作。

`npm run test:renderer` 使用隔离的 Electron 窗口、模拟服务和独立账户目录，5 项场景通过：后台 idle 不清除手动比较、切回当前识别、分组切换清空旧比较、旧英雄的迟到结果不覆盖新选择、九项符文参数通过桥接。该测试发现并修复 Vue 响应式对象不能直接跨桥接传递的问题；模拟符文应用只记录参数，未写真实客户端。手动比较与实时识别已分开，实战场景仍待验证。

软件许可离线收集通过：Python 3.12.4、26 个锁定 Python 依赖、4 组随包本机库，共 68 份文本，索引记录 SHA-256。Conda 的 libffi / bzip2 / xz 显式打包并核对原始 DLL 摘要，避免 PATH 中同名库混入。许可目录随 Windows 程序交付；此项不代表获得游戏运营方授权。

完整 Windows 安装版 Setup.exe、便携版 Portable.exe 与 SHA256SUMS 已生成，另用 Windows Get-FileHash 复核一致。没有代码签名证书。

`scripts/smoke-installer.ps1` 已通过本次重建后的完整安装/卸载：安装到项目内 artifacts/installer-smoke，安装后的 OCR 健康检查成功，68 份许可文本均与索引 SHA-256 一致；卸载后程序已移除、注册信息清理，原用户 settings.json 的 SHA-256 保持不变。脚本检测到已有正式安装或同名快捷方式时拒绝测试，不覆盖原版本。

本次构建校验值（Windows Get-FileHash 独立复核）：

```text
6636709b9015d9f3103d44957c03cf88bcab32a28d8974dc9a61157b0295c7b3  LeagueAssistantCN-0.1.0-x64-Portable.exe
5194c5daaa142e439b77ee69e02f90c51a79277160ae883087c9e8eebb9eca95  LeagueAssistantCN-0.1.0-x64-Setup.exe
```

`npm run test:portable` 已通过实际便携启动器验证，连接 TENCENT、OCR 子进程与显示器列表成功。测试临时使用本机调试端口连接子进程；正常运行不会开放该端口。

发布前已重新构建，安装包内 THIRD_PARTY_NOTICES 与源码逐字节一致，安装/卸载复验通过，68 份许可摘要及原用户配置保持不变。源码历史检查未发现常见凭证格式或被忽略的缓存/截图路径。GitHub Windows 检查[运行 40789468031](https://github.com/pearljamx/league-assistant-cn/actions/runs/40789468031)全流程通过：依赖安装、类型检查、Vitest、Python 测试、OCR 构建、Windows 双包和隔离界面。其构建输入对应 329e119，后续发布记录不改动运行代码或打包输入。

## 公开旧截图的补充验证

使用 [Nyx0ra 项目公开演示截图](https://github.com/Nyx0ra/lol-aram-mayhem-hextech-helper/blob/main/docs/demo.png)，仅在忽略目录本地 QA，不提交图片。

- 正式当前词典未包含旧名称“心灵净化”，因此返回不确定，没有拼出完整三卡。
- 离线测试显式使用参考名称后，1080p / 1440p / 4K 均识别“心灵净化、暴击律动、虚幻武器”，推理约 1.66 / 1.69 / 1.63 秒。
- 此补充只验证游戏字体；生产词典和统计没有加入假 ID 或旧版本数据。不能据此声明当前实战准确率、多屏或完整 3 秒端到端目标已通过。
- 完整像素缓存的合成比较基准：1080p / 1440p / 4K 约 8 / 15 / 33 ms，缓存约 3 / 5.4 / 12 MB。此项不包含截图、模型或网络延迟。

复现时先运行 `.\node_modules\.bin\tsx.cmd scripts\verify-statistics.ts --write-ocr-dictionary`，然后使用 `worker/verify_image.py <本地参考截图> artifacts/augment-dictionary.json --expected 心灵净化 暴击律动 虚幻武器 --allow-reference-names`。

## 发布政策核对

2026-10-29 用户明确确认已取得国服适用许可，选择继续公开发布完整版本，据此解除此前发布范围待定项。许可原文未入库，未宣称经独立核验。[Riot 通用政策](https://developer.riotgames.com/docs/lol#game-policy)、数据非商业许可与 Hexdata 接入仍各自处理，不能互相替代。

## GitHub 交付 - 2026-10-29

- [公开仓库](https://github.com/pearljamx/league-assistant-cn)与 [v0.1.0 完整功能预发布](https://github.com/pearljamx/league-assistant-cn/releases/tag/v0.1.0)已上线；Release ID 427313781，draft=false、prerelease=true。
- 标签指向 d6e94b6，运行代码及打包输入与通过 Windows CI 的 329e119 一致；后续 main 提交仅同步发布记录，不移动已发布标签。
- 两个 EXE 和 SHA256SUMS 三个附件的 GitHub 服务端 SHA-256 与本地逐项一致；已匿名下载校验文件，内容一致，两个公开程序下载链接的 HTTP HEAD 均返回 200。未把此项描述为完整下载两个 EXE 后复测。
- GitHub 公开源码 ZIP 的 96 个文件核对通过；两个 PowerShell 文件按 .gitattributes 声明转为 CRLF，其余内容一致，未包含 artifacts、缓存或截图。
- 发布说明保留真实自动接受、符文写入、换人、当前海克斯多屏/缩放与 Hexdata 数值分的未验收/未接入状态。

## 手动验收步骤

1. 启动国服客户端与助手，确认当前账号和阶段。
2. 在客户端有正常对局记录时查询本人、同区玩家、下一页和详情；服务失败时确认错误状态与缓存标注。
3. 在设置主动开启自动接受，由用户自行进入队列，确认只接受当前提示；中途关闭开关或离开阶段，确认没有延迟执行。
4. 用户进入选人，换英雄和查看备选席，确认两种胜率口径与英雄一起更新。
5. 用户留出一个符文槽位，预览并应用，确认只新增助手专用页；再次应用复用；满槽时拒绝覆盖其他页。
6. 在海克斯对局中显示三选一并按 F6，确认识别、刷新清除旧结果和穿透点击；识别不可靠时必须为空或提示重试。

## 游戏内卡片标注（2026-11-03）

参考太农海克斯助手 1.0（本机下载包，经作者授权参考思路，静态查看，未运行、未复制代码或数据）：其识别为截图 + 深色卡片区域连通域定位 + Windows OCR 识别标题，悬浮窗为点击穿透的透明工具窗，在每张卡下部画胜率徽章。本项目用 numpy/OpenCV 在 `worker/cards.py` 独立实现定位，OCR 仍用随包的 RapidOCR。

- 公开参考截图（Nyx0ra 演示图，仅本地 QA，不入库）缩放到 720p / 1080p / 1440p / 4K：四档都定位到三张卡并正确识别「心灵净化 / 暴击律动 / 虚幻武器」（第一个为旧补丁名，按既有做法临时补进参考名）。定位约 10 / 18 / 23 / 53 ms。
- 三条标题带拼成一张图做一次 OCR：稳定后约 0.27–0.36 秒（同一尺寸首次因 ONNX 预热约 0.9–1.2 秒）；原先横向长条会被放大到短边 736 像素，约 1.2 秒。卡片像素不变时复用结果 8–73 ms。
- 反例：涂掉卡片的同一画面、整体压暗画面、近黑画面都不会定位出三张卡，因而不触发 OCR。
- `npm run test:overlay` 隔离验证徽章位置（与识别位置偏差 < 1%）、评级/推荐/来源说明、未识别与样本不足留空，以及无位置时退回列表面板。
- 仍待实战验收：真实对局中银色/金色/棱彩三种卡片的定位、鼠标悬停高亮、刷新后重新识别、多显示器与缩放下悬浮窗对齐。
