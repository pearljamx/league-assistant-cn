# Error Solutions

## 国服客户端 lockfile 为空且 WMI 启动参数为 null

- 现象：WeGame 启动的客户端 lockfile 为 0 字节，WMI 无法返回 CommandLine。
- 已验证方法：PROCESS_QUERY_LIMITED_INFORMATION 打开客户端，以 NtQueryInformationProcess 的 ProcessCommandLineInformation 查询启动元数据。
- 凭证仅在内存使用，必须精确区分 --app-port 与 --riotclient-app-port。

## 战绩接口 503

- 规划阶段本机 LCU 和大区 SGP 的只读查询均返回 503。
- 2026-10-29 重新验证已恢复：SGP 两页各 20 场且无重复，单局 10 人。没有确认服务故障根因，仍采用有界重试、缓存和清晰失败状态。

## Windows 终端下载与 GitHub 登录误报

- 浏览器可访问，但 Node / gh 直连超时或显示认证失败；Windows 已启用回环代理。
- 已验证：仅为当前进程设置 HTTPS_PROXY 后 gh auth status 成功；凭证本身有效。
- Electron 安装和构建用 scripts/network.mjs，公开数据用 Electron net.fetch；认证 LCU/SGP 不走公共代理，不记录凭证。

## Electron 45 安装后找不到运行库

- 该包没有原有自动安装流程；根 postinstall 通过官方 install.js 显式下载。
- Windows 动态 import 必须把绝对路径转成 file URL。npm ci 与打包程序启动均验证通过。

## PyInstaller 在 Anaconda Python 下缺少 ctypes DLL / 中文协议乱码

- Anaconda 的 ffi.dll 在基环境 Library/bin，脚本检测存在后显式打包。
- 冻结程序显式将 stdin/stdout/stderr 设为 UTF-8，不能只依赖 PYTHONIOENCODING。
- 打包 EXE 健康检查、合成三卡识别通过；RapidOCR / ORT 模型随包携带。

## npm 10 更新依赖 edgesOut

- npm 10.9.0 更新依赖触发 Arborist 错误时，通过 npm exec --yes --package=npm@11.6.2 -- npm install 临时升级执行。
- 最终 npm ci 使用锁文件已成功，无需永久修改用户全局 npm。

## OCR 旧截图名称不在当前词典

- 公开旧版本样本含当前 AramHex 名称目录未收录的“心灵净化”；正式词典下正确拒绝完整三卡结果。
- 仅在离线 QA 的 --allow-reference-names 参数下补充旧名称验证字体，绝不向生产数据加入伪造 ID 或胜率。

## 安装器测试的名称与用户目录不能猜测

- electron-builder 的卸载程序名来自 executableName：Uninstall LeagueAssistantCN.exe；显示名包含中文产品名及版本。
- Electron 的实际 userData 使用 productName：%APPDATA%\英雄联盟助手，不是 package.name。
- 修正烟测路径后，完整安装、OCR 健康检查、卸载及真实 settings.json 保留校验通过。

## 换人、离开选人或切号后被旧请求回滚

- 复现：旧选人查询晚于实时换人事件完成时把 22 回滚为 202；旧身份轮询能在退出账号后恢复旧账号。新增用例先复现失败，再验证修复。
- 解决：选人请求版本及阶段/账号/连接共同校验，实时事件使旧响应作废；身份事件递增版本，旧轮询不能覆盖。
- 战绩缓存的异步读也要校验账号/大区；详情网络失败不再把部分缓存返回为完整成功。
- 验证：Vitest 50 项通过、类型检查通过；真实国服本人及同区公开玩家查询、分页和 10 人详情通过。

## OCR 刷新仍返回旧卡片 / 重试恢复后不再检查

- 新增测试复现：单像素变化被缩略图平均值吞掉；模型中断后新帧误配旧结果；窗口移动复用旧位置；无效显示器没有清缓存。
- 改为完整像素字节一致才复用，成功处理后才写入缓存，失败和显示器异常清空；缓存复用时也更新窗口坐标。
- changed 事件携带请求 ID 并校验 epoch，旧进程的退出事件不能取消新进程请求；手动重试成功后清除退避，继续检测弹窗消失。
- 验证：Python 13 项、Vitest 54 项与类型检查通过。多屏位置是模拟捕获测试，当前实际游戏准确率与延迟仍未验收。

## 手动比较被自动检测清空 / 跨桥接对象无法复制

- 主窗口手选原先修改共享 OCR 状态，下一次游戏非前台的 idle 会清除；改为主窗口独立快照，显式切回实时识别，换英雄/分组后作废，悬浮窗继续跟随真实检测。
- 隔离 Electron 界面复现 `An object could not be cloned`：Vue 响应式数组/对象直接传给 contextBridge 失败。手选 IDs、符文 query 和 perks 在调用前复制为普通数据。
- Vitest 56 项和 5 项隔离界面场景通过；符文测试使用模拟服务，只验证参数，不写真实客户端。

## OCR 包内本机库与许可来源不一致

- 收集许可时 bzip2 DLL 摘要不匹配：PyInstaller 从 PATH 取到了同名库。
- 在 Conda 环境下显式添加基环境 Library/bin 的 ffi.dll、libbz2.dll、liblzma.dll；收集阶段核对冻结 DLL 与生产者文件摘要，缺许可或版本不符就停止打包。
- 重建 OCR 后收集通过：Python 3.12.4、26 个锁定包、4 组本机库、68 份文本；构建自动附带索引，不下载许可证，不把数据许可视为运营方许可。

## 草稿 Release 的标签接口 404 / 源码 ZIP 换行差异

- 草稿已存在且 gh release view 可见时，REST releases/tags/v0.1.0 仍可能返回 404；不能据此误判凭证无效。按授权用户的 releases 列表筛选 tag_name 或使用 Release ID 核对草稿。
- GitHub 源码 ZIP 会遵守 .gitattributes 的 *.ps1 eol=crlf，不能把与 Git blob 的换行差异当成代码不一致。仅对明确声明的 PS1 归一化比较，其他文件保持逐字节比较。
- v0.1.0 校验通过：3 个附件服务端 SHA-256、公开校验文件、96 个源码文件；已公开，非草稿。

## 桌面烟测遇到已运行的旧版本

- 相同 userData 的单实例锁会让新测试进程直接退出；不要因此判定新包打不开，也不要杀用户程序。用项目 artifacts 下的独立 --user-data-dir 运行只读烟测，autoAccept保持默认false。
- 按英雄ID定位真实数据的按钮，不能把“戏命师”等称号当作所有资料源统一的英雄名称。修正定位后，实际双窗、跨窗浏览、收起重开和实时页大厅状态通过。
- 普通真实客户端写操作仅由用户点击；参数与切号边界采用模拟服务验证。

## CI 的桌面分辨率与战绩成员入口

- GitHub Windows runner会限制本机窗口尺寸，较窄布局有意收起卡片内成员，仍提供单局详情入口。烟测不能假设申请的原生宽度等于网页视口。
- History烟测显式设1440px宽验证卡片成员，再以1100px验证通过单局详情查询玩家；6项场景本地通过，运行代码没有为测试修改。

## 在线更新“下载更新失败，请检查网络后重试”（v0.4.0/v0.4.1，2026-11-02）

- 现象：检查更新成功，下载失败。
- 根因：updater.get 用 AbortSignal.timeout(30_000)，覆盖整个响应（含 208 MB 正文读取）。本机实测 GitHub 约 4.4 MB/s，30 秒只能下 132 MB，必然中途中止（DOMException，落入通用错误文案）。
- 修复：连接阶段 30 秒超时，拿到响应后改为空闲超时（60 秒无数据才中断，不限总时长）；中断保留 .part，再次下载先重算已下载部分 SHA-256 再用 Range 续传（服务器不回 206 则从头）；只有校验不符或大小异常才删 .part；启动 cleanup 只保留比当前新的 .part。
- 验证：以 0.4.0 身份真实下载 v0.4.1 Setup（208 MB）43.5 秒完成并校验通过（Node 需 scripts/network.mjs 代理适配；打包后用 Electron net.fetch 走系统代理）。
- 注意：已安装的 0.4.0/0.4.1 自带旧更新器，无法在线更新到修复版，需手动安装一次修复版。

## 2026-12-19 Windows 标题栏与预览包验收

- 标题栏控件被 Windows 的窗口按钮挡住。实测 Electron 提供可用标题栏宽度时，`display-mode: window-controls-overlay` 的媒体条件仍可能为 false。使用 `env(titlebar-area-width, 100vw)` 直接计算右侧留白。Playwright 改模拟视口不改变原生按钮位置，需使用 `BrowserWindow.setContentSize`。已用 `npm run test:appearance` 验证 1380 × 900 和 1040 × 700。
- 同版本便携版测试找不到首页。PowerShell 的 `npm.ps1` 此次未将额外的 `--preview` 传给脚本，导致启动 dist 下的旧版。改用 `npm run test:preview`，日志须显示 `dist/ui-preview` 和 `firstPage: 首页`。无论成功失败都关闭本次测试的独立窗口。
- 实时测试退出对局仍有十人时先检查合成接口是否按 phase 清空 players。完整公开 Riot ID 没有 PUUID 时须核对姓名和标签，不能直接显示身份隐藏。切区、迟到结果与无权限案例在 `npm run test:live` 验证。
- 队员明细不全时按可见人数求参团率会出现超过 100% 的结果。队伍资料不足时相关比例显示横线，单局详情保留可见玩家。

## 2026-12-19 发布验收

- GitHub 接口偶发 EOF 或 TLS 连接中断时，先检查当前代理和远端实际状态。此次在已启用的回环代理下用 `git -c http.version=HTTP/1.1 ls-remote origin refs/heads/main` 与当前进程的 `$env:GODEBUG='http2client=0'` 重试成功。不要据一次中断判断上传失败或重复发布。未更改全局配置。
- Windows 内层程序的 ProductVersion 可包含第四段零，如 0.4.2.0。验收以打包程序的 `app.getVersion()`、关于页和更新器的三段版本号为准。检查更新后要等状态离开 idle/checking 才判断结果。可更新时「检查更新」会变为「下载更新」，重复等待前者会超时。
- 0.4.2 配置没有 autoRecognizeV2 标记。直接升级后首次启动会开启海克斯自动识别。关闭后重启仍为关闭。0.5.0 已保存的关闭状态会保留。两条路径均用独立程序和合成配置验证。

## 2026-12-20 自动回房停在赞誉页

- 原因是旧版只在 EndOfGame 尝试回房，单独开关又未打开。赞誉页位于 PreEndOfGame，新版结束空票和给玩家投票是两个操作。
- 现在自动回房包含跳过，等待有效选票，只结束未选择玩家的选票。客户端临时未就绪时有限重试，进入 Lobby 才确认成功。
- `npm test -- tests/post-game.test.ts tests/client-selection.test.ts` 模拟四票九人、事件乱序、手动选择和取消。实战不自动发起排队测试。

## 2026-12-20 实时战绩行无法点击

- 旧版只有卡片顶部能打开玩家标签，历史行是普通 div。改用原生按钮和原始比赛编号，检查缓存和返回编号。切区或关闭后不接受旧结果。
- 构建后运行 `npm run test:live`。跳转后用 `.player-tab.active` 定位当前标签，首个 `.hw-match` 可能属于隐藏的本人标签。

## 2026-12-20 局内英雄推荐消失、三选一没提示

- 推荐窗旧逻辑仅允许 ChampSelect，列表被截为前十。已扩展到读条、游戏中与重连，按完整目录显示。变更后先 build，再运行 test:companions 与 test:overlay。
- 旧版等待 OCR 完成才显示，若耗时接近固定轮询间隔，结果可能很快被下一帧清掉。新流程先显示三处识别进度，从扫描结束再等 750 ms。截图本身可以识别，不能只凭静态图断定实战唯一原因。
- 先核对前台游戏、InProgress、hex、本人英雄、显示器、自动检测、悬浮窗，再查离线词库与缩放。用原始分辨率、不同高度、标注后截图验证，避免只测合成卡片。
- Electron 透明窗口若一直隐藏，截图测试会挂起。用 showInactive() 显示隔离测试窗，不抢焦点。测试时确保加载的是新构建的 out/。

## 2026-12-22 国服商城看得到每日宝箱，通用商品目录查不到

- 在本机通用目录和两版报价中均未找到每日免费宝箱。腾讯公开活动目录中有准确的免费商品信息。上架状态、价格、每日额度和个人剩余次数须分开校验。
- 后台窗口消息在隔离 Chromium 测试中能引起焦点切换，且真实客户端窗口权限不同。发布版取消了窗口操作路径，不使用全局鼠标、按键或截图兜底。
- 商品版本校验针对 `var goods_data=` 前缀及解压后的原始字节。登录过期时应引导重新登录官网，不能把未登录当作 0 次。回执不明保留当天待确认记录，核对按钮只读。
- Windows 上使用 `@electron/asar` 检查发布文件时，用 `path.join("out", "main", "index.js")` 传入平台路径。直接传入带正斜线的路径可能出现归档中找不到文件。

## 官网窗口看不到「登录」或登录后商城未确认

- 0.6.3 窗口宽 1140 时，官网头部最小宽度为 1230 CSS px，登录链接从 x=1188 开始，超出客户区。最大化可临时解决。修复为按当前显示器工作区居中，按网页客户区宽度适配，认证页保持原比例。验证时核对入口边界和该点实际元素，不能只检查文字存在。
- 0.6.3 关窗后若只显示「重新登录」，重启并恢复已保存的大区后可能出现「检查资格」。实测自动领取关闭时可只读复查，但本次商城仍未确认登录。回环测试只证明模拟会话在关窗时仍有效，不能确认真实会话或重启后的登录状态。
- 0.6.4 起可在开关关闭时直接点「只检查资格」，仍未确认时由用户选择「登录道聚城」。不读取凭证，不把未登录判定为零次。
