# Microsoft Edge 加载项商店提交草稿

> 状态：v0.1.5 已同步公开 GitHub，并已提交 Microsoft Edge 加载项商店；Partner Center 当前状态为 **In review**，正式上架仍需等待审核。提交情况见文末「发布记录」。

## 账户与包

- 入口：<https://partner.microsoft.com/dashboard/microsoftedge/overview>
- 首次提交需要有效的 Microsoft Partner Center 账户，并接受 Microsoft Edge Add-ons Developer Agreement。
- 上传包：`dist/bili-web-enhancer-0.1.5.zip`，包含包根目录的 `manifest.json`；`dev/`、`tests/`、`store/` 不进入扩展包。
- SHA-256：`75B89412BF9CA2146A898C453BA3A5A13F4E2A48164CFD53AC1E1F747AFA1BA7`
- 最新版：0.1.5（独立非官方名称、缩短清单显示名；保留宽度/标题各自的总开关和当前值下拉选择器；开发者版本，商店状态见发布记录）。
- 官方流程参考：<https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension>

## 商店资料

### 单一用途（Single purpose）

让 Microsoft Edge 上的 B 站桌面视频页用户按自己的习惯查看右侧推荐栏：调整推荐栏宽度，并选择推荐视频标题是否完整展开。不涉及账号、视频下载或其他独立功能。

### 权限说明（Permission justification）

- `storage`：只用来在本机 `chrome.storage.local` 保存右栏宽度档位、自定义像素、标题展开开关和标题显示方式；不上传，不同步。
- 站点访问：内容脚本只匹配 `https://www.bilibili.com/*`，作用是在 B 站桌面视频页向页面添加样式，使已选设置生效。不申请 `tabs`、`cookies`、`history`、`scripting`、`webRequest` 等权限，不读取页面正文或账号资料。

### 远程代码与数据

- Remote code：**No**。扩展是无外部依赖的原生 JavaScript；不注入远程脚本，不连接任何服务器，不使用统计或分析。
- 收集的数据：无。只有用户自己的设置在本地存储；不包含个人身份信息、健康信息、财务信息、认证信息、个人通信、位置、浏览历史等。
- 隐私政策：<https://github.com/fiao-wo/bili-web-enhancer/blob/main/PRIVACY.md>（仓库内 [PRIVACY.md](../PRIVACY.md) 的公开链接）。

### 分类与支持

- Category：Productivity（效率）
- Support：<https://github.com/fiao-wo/bili-web-enhancer/issues>
- Website：<https://github.com/fiao-wo/bili-web-enhancer>
- Mature content：No

### 中文（zh-CN）商店描述草案

想在 B 站桌面视频页更舒服地看右侧推荐吗？这个扩展让你按自己的习惯调整推荐栏。点击工具栏图标会打开一个紧凑快捷面板：宽度和推荐标题各有一个独立总开关，旁边的下拉选择器显示当前值，点开即可选择具体方案。宽度可选原版比例、轻量加宽、舒适宽栏、超大宽栏或随窗口伸展的无上限；标题可选完整展开或用指针 / 键盘聚焦时展开。关闭宽度开关会恢复 B 站原生比例，关闭标题开关会恢复原生两行截断，并各自记住上次选择，再次打开即可恢复。点击底部「完整设置」还能设置 240–640 像素的自定义宽度、自定义标题显示方式等。设置只保存在本机 Edge 中，修改后立即作用于已打开的视频页。窗口较窄时保留 B 站原生布局；达到各方案的生效阈值后，推荐栏按所选宽度显示，无上限模式下还会随可用空间继续加宽。

### Short description

为桌面视频页自定义右侧推荐栏宽度，并独立控制推荐标题的展开方式。

> 商店的扩展名称与短描述由包内 `manifest.json` 提供，上传后为只读。最终清单名称定为「右侧推荐栏宽度与标题自定义」，不以平台名作为主名称，以减少商标和官方关联误认。

### 搜索词草案

`哔哩哔哩`、`B站`、`推荐栏`、`推荐标题`、`侧边栏宽度`、`页面宽度`

## 素材

| 项目 | 要求 | 本机素材 | 状态 |
| --- | --- | --- | --- |
| Extension logo | 1:1，建议 300×300，最少 128×128 | `store/logo-300.png` | 已生成 |
| 小宣传图 | 440×280，可选 | — | 可选，未制作 |
| 大宣传图 | 1400×560，可选 | — | 可选，未制作 |
| 截图 | 640×480 或 1280×800，最多 6 张，可选 | README 配图为 1000×950 设置页与 2400×1350 页面测量截图，不满足商店尺寸；真实页面图的第三方内容已打码 | 若提交商店，建议另录 1280×800 截图，只展示自制设置页或经确认可公开的素材 |
| 隐私政策 URL | 如收集信息则必需 | <https://github.com/fiao-wo/bili-web-enhancer/blob/main/PRIVACY.md> | 已随 v0.1.5 公开 |

## 认证测试说明草案

1. 从商店安装扩展，打开 `edge://extensions` 确认无加载错误。
2. 点击工具栏里的扩展图标，确认弹出的是紧凑快捷面板而不是完整设置页。确认“推荐栏宽度”和“推荐标题”各有一个开关和一个显示当前值的下拉选择器。打开“推荐栏宽度”，在菜单中选择「舒适宽栏 · 520 px」；“推荐标题”的菜单中选择「完整展开」。关闭宽度开关应回到“原版比例”，再次打开应恢复刚才的方案。
3. 打开任意 `https://www.bilibili.com/video/…` 桌面页面，将窗口拉宽到约 2260 px 或更宽。右侧推荐栏应从 2260 px 起继续变宽，推荐标题完整显示。
4. 在快捷面板关闭“推荐标题”开关，页面标题应恢复两行截断；右栏宽度不变。再次打开应恢复上次的展开方式。
5. 测试无需登录或特殊账号。扩展不请求网络，不收集测试数据。

## 已完成的提交

1. 最终名称已定为「右侧推荐栏宽度与标题自定义」，公开仓库与 v0.1.5 包已就绪。
2. 账户所有者已完成个人开发者账户注册及验证。
3. 已上传 v0.1.5 zip，Partner Center 显示包验证通过（Version 0.1.5，Permissions: storage）。
4. 已填写 Availability（Public，241/241 markets）、Properties（Productivity，GitHub 网站与 Issues）、Privacy（不收集用户数据、无远程代码、隐私政策 URL）以及 Store listing（中文介绍与 300×300 logo）。
5. 已点击 Publish 提交审核；Partner Center 的 Extension overview 当前显示 **In review**，预计最长 7 个工作日内回复。

## 版权与非官方声明

- 源码、图标、快捷面板和设置页截图均为自制，MIT 许可；未打包第三方代码、字体、图片或视频素材。名称中的平台/浏览器名称仅作兼容性描述，详见根目录 [NOTICE.md](../NOTICE.md)。
- 公开仓库只保留已打码的真实页面截图；旧未打码截图、旧 zip 与含私人邮箱的旧 Git 历史已隔离，不推送公开仓库。
- 本扩展不是 Bili-Space 的浏览器插件或客户端插件，也不使用 Bili-Space 名称、图标或代码。

## 发布记录

- GitHub：2026-12-30 推送到公开仓库 <https://github.com/fiao-wo/bili-web-enhancer>，`main` 分支首个公开提交 `b690436656f76d04d642b9d853e839320c8d377e`（35 个文件，包含脱敏截图与干净的公开历史）；v0.1.5 发布包 SHA-256 `75B89412BF9CA2146A898C453BA3A5A13F4E2A48164CFD53AC1E1F747AFA1BA7`。发布包未包含本文件，因此记录状态更新不改变包的哈希。
- Microsoft Edge 加载项商店：2026-12-30 已提交 v0.1.5 供认证审核；Partner Center 状态 **In review**，预计最长 7 个工作日。Product ID：`3c54996c-cd9e-418b-b89d-940d7eb44157`；Store ID：`0RDCKFWPSWZF`；CRX ID：`mnlbampjojgbpfplphgdbfcbpdobanap`。上架后才会生成商店 URL；正式上架前不能宣传为已上架。
- 说明：提交的 zip 与 GitHub 起始提交中的 README 写于提交前；这份发布记录和仓库 README 的 In review 状态是提交后追加的文档信息，不影响扩展运行代码，也不改变已提交包的 SHA-256。
