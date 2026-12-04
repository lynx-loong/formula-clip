# 公式快贴 · Formula Clip

**把公式截图变成能直接粘贴的 LaTeX。** 拖入图片，或截图后粘贴，识别结果自动复制为 `$...$`。

使用 DeepSeek 的图片识别接口；每个人使用自己的 API Key。无需安装 Python、编译前端或下载模型。

## 下载后能直接用吗？

**Windows：下载 EXE → 双击打开 → 填写自己的 DeepSeek API Key。** 缺少 Node.js 时会自动从官网下载、校验并缓存运行环境，无需手动安装或管理员权限。首次打开后可以在开始菜单搜索「公式快贴」，或把它固定到任务栏。

EXE 是带启动界面的在线启动器，包含本项目的公开程序文件；首次缺少运行环境时需要联网下载一次，后续复用本机缓存。程序不附赠 API Key 或 API 额度；识别时由你自己的 DeepSeek 账户支付 API 费用。

| 需要准备 | 具体要求 |
| --- | --- |
| 电脑 | 64 位 Windows 10 / 11 使用 EXE；macOS / Linux 使用源码 ZIP 和终端 |
| Node.js | Windows 自动准备；macOS / Linux 手动安装 22 或更新版本 |
| DeepSeek API Key | 在 DeepSeek 开放平台自行创建，账户需有可用 API 余额 |
| 网络 | 识别时访问 DeepSeek；首次自动下载运行环境还需访问 nodejs.org |
| 其他软件 | Windows 的独立窗口使用系统 WebView2 运行时。如果系统缺少它，程序会提供微软官方下载入口。无需 Git、Python、Docker，也不需要运行 `npm install` |

**从这里开始：** [下载最新版本](https://github.com/lynx-loong/formula-clip/releases/latest)，Windows 选择 `FormulaClip-v<版本号>-windows.exe`。详见 [逐步配置与常见问题](使用说明.md)。

## 能做什么

- 拖入、选择或粘贴公式截图，自动识别。
- 预览公式排版，并直接修改 LaTeX 源码。
- 一键复制，或识别完成后自动复制。
- 切换 `$...$`、`$$...$$`、纯 LaTeX 和 `boxed` 带框公式（`$\boxed{...}$`）。
- 支持 PNG、JPG、WebP、GIF，单张最大 12 MB。
- Windows 双击打开独立小窗口；macOS / Linux 通过本机浏览器使用。
- Windows EXE 支持全局截图快捷键、托盘后台运行，以及识别完成后的小通知。

## 快速开始

### Windows

1. 打开 [最新发布页](https://github.com/lynx-loong/formula-clip/releases/latest)，在 **Assets** 中下载 **`FormulaClip-v<版本号>-windows.exe`**，保存到自己方便找到的位置。
2. 双击 EXE。已有 Node.js 22+ 会直接使用，缺少时自动从 Node.js 官网下载校验。程序会创建「公式快贴」开始菜单入口，无需解压、运行安装向导或修改环境变量。
3. 等待「公式快贴」窗口打开，看到右上角「请设置 API Key」是正常状态。
4. 登录 [DeepSeek 开放平台的 API Keys 页面](https://platform.deepseek.com/api_keys)，创建并复制自己的 API Key。在小窗口右上角点击齿轮，粘贴到「API Key」，点击「保存设置」。Key 是开放平台生成的密钥，不是登录密码。
5. 再次打开齿轮，点击「测试已保存的连接」。连接成功后关闭设置，点击「用示例试试」，看到公式预览和「已复制」即完成验证。**示例识别也会消耗你的 API 额度。**
6. 按 **Win + Shift + S** 截图，回到窗口按 **Ctrl + V**；识别后去笔记中粘贴。

在任务栏右键蓝色 **ƒ 公式快贴** 图标，选「固定到任务栏」。之后点击图标即可打开或唤回主窗口。更新时从托盘退出旧版，再双击新版 EXE，原来的任务栏入口会继续打开同一位置的程序。

### 不切窗口：全局截图快捷键（Windows EXE）

打开新版 EXE 并配置 Key 后，右下角托盘会保留公式快贴。可以关闭主窗口，在其他软件中直接使用：

| 快捷键 | 操作 |
| --- | --- |
| **Ctrl + Alt + V** | 先用 Win + Shift + S 等工具截图，再按此键，直接识别剪贴板图片 |
| **Ctrl + Alt + S** | 调出系统框选截图，完成本次截图后自动识别，无需再粘贴 |

完成后按主窗口中选定的**输出格式**自动复制，右下角显示约 5 秒的小通知，不抢走正在使用的窗口焦点；直接 **Ctrl + V** 粘贴即可。点击通知或双击托盘可查看结果。默认是 `$...$`；选择 **boxed 带框** 后，快捷键会复制 `$\boxed{...}$`，该设置在关闭窗口、重启和升级后保留。全局模式始终自动复制，网页的自动复制开关只控制网页操作。

识别期间如果你复制了其他文字或不同的图片，程序会保留新的剪贴板，通知你打开结果手动复制。同一张截图被系统或截图工具刷新时，会比较图片像素，仍正常复制公式，不会只因变化编号不同而停止。剪贴板被占用时会重试，并在仍无法写入时单独提示。无图片、未设置 Key、识别失败都会给出提示。`Ctrl+Alt+S` 等待截图时可按 Esc、再次按该快捷键或在托盘中取消；等待 90 秒后也会停止。

只会在你按下快捷键或使用托盘菜单时读取图片；不会自动上传平时复制的图片。主窗口关闭后，EXE 继续在托盘运行；需要停止快捷键时，右键托盘选择「退出后台快捷键」。不自动随开机启动。快捷键被占用时会提示，可使用托盘右键菜单。源码 ZIP / 浏览器模式保留原有拖图与粘贴操作，不提供这些全局快捷键。

EXE 将启动程序、缓存和加密 Key 保存在当前用户的 `%LOCALAPPDATA%/FormulaClip`，更新 EXE 后可复用 Key。界面的绿点表示已配置 Key，完整识别是否可用以示例测试为准。

如果选择源码 ZIP，完整解压后双击 `start.cmd` 或 `启动公式快贴.vbs`，同样会在缺少 Node.js 时自动下载。源码模式的 Key 仍保存在项目内的 `.local`。EXE 与源码 ZIP 的配置互相独立。

运行环境固定版本与官方校验值见 `runtime/node-manifest.json`。支持 x64 / ARM64 下载选择；Windows x64 已自动验证，ARM64 尚未实机验证。EXE 尚未代码签名，Windows 可能提示发布者未知，请核对下载来源与附带的 SHA-256 文件。详细排错见 [使用说明](使用说明.md)。

### macOS / Linux，或从终端启动

安装 Node.js 22 或更新版本，下载并解压同一个 ZIP。在终端输入 `cd `（末尾保留空格），将解压后的项目文件夹拖入终端，再按回车；确认该文件夹内有 `package.json`，然后运行：

```sh
npm start
```

打开终端显示的本机地址，在设置中填写自己的 Key，保存后重新打开设置测试连接，再用示例完成识别验证。不需要运行 `npm install`。使用期间保留这个终端，结束时在终端按 **Ctrl + C**。完整步骤见 [使用说明](使用说明.md)。

macOS / Linux 的 Key 仅在本次服务运行中保留；重启后需重新填写。复制和「粘贴截图」使用浏览器剪贴板权限；如果浏览器不支持读取图片，可直接按系统粘贴快捷键或拖入图片。自动复制受到浏览器权限和窗口焦点限制时，点击「复制公式」即可。macOS 粘贴使用 **⌘V**。

### 可选：使用环境变量

普通使用者直接在窗口内填 Key 即可，无需修改文件。也可以通过 `DEEPSEEK_API_KEY` 环境变量设置 Key。若习惯使用配置文件，将 `.env.example` 复制为 `.env`，在本机填写后运行：

```sh
npm run start:env
```

`.env` 不会自动加载，双击 `start.cmd`、VBS 或运行 `npm start` 都不会读取它，只有上述命令会读取它。`.env` 是明文配置，请不要提交或分享填写后的文件。Windows 使用界面配置即可加密保存 Key。

## 使用示例

输入截图里的公式：

![公式截图示例](public/example.png)

识别后复制的文本类似：

```latex
$\phi(x,c)=e^{-\frac{\|x-c\|^2}{2\sigma^2}}$
```

默认开启「识别后自动复制」。切换输出格式也会同步更新剪贴板。编辑源码后，请点击「复制公式」或按 **Ctrl / ⌘ + Shift + C**。

选择 **boxed 带框** 时，预览会加边框，复制内容形如 `$\boxed{x^2+y^2=z^2}$`。切回其他格式可去掉程序添加的框，不需要重新识别。输出格式保存在本机 `.local/preferences.json`（EXE 位于当前用户应用数据目录），主窗口和全局截图快捷键共用。

支持 LaTeX 的 Markdown、Obsidian、Typora 等可以直接粘贴。使用 Word 时请选择纯 LaTeX，先进入 Word 公式编辑框，并确认公式输入格式为 LaTeX。

识别结果需要核对，尤其是字母形状、上下标、粗体和矩阵元素。尽量只截取公式区域，并保留完整的上下标和分数。

## Key、图片与隐私

- 仓库和发布包不包含任何人的 Key、凭据、浏览器资料或运行日志。
- Windows EXE 在 `%LOCALAPPDATA%/FormulaClip/.local/key.dpapi` 保存当前系统用户加密的 Key；源码模式在项目内 `.local/key.dpapi` 保存。这个文件只适用于保存它的 Windows 账户，请勿分享。
- macOS / Linux 在内存中使用 Key，不在磁盘上保存。
- Key 不会发送给前端；前端设置接口只接受新 Key，不返回已有 Key。
- 仅在识别时向 DeepSeek 官方接口发送你选择的图片与识别提示，不将上传图片或识别历史写入磁盘。全局模式在服务内存中保留最近一次截图与结果，供主窗口查看；停止服务后清除。内置示例会随源码提供；点击示例也会产生一次真实 API 请求。
- API 使用量由你的 DeepSeek 账户付费；本项目不提供共享额度。
- 服务只监听本机回环地址，不适合作为多用户公共网站部署。

模型名为 `deepseek-flash`，接口为 `https://api.deepseek.com/chat/completions`，关闭思考模式以缩短公式转写等待时间。模型的版本和图片能力以 [DeepSeek 官方文档](https://api-docs.deepseek.com/guides/vision) 为准。

## 目录与开发

```text
public/         网页、样式、示例与本地 KaTeX 资源
lib/            识别、LaTeX 清理和 Windows 集成
server.mjs      仅本机可访问的服务
launch.ps1      Windows 启动与窗口管理
windows/        可审查的 EXE 启动器源码
runtime/        官方 Node.js 下载版本与校验值
tests/          无真实 API 费用的自动测试
scripts/        发布前扫描与打包
.local/         本机加密凭据，忽略提交
.runtime/       本机运行信息，忽略提交
```

```sh
npm test
npm run check:release
npm run pack:release
npm run build:windows
```

测试使用模拟 API，不需要 Key。`check:release` 检查 Git 暂存区，拒绝凭据文件、疑似真实令牌、个人绝对路径和运行产物。`pack:release` 扫描已提交的版本，再通过 `git archive` 生成 ZIP 和 SHA-256 校验文件；未跟踪的个人配置不会打入发布包。`build:windows` 在 Windows 上用系统 .NET Framework 编译器构建 EXE，嵌入同一份已扫描 ZIP。首次构建会从 NuGet 下载并校验固定版本的 WebView2 SDK。可运行 `node scripts/smoke-windows.mjs` 检查首次无 Key、重复启动和重启后凭据读取。加 `--managed-runtime` 可实际验证运行环境自动下载，需要联网。

默认端口为 `17329`，冲突时自动选择可用端口。可通过 `FORMULA_CLIP_PORT` 修改，设为 `0` 可自动分配。Windows EXE 托盘运行时保持服务可用；退出托盘并关闭所有界面后，服务在约 10 分钟空闲后退出。终端启动时也可用 **Ctrl + C** 结束。

GitHub Actions 在 Windows、macOS、Linux 的 Node.js 22 / 24 环境运行测试和发布扫描；macOS 使用明确的 `macos-15-intel` 机器标签。Windows EXE 在独立任务中完成测试、发布扫描、构建、启动与托盘验证后提供构建产物，不等待 macOS 机器分配。其他系统的原生窗口和剪贴板集成未提供；浏览器模式的实际兼容性取决于系统与浏览器。

## 开源许可

[MIT](LICENSE)。公式预览使用 KaTeX 0.19.1，其 MIT 许可保留在 [public/vendor/katex/LICENSE](public/vendor/katex/LICENSE)。更多说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
