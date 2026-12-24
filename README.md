# xibolun 的博客

[首页](https://xibolun.github.io/) · [文章归档](https://xibolun.github.io/post/) · [RSS](https://xibolun.github.io/index.xml)

本站使用 Hugo Extended 0.111.3。模板、样式、图片和搜索脚本均在本仓库，构建无需主题子模块。源码仓库为 `xibolun/myNote`，GitHub Pages 使用 `xibolun/xibolun.github.io` 的 `master` 根目录。

## 写作和预览

文章放在 `content/post/<目录>/`，读书笔记放在 `content/books/`。已有文章保留原文件名和目录，移动时用 Hugo 的 `aliases` 保留旧链接。新文章填写标题、带时区的日期、分类、标签和摘要。专题由 `content/topics/*/_index.md` 的目录或标签匹配。首页精选文章在 `config.toml` 中设置。

Ubuntu x86-64 需要 Git、Node.js、Python 3、curl 和 Hugo。可在临时目录安装固定版本的 Hugo 并预览。

```bash
tools=$(mktemp -d)
scripts/install-hugo.sh "$tools"
export PATH="$tools:$PATH"
hugo server --bind 127.0.0.1 --disableFastRender
```

开发预览不加载评论或计数。生产构建会生成兼容旧标签的订阅源。输出目录须为空。

```bash
scripts/build.sh "$(mktemp -d)"
```

检查包括 JS 语法、内部链接、文章标题和日期、搜索索引、RSS、站点地图及常见凭证格式。检查不会访问外部文章链接，也不能替代发布前对内网信息和个人资料的人工脱敏。两篇缺少日期的 Docker 和 etcd 笔记使用首次进入 Git 的时间。

## 发布

在 Issue 分支上提交 PR。GitHub Actions 对比原站页面和订阅地址，检查构建。合并并同步到 `master` 后，已登录 xibolun 的本机可运行以下命令。需要 gh、rsync 和上述构建工具。

```bash
./pub.sh
```

脚本只发布当前远程主分支的已提交版本。它在临时目录构建并保留旧站独立文件，普通推送后等待 Pages 构建并校验首页。恢复旧版时从源码回退相应改动并重新发布，保留历史。

跨仓库自动发布为可选项。仅在源码仓库存在 Actions secret `BLOG_PAGES_TOKEN` 时，合入 `master` 后才自动运行同一个脚本。该凭证需属于 xibolun，能读取公开源码、读写目标仓库内容和查询其 Pages 构建。请勿将凭证写入代码或 Git 远程地址。没有配置时只运行检查，可在本机发布。
