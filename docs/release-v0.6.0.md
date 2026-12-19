## PEARLJAM HEX v0.6.0 · Windows x64 预发布

新版首页会根据客户端状态切换入口。未登录时可以浏览英雄数据，登录后可以查看自己的战绩，进入选人或游戏后可以直接打开实时对局。

[安装版](https://github.com/pearljamx/league-assistant-cn/releases/download/v0.6.0/PearljamHex-0.6.0-x64-Setup.exe) · [便携版](https://github.com/pearljamx/league-assistant-cn/releases/download/v0.6.0/PearljamHex-0.6.0-x64-Portable.exe) · [SHA256SUMS](https://github.com/pearljamx/league-assistant-cn/releases/download/v0.6.0/SHA256SUMS)

### 首页与外观

- 蓝紫色玻璃猫图标搭配日间、夜间两幅首页插画。打开「设置 → 通用 → 外观」，可选跟随系统、浅色或深色。Mini 窗和英雄推荐窗同步切换，游戏内标注保留深色高对比度。
- 在首页可直接调整自动接受、结算后自动回房、海克斯自动识别和游戏内悬浮窗。自动接受、自动匹配和自动回房默认关闭。
- 用 `Ctrl+K` 搜索召唤师，`Ctrl+B` 收起或展开侧栏，`Ctrl+,` 打开设置，`Esc` 关闭弹窗。

![新版浅色首页](https://raw.githubusercontent.com/pearljamx/league-assistant-cn/v0.6.0/docs/screenshots/home-light.png)

[查看深色首页](https://github.com/pearljamx/league-assistant-cn/blob/v0.6.0/docs/screenshots/home-dark.png)

### 实时对局与战绩

- 宽窗口每队一排五人，窄窗口自动换行。近期战绩可在玩家卡片内滚动。
- 只有完整公开 Riot ID 时，会核对名称和标签，减少查错人的情况。身份未公开、战绩无权访问和暂无记录分别提示。
- 如果本人本机记录里有与该玩家的共同对局，卡片会单独列出「与你同局」。这些记录不混入对方近期统计、复制内容或选人聊天。无法查看对方设为私密的完整历史。

### 安装与更新

- 适用于 Windows 10/11 x64。两种版本均内置 OCR，无需另装 Python 或 Node.js。
- v0.4.2 和 v0.5.0 安装版可从「设置 → 关于」检查更新。v0.4.0、v0.4.1 或更早版本请退出旧版后手动运行 Setup。便携版请退出旧版后运行新的 Portable。
- **从 v0.4.2 直接升级时**，海克斯自动识别会默认开启一次。如需关闭，请在「首页 → 快捷控制」关闭「海克斯自动识别」，重启后仍会保留。已在 v0.5.0 保存的开关状态会沿用。
- 在「设置 → 关于」确认版本为 `v0.6.0`。应用沿用原有用户数据目录。程序未进行代码签名，Windows 可能提示未知发布者。

本次已完成隔离界面测试和便携版启动测试。真实十人对局、游戏内多屏标注和升级后的自动操作仍需实战验证。请在正常使用时确认设置符合自己的习惯。
