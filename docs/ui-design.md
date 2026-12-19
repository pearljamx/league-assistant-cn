# PEARLJAM HEX 界面与品牌

## 使用方式

| 场景 | 操作或展示 |
| --- | --- |
| 等待连接 | 首页可浏览英雄数据，或进入海克斯识别设置 |
| 已登录 | 首页主按钮直达自己的战绩 |
| 选人及对局 | 首页直达实时对局。只能查看客户端已公开的阵容和获准读取的记录 |
| 外观 | 设置 → 通用。主窗、Mini 窗、英雄推荐窗共用跟随系统、浅色、深色三档 |
| 最小窗口 | 1040 × 700。侧栏可以收起，`Ctrl+B` 可随时展开。表格和玩家卡片以实际内容宽度重新排版 |
| 键盘 | `Ctrl+K` 搜索，`Ctrl+,` 打开设置，`Esc` 退出弹窗，焦点回到原入口 |

## 界面取舍

Windows 下继续使用 Electron、Vue 和 TypeScript，以便保留国服连接、双小窗、识别与现有设置。布局参考 [Apple 的侧栏指南](https://developer.apple.com/design/human-interface-guidelines/sidebars) 和 [图标指南](https://developer.apple.com/design/human-interface-guidelines/icons)。分组侧栏负责导航，卡片和设置列表承载内容。透明、渐变和高光主要用在图标与导航背景，战绩列表使用实色表面保证可读性。

- [主题](../src/renderer/src/theme.css) 提供系统色、强调色、面板和焦点颜色。显式主题优先于系统偏好，跟随系统时响应亮暗变化。游戏内悬浮窗保持高对比度。界面遵循减少动态效果设置。
- [主界面](../src/renderer/src/App.vue) 保留各页状态和滚动位置。[侧栏导航](../src/renderer/src/components/shell/navigation.ts) 统一标题、图标和页面顺序。主窗口保留原生窗口按钮和贴靠布局，使用 `env(titlebar-area-width)` 避让系统按钮。
- [设置](../src/renderer/src/components/SettingsModal.vue) 和快捷开关共用原设置接口。只修改外观时，主进程更新窗口颜色并广播设置，不重置识别或自动操作。
- 操作图标沿用 Lucide，中文使用系统字体。没有新增运行时依赖，没有打包 SF Symbols 或 Apple 字体。

## 猫的形象

应用图标根据第四张照片的正脸特征手绘矢量图。保留白色鼻梁、粉色鼻头、绿眼与棕色虎斑。托盘和 24 像素以内的图标减少内耳、细纹和反光细节。原来项目内的原画保留在源目录，当前界面使用以下成品。

| 资源 | 用途 |
| --- | --- |
| [SVG 源文件](../resources/icon.svg) | 运行 `npm run brand:build` 重新导出应用、窗口与托盘图标 |
| [应用图标](../resources/icon.ico) · [高清 PNG](../resources/brand/pearljam-hex-1024.png) · [托盘 PNG](../resources/tray.png) | Windows ICO 包含 16、24、32、48、64、128、256 像素七档 |
| [浅色首页](../src/renderer/src/assets/summit-day.webp) | 第一张仰躺、白爪展开、小尖牙外露 |
| [关于页](../src/renderer/src/assets/summit-about.webp) | 第二张回头看镜头，一侧耳朵向外 |
| [深色首页](../src/renderer/src/assets/summit-night.webp) | 第三张钻被窝眯眼，用蓝色披风包住头 |

三张横幅使用 OpenAI 内置 ImageGen 参考提供的猫照片生成，保持 2172 × 724 原构图，导出为 WebP。图片不含界面文字和按钮，标题与操作由 [首页组件](../src/renderer/src/views/HomeView.vue) 渲染。微信照片原件、本机文件路径和凭据均不需要随项目分发。

## 实时战绩的边界

参考 [LeagueAkari 的实时战绩加载器](https://github.com/LeagueAkari/LeagueAkari/blob/main/src/main/shards/ongoing-game/match-history-loader.ts)，该模块按玩家 PUUID 与所选来源读取战绩，读取失败会设置错误状态。该实现不能证明被服务明确拒绝的记录仍然可查。

- [身份核对](../src/shared/public-identity.ts) 优先使用公开 PUUID。只有完整名字和标签时，核对返回的两项都匹配才会读取战绩。不能从英雄、位置或列表顺序推断身份。
- [历史来源](../src/main/providers/history.ts) 区分大区服务、客户端和本机缓存。认证失效、权限拒绝与临时网络故障有独立处理。私密、重开、时间不足和比分缺失的记录不进入实时汇总。
- [同局记录](../src/main/players.ts) 按本人账号和大区隔离。旧记录可以在本人再次加载同一局时补齐比分。无权访问对方历史时，如果本人有共同对局，实时卡片单独列出这些记录。未提供比分时显示横线。

## 回归与截图

在项目根目录依次运行 `npm run build`、`npm run test:appearance`、`npm run test:live`、`npm run test:companions`。这些脚本使用断网的合成账号，截图保存在 `artifacts/screenshots/`。十人图中的名字、段位、英雄和战绩均为测试数据。实战结果需要登录游戏后单独检查。

## ImageGen 生成记录

以下为生成最终插画所用的提示文本。照片序号按用户提供的顺序，初稿只用于提供场景风格。

<details>
<summary>浅色首页，参考图顺序为 1、4、2 和雪桥构图初稿</summary>

```text
Use case: stylized-concept, artwork for a Chinese desktop game companion, panoramic full-bleed illustration. Please create a 3:1 wide landscape banner, matching the blue snowy fantasy landscape and premium painterly finish of the LAST reference, but substitute the actual pet in the three personal cat photos as the only cat. The FIRST photo is a precise adorable pose reference. SECOND is its close-up face, THIRD shows coat markings and body proportions. Please keep the cat clearly identifiable: well-fed adult white Chinese domestic shorthair with a warm brown/black striped tabby cap and ears, long white blaze from center forehead down the nose, brown striped flanks framing a soft white belly, paired dark whisker stripes on cheeks, glossy very expressive sage green almond eyes with dark rims and pupils, small blush pink nose, white muzzle, white legs. Absolutely no blue eyes. No kitten.
On the right side at x=73% y=52% of the banner the cat lies flat on its back at the front edge of a snow-dusted fantasy bridge, its head hanging back towards the viewer completely UPSIDE DOWN as in the FIRST photo. Ears near lower edge of head, pink nose and tiny comical white fangs ABOVE the eyes. White paws flopped out wide, relaxed and goofy, round white belly further back and tail sweeping to the right. Face quite large and the focal point, with its upside-down eyes looking at the viewer. Maintain correct feline anatomy, only two front white legs and two rear legs, side-lit fur with luminous periwinkle and gold edges. Rich soft sapphire cloak with a gold hem lies beneath the cat like a blanket and floats to the right. A single small glowing iridescent pearl in an ornate hexagonal gold frame floats at x=54% y=49%. Delicate curved light trails, few four-point stars and drifting snow. Alpine citadel far right and blue luminous sky over shimmering mountain peaks. Preserve the luminous, painterly style, charm and fantasy setting of the final art reference, not photographic.
Crucial layout for shallow background crop: All of the cat's face, ears, paws and pearl are within middle 60% of the height, leave space above and below. Entire left 45% is clean, light powder-blue luminous soft sky, misty hills at bottom, calm and empty to overlay UI later. Horizontal 3:1 storybook panorama. No text, interface, marks, lettering, logos, or border.
```

</details>

<details>
<summary>深色首页，参考图顺序为 3、4、2 和浅色首页</summary>

```text
Use case: stylized-concept. A companion NIGHT illustration for the LAST reference banner. Keep the same pet and setting but now snuggled up in a blanket at midnight. 3:1 ultrawide panoramic horizontal desktop game companion artwork, full bleed with absolutely no text. The FIRST reference is the exact pose and sleepy face, the SECOND and THIRD show the same pet's face markings and body. LAST image is the existing daytime banner for the same app, retain that delicate hand-painted fantasy art style, wide composition and the icy high stone bridge, the same floating glowing iridescent pearl inside a small magical intricate gold hexagon at x=50%, y=50%, with some drifting motes.
The exact pet from the photos, well-fed adult white short-haired cat with brown and black striped tabby cap and cheeks, narrow slightly asymmetric white blaze between the eyes widening down the nose, white chin and soft muzzle, very pink triangular nose, dark lined sage green eyes squinting with a cheeky contented grin as in the first photo, snuggled INSIDE a thick folded luminous royal blue velvet cape with gold embroidery as a plush blanket. The cat gazes almost straight at the viewer slightly chin-up with both cheeks squished by its warm blanket as in photo 1. The blanket drapes over the top of its head like the photograph, soft fabric framing its face. The sleepy face is a focal point at x=71%, y=52% of the picture and takes up 40% of the picture's height, with one white paw peeking out next to it. The warm golden edges of the blue blanket and the softly lit realistic fur contrast with the cold purple snow. One single cat. No bright blue eyes.
Background at night, moonlit periwinkle and deep midnight indigo alpine starry sky, snowy peaks, far-off magical ice fortress with a few warm lit windows in upper right, flowing violet aurora ribbons and glistening blue crystals on right. IMPORTANT: the entire left 44% must be very dark calm deep navy indigo smooth open sky with only a few small stars and very faint distant mountain layers at bottom for the app to overlay white text later. No bright lights or strong contrast on left. A panoramic, balanced, shallow 3:1 composition with all action in middle right, keep the pearl, cat face, paw within middle 65% of height. No lettering, graphic symbols, logos, border or UI.
```

</details>

<details>
<summary>关于页，参考图顺序为 2、4 和深色首页</summary>

```text
Use case: stylized-concept. Asset: very wide, short, polished 3:1 panorama for a desktop app About panel. The first two images are photographs of the same pet to portray, the third image shows our desired fantasy illustration style and palette. Make a new illustration with only one cat. Faithfully paint the pet from the FIRST photo in that precise distinctive over-the-shoulder pose. An adult chubby brown tabby and white domestic shorthair, with the striped back toward viewer, head turned LEFT, slightly suspicious side-eye looking back at us, one ear slanted sideways, other upright. White blaze on forehead, white chest, pink nose, sage green eyes, brown and near black stripes. Details of markings in the second reference. Sitting in a cozy fantasy tower on sapphire velvet by a window looking out to indigo sky. In the distance tiny gold and blue stars floating. Thin gold trim on the velvet flowing to the right, and soft flares from the window. Crisp premium painterly fantasy illustration like the last image.
VERY IMPORTANT graphic layout: place cat entirely at FAR RIGHT, head CENTER x=81%, y=48%, full head size (including ears) fits in the center 58% HEIGHT, background to the left is smooth gradually fading into a rich, dark near-solid midnight blue and deep violet. The entire left 64% of the image MUST BE VERY DARK ALMOST EMPTY, completely calm with just the slightest hint of aurora lights. Nothing in front of cat. Do not add any pearl or other icons. Full-bleed 3:1 horizontal background, no border, no text, no letters, no app or interface, no watermark.
```

</details>
