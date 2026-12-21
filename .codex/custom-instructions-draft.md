# Custom Instructions Draft

## Pending updates

## Pending update - 2026-10-29

### Reason

终端访问 GitHub 失败被误判为凭证无效；设置当前进程使用已启用的系统代理后认证成功。

### Suggested instruction

浏览器能访问但终端认证或下载失败时，先比较终端与系统代理路径，再判断凭证是否失效；优先临时设置当前进程，不更改全局网络配置，不输出凭证。

### Scope

- 全局适用

### Status

- Pending

## Pending update - 2026-10-29 - Desktop bridge

### Reason

类型检查和模拟函数测试没有发现 Vue 响应式对象无法跨 Electron 桥接的问题，隔离桌面界面场景才复现。

### Suggested instruction

桌面应用跨进程传递界面数据时，先转换为可复制的普通数据；需要验证写操作参数时优先使用隔离服务，避免测试直接修改用户的真实应用配置。

### Scope

- 全局适用

### Status

- Pending

## Pending update - 2026-10-29 - Async state

### Reason

离开页面、换账号或实时事件更新后，旧的网络请求和异步缓存读取仍可能完成，并覆盖新状态。

### Suggested instruction

异步操作依赖账号、页面、阶段或用户选择时，在返回后再次核对上下文；实时事件优先于较早的轮询结果。测试应覆盖响应乱序和切换后的缓存回退。

### Scope

- 全局适用

### Status

- Pending

## Pending update - 2026-12-19

### Reason

Windows 客户区、系统按钮与浏览器模拟视口的行为不同。新旧构建同名时，若启动目录选错会错误判断界面功能。

### Suggested instruction

桌面应用改版后，在最小和常用窗口尺寸验证浅色、深色、键盘焦点与系统按钮避让。预览包放在独立目录，启动验收时记录实际运行路径并检查新版本特有的界面元素。

### Scope

- 全局适用，针对桌面应用项目

### Status

- Pending

## Pending update - 2026-12-19 - Desktop release

### Reason

更新器能发现版本、下载校验完成、覆盖安装和重启分别需要验证。已有正式安装的电脑也可以安全检查前两步。

### Suggested instruction

发布桌面应用时，先核对标签、CI 和草稿附件，再从公开链接复验文件。用独立配置启动旧版副本测试更新和设置迁移，明确记录验证到哪一步，保留正在使用的安装与配置。

### Scope

- 全局适用，针对桌面应用发布

### Status

- Pending

## Pending update - 2026-12-20

### Reason

客户端接受回房请求与真正回到房间是两个时间点，赞誉页也可能晚于阶段事件出现。

### Suggested instruction

跨阶段自动操作以用户可见的目标状态确认完成。对中间页面晚到、重复事件、取消和换号做隔离测试，区分真实只读验证与实战写入。

### Scope

- 全局适用，针对异步客户端流程

### Status

- Pending

## Pending update - 2026-12-20 - 局内提示

### Reason

一张截图能识别出文字，仍可能出现弹窗过晚、坐标偏移或下一帧立刻清空。匿名的汇总数据也可能有多种逐人解释。

### Suggested instruction

排查实时弹窗时，用原图和实际数据依次验证定位、识别、窗口坐标和刷新时序，分开报告回放与实战结果。匿名或不完整的观测不能用来猜测具体玩家。

### Scope

- 全局适用，针对实时界面与状态识别

### Status

- Pending

## Pending update - 2026-12-22 - 后台领取

### Reason

即使不移动光标，向后台窗口发送点击也可能抢走焦点。领取请求超时后直接重发还可能重复操作。

### Suggested instruction

实现后台操作时优先选用获准的独立会话和固定范围接口，区分只读核验与正式提交。明确核对账号、价格和数量，先持久化提交状态。回执不明时只做只读核对，实测时不替用户确认真实交易。

### Scope

- 全局适用，针对自动领取和具有副作用的操作

### Status

- Pending

## Applied updates

项目经验：双窗/实时视图的写操作必须区分“浏览”与“应用”，写前重核当前身份与会话；与现有异步状态草案一致，本次不另加重复全局指令。

暂无；以上仅项目内草案，未修改全局设置。
