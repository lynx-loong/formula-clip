# 公式快贴 · Formula Clip

**把公式截图变成能直接粘贴的 LaTeX。** 拖入图片，或截图后粘贴，识别结果自动复制为 `$...$`。

使用 DeepSeek 的图片识别接口；每个人使用自己的 API Key。无需安装 Python、编译前端或下载模型。

## 下载后能直接用吗？

**首次使用需要完成三件事：安装 Node.js → 解压程序 → 在设置里填写自己的 DeepSeek API Key。** Windows 配置完成后，以后双击 `start.cmd` 即可打开。

当前 ZIP **没有内置 Node.js，也没有附赠 API Key 或 API 额度**。程序免费开源；识别时由你自己的 DeepSeek 账户支付 API 费用。

| 需要准备 | 具体要求 |
| --- | --- |
| 电脑 | Windows 10 / 11 推荐使用双击启动；macOS / Linux 使用终端启动 |
| Node.js | 22 或更新版本，建议选官网 LTS 安装包，只需安装一次 |
| DeepSeek API Key | 在 DeepSeek 开放平台自行创建，账户需有可用 API 余额 |
| 网络 | 使用时能访问 DeepSeek 官方 API |
| 其他软件 | 无需 Git、Python、Docker，也不需要运行 `npm install` |

**从这里开始：** [下载最新版本](https://github.com/lynx-loong/formula-clip/releases/latest) · [逐步配置与常见问题](使用说明.md)。下载解压后也可以先双击文件夹里的 `先看这里.txt`。

## 能做什么

- 拖入、选择或粘贴公式截图，自动识别。
- 预览公式排版，并直接修改 LaTeX 源码。
- 一键复制，或识别完成后自动复制。
- 切换 `$...$`、`$$...$$` 和纯 LaTeX。
- 支持 PNG、JPG、WebP、GIF，单张最大 12 MB。
- Windows 双击打开独立小窗口；macOS / Linux 通过本机浏览器使用。

## 快速开始

### Windows

1. 打开 [Node.js 下载页](https://nodejs.org/en/download)，选择 Windows、适合自己电脑的架构和 LTS 版本，下载 `.msi` 安装包。按默认选项安装，保留添加到 PATH 的选项。安装后重新打开终端，运行 `node --version`，确认显示 22 或更高版本。
2. 打开 [最新发布页](https://github.com/lynx-loong/formula-clip/releases/latest)，在 **Assets** 中下载 `formula-clip-v<版本号>.zip`。右键选择「全部解压」，进入解压后的 `formula-clip` 文件夹；不要在压缩包内部运行，也不要只复制一个启动文件。
3. 双击 **`start.cmd`**；也可用 `启动公式快贴.vbs` 静默启动。看到「公式快贴」窗口，即表示程序已启动。
4. 登录 [DeepSeek 开放平台的 API Keys 页面](https://platform.deepseek.com/api_keys)，创建并复制自己的 API Key。在小窗口右上角点击齿轮，粘贴到「API Key」，点击「保存设置」。Key 是开放平台生成的密钥，不是登录密码。
5. 再次打开齿轮，点击「测试已保存的连接」。连接成功后关闭设置，点击「用示例试试」，看到公式预览和「已复制」即完成验证。**示例识别也会消耗你的 API 额度。**
6. 按 **Win + Shift + S** 截图，回到窗口按 **Ctrl + V**；识别后去笔记中粘贴。

Windows 会加密保存 Key；下次在同一账户、同一程序文件夹启动时不用重填。界面的绿点表示已配置 Key，完整识别是否可用以示例测试为准。窗口优先使用 Microsoft Edge 应用模式；没有 Edge 时使用默认浏览器。详细排错见 [使用说明](使用说明.md)。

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

支持 LaTeX 的 Markdown、Obsidian、Typora 等可以直接粘贴。使用 Word 时请选择纯 LaTeX，先进入 Word 公式编辑框，并确认公式输入格式为 LaTeX。

识别结果需要核对，尤其是字母形状、上下标、粗体和矩阵元素。尽量只截取公式区域，并保留完整的上下标和分数。

## Key、图片与隐私

- 仓库和发布包不包含任何人的 Key、凭据、浏览器资料或运行日志。
- Windows 在 `.local/key.dpapi` 中保存当前系统用户加密的 Key；这个文件只适用于保存它的 Windows 账户，请勿分享。
- macOS / Linux 在内存中使用 Key，不在磁盘上保存。
- Key 不会发送给前端；前端设置接口只接受新 Key，不返回已有 Key。
- 仅在识别时向 DeepSeek 官方接口发送你选择的图片与识别提示，不保存上传图片或识别历史。内置示例会随源码提供；点击示例也会产生一次真实 API 请求。
- API 使用量由你的 DeepSeek 账户付费；本项目不提供共享额度。
- 服务只监听本机回环地址，不适合作为多用户公共网站部署。

模型名为 `deepseek-flash`，接口为 `https://api.deepseek.com/chat/completions`，关闭思考模式以缩短公式转写等待时间。模型的版本和图片能力以 [DeepSeek 官方文档](https://api-docs.deepseek.com/guides/vision) 为准。

## 目录与开发

```text
public/         网页、样式、示例与本地 KaTeX 资源
lib/            识别、LaTeX 清理和 Windows 集成
server.mjs      仅本机可访问的服务
launch.ps1      Windows 启动与窗口管理
tests/          无真实 API 费用的自动测试
scripts/        发布前扫描与打包
.local/         本机加密凭据，忽略提交
.runtime/       本机运行信息，忽略提交
```

```sh
npm test
npm run check:release
npm run pack:release
```

测试使用模拟 API，不需要 Key。`check:release` 检查 Git 暂存区，拒绝凭据文件、疑似真实令牌、个人绝对路径和运行产物。`pack:release` 扫描已提交的版本，再通过 `git archive` 生成 ZIP 和 SHA-256 校验文件；未跟踪的个人配置不会打入发布包。

默认端口为 `17329`，冲突时自动选择可用端口。可通过 `FORMULA_CLIP_PORT` 修改，设为 `0` 可自动分配。关闭所有界面后，服务在约 10 分钟空闲后退出；终端启动时也可用 **Ctrl + C** 结束。

GitHub Actions 在 Windows、macOS、Linux 的 Node.js 22 / 24 环境运行测试和发布扫描。其他系统的原生窗口和剪贴板集成未提供；浏览器模式的实际兼容性取决于系统与浏览器。

## 开源许可

[MIT](LICENSE)。公式预览使用 KaTeX 0.19.1，其 MIT 许可保留在 [public/vendor/katex/LICENSE](public/vendor/katex/LICENSE)。更多说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
