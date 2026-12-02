# 公式快贴 · Formula Clip

**把公式截图变成能直接粘贴的 LaTeX。** 拖入图片，或截图后粘贴，识别结果自动复制为 `$...$`。

使用 DeepSeek 的图片识别接口；每个人使用自己的 API Key。无需安装 Python、编译前端或下载模型。

## 能做什么

- 拖入、选择或粘贴公式截图，自动识别。
- 预览公式排版，并直接修改 LaTeX 源码。
- 一键复制，或识别完成后自动复制。
- 切换 `$...$`、`$$...$$` 和纯 LaTeX。
- 支持 PNG、JPG、WebP、GIF，单张最大 12 MB。
- Windows 双击打开独立小窗口；macOS / Linux 通过本机浏览器使用。

## 快速开始

### Windows

1. 安装 [Node.js 22 或更新版本](https://nodejs.org/)，安装时保留添加到 PATH 的选项。
2. 下载本仓库 ZIP 并解压到任意文件夹，或用 Git 克隆。
3. 双击 `启动公式快贴.vbs`。如果系统不支持 VBS，双击 `start.cmd`。
4. 点击右上角齿轮，填写**自己的** DeepSeek API Key，保存。
5. 按 **Win + Shift + S** 截图，回到窗口按 **Ctrl + V**；识别后去笔记中粘贴。

窗口优先使用 Microsoft Edge 应用模式；没有 Edge 时使用默认浏览器。启动脚本按自身位置定位文件，不依赖固定盘符、用户名或安装目录。

### macOS / Linux，或从终端启动

安装 Node.js 22 或更新版本，在项目文件夹运行：

```sh
npm start
```

打开终端显示的本机地址，在设置中填写自己的 Key，拖入或粘贴图片即可。不需要运行 `npm install`。

macOS / Linux 的 Key 仅在本次服务运行中保留；重启后需重新填写。复制和「粘贴截图」使用浏览器剪贴板权限；如果浏览器不支持读取图片，可直接按系统粘贴快捷键或拖入图片。自动复制受到浏览器权限和窗口焦点限制时，点击「复制公式」即可。macOS 粘贴使用 **⌘V**。

### 可选：使用环境变量

也可以通过 `DEEPSEEK_API_KEY` 环境变量设置 Key。若习惯使用配置文件，将 `.env.example` 复制为 `.env`，在本机填写后运行：

```sh
npm run start:env
```

`.env` 不会自动加载，只有上述命令会读取它。不要提交或分享填写后的 `.env`。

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
