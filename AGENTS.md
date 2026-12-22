# AGENTS.md

## 工作方式

- 默认用中文，结论在前，提供具体路径、命令和验证结果。
- 修改前阅读本文件、README.md、package.json 和 .codex 下的项目记忆；不存在的文件跳过。
- 只修改任务相关文件，不删除已有功能，不做无关重构；优先简单、稳定的实现。
- 文本文件采用 UTF-8；PowerShell 输出与读写须显式使用 UTF-8。
- 每次完成任务更新有变化的项目记忆；详细内容放在 .codex，本文件保留关键规则。

## 项目约定

- 产品名 PEARLJAM HEX（原「英雄联盟助手」，作者 PEARLJAM/pearljamx），Windows 10/11 x64 国服助手，Electron + Vue 3 + TypeScript + electron-vite，npm 管理依赖。
- 主进程负责本地客户端、网络、缓存和写操作；渲染进程只能调用 preload 中明确列出的接口。
- 客户端认证只驻留主进程内存，不写日志、缓存、命令行参数或 Git；不要读取游戏内存、注入或修改游戏程序。
- 国服 lockfile 可能为空；优先通过 PROCESS_QUERY_LIMITED_INFORMATION 和 ProcessCommandLineInformation 查询客户端启动元数据。
- 不在真实客户端自动发起排队或测试写操作；自动接受默认关闭；符文只更新助手管理的页面。
- 统计数据必须标明模式、来源、日期、分层与样本。缺失值为空，不伪造胜率、海斗分或查询成功。
- 实时换人/账号事件优先于在途轮询；异步读取缓存和网络返回后须再次核对账号与大区，不能用旧缓存掩盖会话变化或详情读取失败。
- OCR 新帧未完成前不得复用旧三卡；变化事件按请求和上下文核对，旧子进程退出不能影响新进程。Python 测试使用 `npm run ocr:test` 指向项目 3.12 环境。
- 游戏识别由 src/main/recognition.ts 调度。读条预热不截屏，扫描结束后再等 750 ms。worker/cards.py 定位三张卡后立即发无结果的 slots，拼接标题带识别，只有卡片像素完全一致才复用。F6 可整块兜底。识别词库优先使用本机已校验的 AramHex 和 aramgg 目录。自动检测默认开启。卡片定位思路参考太农海克斯助手（用户称经作者授权），独立实现，不复制代码或数据。
- 投降面板 surrenderOverlay 默认开启，依赖 overlay，独立于海克斯自动检测。仅国服对局前台识别原生五格票框。worker/surrender.py 校验票格和标题，src/shared/surrender.ts 只接受明确的本人提示或能唯一确定的五人票数，匿名发起人和不确定的票不猜。画面不落盘、不上传。改动后运行 npm run ocr:test、npm run build 和 npm run test:overlay。
- 主窗口手动比较与实时识别分开；跨 preload 只传普通数据，Vue 响应式对象须先复制。`npm run test:renderer` 仅用隔离模拟服务，无真实游戏写入。
- 客户端小窗 #champion-picker 在进入游戏后收起。#champion-info 从选人显示到读条、游戏和重连，结算或断线收起。手动位置优先，自动贴靠使用 DIP，显示不抢焦点同局不反复弹出。局内禁止应用符文。推荐窗按来源显示完整目录与未分级，T0 是有效分级，不能按假值过滤。修改后构建并运行 npm run test:companions。
- 双窗可拖动缩放并记住位置，离屏自动改回贴靠。选人时卡片及备选席点头像直接换，队友留下的英雄在选卡阶段显示“稍后可换”。峡谷本人回合只预选不锁定，右键只查看。不在真实客户端做自动测试写。
- 自动选人/禁用/抢备选席与自动锁定全部默认关闭；只处理本人进行中的回合，不覆盖用户自己预选的英雄，写入前重读会话，每步只尝试一次。工具集操作只在用户点击时执行。不在真实客户端自动测试这些写操作，用 tests/auto-select、tests/toolkit 与隔离 fixture 验证。
- 实时/历史玩家详情仅按公开 PUUID 或完整 Riot ID 查询；不得按英雄或位置猜身份。实时列表、资料和评分的返回都核对账号/大区/阶段，旧请求不得回滚新选择。
- 公开 Riot ID 精确复核名字和标签，身份工具在 src/shared/public-identity.ts。401/403 不走过期缓存。本人记录中的“与你同局”独立显示，缺项不补造，不混入公开战绩、复制或聊天。
- 界面和猫形象见 [docs/ui-design.md](docs/ui-design.md)。主窗及双小窗共用 theme.css，跟随系统、浅色和深色均需检查。只改外观时不要重启识别或自动操作。图标源为 resources/icon.svg，修改后执行 `npm run brand:build`。
- Hexdata 直连等待正式接入资料；其 match-report 接口对脚本返回 403 web_lookup_only，不得借登录态、Cookie 或页面注入代查。只提供官方查询窗（复制游戏 ID）、只读记录用户在该窗口自己查询得到的 match-report 结果（标注“官网查询”与日期，不发起/重放请求、不读 Cookie 或令牌）与本机手动记录，不用其他来源的分数替代。
- 自动匹配/结算自动回房默认关闭；自动匹配只在本人为房主的大厅、条件满足（可开始、人数≥autoMatchMinMembers、autoMatchWaitInvites 时无未回应邀请）后倒计时，不满足就等待并在 Mini 窗显示原因（回房后房间未就绪也不放弃本轮），每轮只真正发起一次；取消匹配或拒绝确认回到大厅不自动再排。Mini 窗可直接改接受/匹配秒数与最少人数。狂暴切换仅大乱斗备选席、用户开启，约 0.1 秒一换（每轮一次会话读取 + 一次交换），离开选人/断线/换号即停，连续 5 秒无成功自动停止。
- `src/main/post-game.ts` 统一处理结算。自动回房与独立跳过赞誉均默认关闭，自动回房已包含跳过。新版只结束未选人的空选票，旧版只提交带 gameId 的 OPT_OUT，绝不替用户点赞或确认已选择的玩家。只在确认 Lobby 后显示回房成功，自动匹配按原开关与房间条件独立执行。用 `tests/post-game.test.ts` 验证，不在真实客户端测试写入。
- 每日免费宝箱默认关闭。仅用 `src/main/store-session.ts` 中用户单独登录的官网与道聚城分区，按选定小区领取。禁止读取其他会话的凭证、模拟鼠标或切换前台。主进程 `free-chest.ts` 在空闲大厅检查，限定 338943、免费类型、数量 1，提交前记账，回执不明不重试。登录和「只检查资格」不得提交领取，真实商城不做写入测试。官网顶部至少宽 1230 CSS px，按内容区自动缩放，禁止在登录页注入脚本。改动运行 `npm test`、`npm run build` 和 `npm run test:appearance`。
- 实时卡片点头像进玩家标签，点战绩行按原始对局编号打开 LiveMatchDialog。复用 MatchCard，核对所选玩家与场次，同局记录还须包含本人。改动后运行 `npm run build`、`npm run test:live` 与 `npm run test:history`。
- 选人发战绩只发到 championSelect 会话（本队可见）、用户点击才发。对局中只复制，不模拟键盘发游戏内聊天。
- 大乱斗平衡调整来自 League of Legends Wiki Module:ChampionData（CC BY-SA 3.0，需署名），12 小时缓存，解析少于 100 英雄拒绝使用。
- 在线更新读 GitHub Releases（含预发布），安装包须按同一发布 SHA256SUMS 校验后才可静默安装（--updated /S --force-run）；便携版/开发版只提示。发布必须继续上传 Setup.exe 与 SHA256SUMS，资产名格式不能改。
- AramHex 数据 CC BY-NC 4.0，代码 MIT，许可分开；不将 Hexdata 分数直接映射到 AramHex 分组。
- 海克斯数据默认 aramgg 官方数据 API（hexSource 默认 aramgg，AramHex 为可选来源与回退）；顺序/分级标明来自腾讯国服，胜率标明为 aramgg 全球样本，不足 255 场留空。API Key 只经设置写入，safeStorage 加密存于 local/aramgg-key.bin，只在主进程使用；不得硬编码、写入日志、发给渲染进程、提交 Git 或打包。同一 dataVersion 每个资源只请求一次以节省额度。
- 默认读 PEARLJAM HEX 公共数据（无需 Key）：国内镜像 CHINA_MIRROR → GitHub aramgg-data 分支 → 本机缓存 → 个人 Key → AramHex；清单与文件按固定文件名和 SHA-256 校验。同步由 scripts/sync-aramgg.ts + .github/workflows/aramgg-sync.yml 完成（Secret ARAMGG_API_KEY，变量 ARAMGG_PUBLISH 默认关闭，镜像走 S3 兼容 Secret），额度不足按未同步/最旧优先轮转，旧版本英雄须标明。2026-10-29 用户表示 aramgg 授权由其自行判断，不再提醒。详见 docs/public-data.md。
- 2026-10-29 已通过国服 HN1 的本人查询、两页各 20 场及单局 10 人详情；此前出现过 503/500，回退和错误处理仍须保留。
- 2026-10-29 用户明确确认已取得国服适用许可，并授权公开发布完整版本；据此继续 GitHub 发布，不再重复询问发布范围。许可原文未入库，不宣称经独立核验或官方背书；数据许可、Hexdata 接入与实战验收仍分别处理。
- 公开仓库为 https://github.com/pearljamx/league-assistant-cn；v0.1.0 完整功能预发布已上线，Windows CI 通过。更新发布时保留版本标签与文件摘要记录，不将预发布成功替代实战验收。
- v0.2.0 双弹窗与实时玩家战绩预发布已上线，Windows CI 40815051966通过；对应最终标签e1fb30c。发布后不移动该标签，数值海斗分仍待数据方API。
- v0.3.0（PEARLJAM HEX Akari 式改版）预发布已上线，Windows CI 41045158378 通过，标签 84975d2，发布后不移动；安装/卸载烟测因本机已有正式安装未执行，新增写操作与实时新版面仍待实战验收。
- v0.4.0（匹配/狂暴/发战绩/平衡/在线更新）预发布已上线，标签 da1a38a，发布后不移动；附件由本地构建上传，服务端摘要与 SHA256SUMS 一致。用户旧安装在项目内「测试」目录，被 Claude 桌面应用持有 app.asar 句柄，静默覆盖安装返回 2，用户选择自行安装。
- v0.4.1（狂暴 0.1 秒、官方窗口记录海斗分）预发布已上线，标签 4b553c7，Windows CI 41417288572 通过，发布后不移动；附件摘要与 SHA256SUMS 一致，线上发布列表经 latestRelease 解析为 0.4.1 且新于 0.4.0。
- v0.4.2（修复在线更新 30 秒总超时，改空闲超时 + 断点续传）预发布已上线，标签 84f8658，Windows CI 41465568411 通过，发布后不移动；0.4.0/0.4.1 须手动安装一次 0.4.2。
- v0.5.0（游戏内卡片标注、Mini 窗秒数/自动匹配条件、回房后自动匹配修复）预发布已上线，标签 7c6e3ba，Windows CI 42494540185 通过，发布后不移动；附件服务端摘要与本地一致，公开 SHA256SUMS 一致。
- v0.6.0（新首页、主题、猫图标与实时卡片）预发布已上线，标签固定在 1b9ef79，Windows CI 50502038516 通过。两个 EXE 和清单均已完整下载核对。0.4.2 副本已验证至更新就绪，未执行覆盖安装。详见 [验收记录](docs/verification.md)。
- v0.6.1（赞誉跳过、自动回房与实时单局详情）预发布已上线，标签固定在 1179cac，Windows CI 50608897265 通过。三个公开附件已核对，0.6.0 副本已验证至更新就绪，未执行覆盖安装。真实结算仍待实战。
- v0.6.2（局内常驻、完整海克斯目录、三选一与投降面板）预发布已上线，标签固定在 87d3002，Windows CI 50627446083 通过。三个附件和源码已核对，0.6.1 副本下载验证通过。匿名投票无法逐人核实，实际游戏提示仍待实战。
- v0.6.3（每日免费宝箱）已公开预发布，标签固定在 07104f7，Windows CI 50864698105 通过。公开附件、源码与 0.6.2 隔离副本在线更新校验通过，原位更新、重启和设置保留均已实测。官网关窗后商城未确认登录，个人限购与到账未核实，详见[验收记录](docs/verification.md)。
- v0.6.4（登录窗口和只读资格检查）已预发布，标签固定在 ad1cefd，Windows CI 50959169968 通过。源码、公开附件、0.6.3 隔离副本更新、窄屏入口及实际安装文件核验通过。「已保存大区」只表示本地设置存在，个人资格和实际到账单独验收。

## 命令与记忆

项目根目录：`E:\英雄联盟助手`。

- `npm ci` 安装锁定依赖。
- `npm run dev` 启动桌面开发环境。
- `npm run typecheck` 类型检查；`npm test` 单元与集成测试。
- `npm run test:companions`、`npm run test:history` 与 `npm run test:live` 使用断网合成服务验证跨窗、玩家详情和十人实时版面，不向真实客户端写入；它们加载 out/，改动界面后先 `npm run build`。
- `npm run build:win` 构建 Windows 安装版和便携版。
- `npm run test:appearance` 在 build 后验证外观、快捷键和带 Windows 标题栏的不同尺寸。仅做本机预览时，OCR 构建后运行 `npm run build:preview` 和 `npm run test:preview`，预览包在 dist/ui-preview，保留 dist 原发布文件。
- OCR 的构建与测试见 README；运行用户无需单独安装 Python。
- Windows 打包前运行 `npm run ocr:build`；`build:win` 会验证 OCR 健康状态、收集软件许可，生成 Setup.exe、Portable.exe 和 SHA256SUMS。
- 打包验证运行 `npm run test:portable`，检查首页、关于页版本、更新器版本与便携模式。安装/卸载烟测用 `scripts/smoke-installer.ps1`，必须保留已有安装与快捷方式的拒绝覆盖检查。
- 实际用户目录为 `%APPDATA%\英雄联盟助手\local`（改名后由 index.ts 显式 setPath 保持），不要按 productName 或 package.name 猜测。
- Windows 终端不一定继承系统代理；开发下载通过 scripts/network.mjs 读取已启用的回环代理，不更改全局配置。

记忆入口：.codex/user-preferences.md、.codex/project-notes.md、.codex/error-solutions.md、.codex/todo.md、.codex/custom-instructions-draft.md。
