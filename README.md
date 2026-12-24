# Fan 的笔记

[网站](https://heythisisfan-n.github.io/) · [归档](https://heythisisfan-n.github.io/posts/) · [RSS](https://heythisisfan-n.github.io/index.xml) · [构建记录](https://github.com/HeythisisFan-n/HeythisisFan-n.github.io/actions)

Hugo 生成静态站点，GitHub Actions 将 `main` 部署到 GitHub Pages。站点直接使用仓库里的 HTML 和 CSS，没有主题依赖。微信同步在有公众号权限的本地电脑上运行。

## 工具与安装

| 工具 | 用途 |
| --- | --- |
| [Git](https://git-scm.com/) / [gh](https://cli.github.com/) | 提交、建仓、查看 Actions 和 Pages。日常构建不需要 gh。 |
| [Hugo Extended 0.153.0](https://github.com/gohugoio/hugo/releases/tag/v0.153.0) | 本地预览、生产构建、给微信输出渲染后的正文 |
| [Node.js](https://nodejs.org/) 22.14+ / npm | 执行同步脚本、安装锁定版本、运行测试 |
| [wechat-mp-cli 1.0.12](https://github.com/fatecannotbealtered/wechat-mp-cli) | 第三方 CLI，调用微信官方接口读取已发表列表、管理草稿、上传图片。随 npm 安装，无需全局安装。 |

```sh
npm ci --ignore-scripts
git config --local core.hooksPath .githooks
npm run dev
```

访问 http://localhost:1313/ 。`npm run dev` 包含草稿，`npm run build` 输出正式站点到 `public/`。Windows 若不允许执行 npm.ps1，使用 `npm.cmd`。

## 首次导入公众号

1. 用管理员或开发者微信扫码登录[微信开发者平台](https://developers.weixin.qq.com/platform/)，依次进入「我的业务 → 公众号/服务号 → 选择账号 → 基础信息 → 开发密钥」。记录 AppID，首次使用可启用 AppSecret；重置前确认对其他服务的影响。按后台要求将调用电脑的公网出口 IP 加入 API IP 白名单。在「接口管理 → API 权限与配额」核对已发表列表、草稿箱、素材管理和上传图文内图片权限。参见[微信官方说明](https://developers.weixin.qq.com/doc/oplatform/developers/product/subscription_service/appid.html)。
2. 本地复制 `.env.example` 为 `.env`（已有则直接编辑），填写 `WECHAT_MP_CLI_APP_ID` 和 `WECHAT_MP_CLI_APP_SECRET`。CLI 自动获取 `access_token`，无需配置消息推送 Token。不要提交密钥、导出文件或同步状态。使用前确认第三方 CLI 来源和版本。
3. 执行下面的命令。`check` 只检查列表读取能力，写入权限需要实际上传才能验证。

```sh
npm run wx -- check
npm run wx -- pull
git status --short
npm run dev
```

`pull` 按每页 20 组读取接口可见的已发表图文，按 `article_id` 与图文序号生成稳定目录 `content/posts/wx-…/`。HTML 转为 Markdown，微信 CDN 正文图片和封面保存到文章目录。请核对文章数、日期、链接和图片，尤其是视频、小程序卡片、复杂表格和排版；接口可见范围可能小于后台全部历史消息。遇到缺图或异常数据先修复后重跑。

### 已发表列表报 48001 时

[微信发布接口权限说明](https://developers.weixin.qq.com/doc/subscription/guide/product/publish.html)：自 2025 年 7 月起部分账号不再有发布接口权限。`check` 分别显示草稿箱 `draft`、永久图文素材 `asset` 和已发表列表 `publish` 的结果，任一无权限时退出码非零。若 `asset` 可用，按下列步骤选择性导入：

1. `npm run wx -- catalog` 生成 `.wechat/catalog.json`，仅在本机列出素材编号、标题和是否有正文。
2. 确认素材可公开后，将选定的 `id` 字符串写为 JSON 数组保存到 `.wechat/materials.json`，例如 `["编号一","编号二"]`。空正文不能入选。素材库可能包含未发表内容，逐篇核对。
3. 该文件存在时，`pull`、`sync`、`release` 改为只读取清单内的图文素材。新增素材需重新生成目录并人工追加编号。备份清单；切换到已发表列表前先核对重复文章。素材日期取创建时间，微信链接可能仅供预览。素材库无法覆盖所有历史发表记录，尤其是新版后台发表的文章。

还可以导入自己已获授权的 JSON 导出：

```sh
npm run wx -- import .wechat/export.json
```

支持 CLI 的 `data.item`、官方接口的 `item` 或以下数组。每个图文组使用唯一且固定的 `article_id`，时间为 Unix 秒。带图片时需联网。

```json
[{"article_id":"example-1","content":{"create_time":1700000000,"news_item":[
  {"title":"示例标题","url":"https://mp.weixin.qq.com/s/example","content":"<p>正文</p>"}
]}}]
```

导入完成后检查差异并提交。仓库公开，**即使 `draft: true`，提交的源文件也能被看到**。

```sh
git add content/posts
git diff --cached --stat
git commit -m "feat(posts): import articles from WeChat"
npm run release
```

## 日常写作与发布

```sh
hugo new content posts/my-first-note/index.md
```

在 `content/posts/my-first-note/` 放入 `cover.jpg` 和正文配图。正文用 `![说明](photo.jpg)`。修改标题、日期、标签、`cover`，准备公开时将 `draft` 改为 `false`。每篇使用独立目录，避免修改已发布文章的 URL。仅同步 `posts` 中已到发布时间且未过期的公开文章。

```sh
npm run wx -- preview
git add content/posts/my-first-note
git commit -m "feat(posts): publish my first note"
npm run release
```

`release` 要求 `main` 工作区干净、已包含远端最新提交。依次拉取微信、检查工作区、构建站点、写入微信草稿、推送 `main`。如果拉取产生变化，先检查并提交，再重新运行。最后到微信后台预览、确认并发表。**不会自动群发、删除或修改已发表原文**。两端发布没有事务保证，推送失败时排查后重试，保留 `.wechat/`。

| 命令 | 范围 |
| --- | --- |
| `npm run wx -- preview` | 本地渲染并检查封面、图片，执行 CLI dry-run；不查远端草稿 |
| `npm run wx -- push` | 只写公众号草稿，按原文 URL 和本地状态新增或更新 |
| `npm run wx -- sync` | 拉取已发表文章后写草稿，不提交或推送 Git |
| `git push origin main` | 只触发网站部署；适合改样式、文档或尚未取得微信权限时使用 |
| `npm test` | 临时站点 + 本地模拟微信 API，验证导入、上传、更新、去重与冲突 |

### 同步边界与恢复

- 推荐固定一台同步电脑，私下备份 `.wechat/`。本地记录包含账号对应的草稿 ID、正文摘要和更新时间；更换电脑前恢复它。微信原生文章按 ID 导入，未改动的历史稿跳过回传。博客创建的文章依赖微信「原文链接」匹配；保留该链接，已关联的文章以博客源文件为准。
- 两端同时修改导入文章时，远端副本写入 `.wechat/conflict-*.json`。先备份本地文章，移走对应 `index.md`，重新 `pull`，再手工合并本地改动。远端草稿已变更、存在同链接未知草稿或多图文草稿时，核对后再操作。
- 上传中断出现 `pending` 时先检查微信草稿箱。确认没有写入后，备份状态文件并删除对应 URL 的 `pending` 字段；若已写入，先核对该草稿 ID 和内容再恢复关联，避免重复上传。
- 微信报 `40164` 通常需检查 IP 白名单，`48001` 需检查接口授权。不要把 `.env` 放进 Actions 或公开日志。GitHub 托管的 runner 出口地址会变化，因此微信写入保留在本地发布命令中。

## 自定义与部署

项目规范统一维护在 [AGENTS.md](AGENTS.md)。所有提交使用英文 Conventional Commits；启用上述 Git 钩子后，提交时会检查标题格式和中文字符。

两套页面共用同一组头像和图标。更换头像时将方形原图存为 `.local/avatar.jpg`，在 Windows PowerShell 执行 `powershell -NoProfile -File scripts/icons.ps1`。脚本按当前照片的人脸位置裁切，可通过 `-CenterX`、`-CenterY` 调整中心（相对宽高，默认 `0.46`、`0.4`）。仅提交 `static/` 下的衍生图片，正常 Hugo 构建不需要原图。

### 「时以的剪贴簿」本地主题预览

运行 `npm run shiyi`，打开 http://localhost:1314/ 。`npm run build:shiyi` 将独立预览输出到 `.preview/shiyi/`。这两条命令使用 `shiyi.toml`，不会更改默认站点、微信同步或 Pages 发布配置。

- `themes/shiyi/data/scrapbook.toml`：修改手写标题、便笺和相册。每项 `post` 是 `content/posts/` 下的目录名，`file` 为该文章中的图片文件名，`caption` 为照片标题。引用的文章须已公开。第一项是首页首图。
- `themes/shiyi/layouts/home.html`：首页拼贴；`layouts/_partials/stickers.html`（主题内）：内联 SVG 插画。样式和翻页交互在主题的 `assets/shiyi.css` 与 `assets/shiyi.js` 中。
- 主题内置的 `content/photos/index.md` 仅在预览时添加相册页。字体 Caveat、Caveat Brush 来自 Google Fonts，附带 SIL OFL 许可，均从本地加载。

### 默认站点

`hugo.toml` 管站点名称、语言与域名；`layouts/baseof.html` 管外壳，`home.html`、`list.html`、`single.html` 分别管首页、列表和正文。`layouts/_partials/` 存放可替换组件，`assets/site.css` 管样式。新增 `layouts/shortcodes/*.html` 可插入自定义 HTML，例如 `{{< note >}}提示文字{{< /note >}}`。保持全局原始 HTML 执行关闭。接入主题时检查同名模板覆盖，保留微信用的 `layouts/home.json` 和 `wechat.toml`。

Pages 的 Source 选 **GitHub Actions**。工作流见 `.github/workflows/pages.yml`，PR 只构建，`main` 推送后部署 `public/`。`gh run list --workflow pages.yml` 查看记录，`gh run view <ID> --log-failed` 排错。首次用 gh 推送工作流需要 `workflow` 权限。
