# 静态发布与个人数据迁移

## 构建

使用 Node.js 22.18 或更新版本，GitHub Actions 采用 Node.js 24。

```sh
npm ci
npm test
npm run build:pages
```

将 `dist-pages/` 的内容原样放到静态站点根目录或子目录，访问目录地址时保留末尾的斜杠。构建时校验 846 道真题及图片、王道四册 101 节的 2,092 道非真题和对应的 4,184 张题图及解析，以及 24 套模拟卷的 1,128 道题与对应的 2,256 张题图及解析。发布文件不包含原始 PDF、个人题库包或环境文件。

## GitHub Pages

主仓库使用 [Pages 自定义工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。在仓库的 Settings → Pages 将来源设为 GitHub Actions，然后在 Actions → Publish Stack408 → Run workflow 选择 `main` 发布。后续推送不自动发布。工作流先测试与构建，仅上传 `dist-pages/`，部署步骤无需任何用户 AI 凭据。部署后可在 [线上站点](https://albert-li-sz.github.io/Stack408/) 检查真题首页、手机导航和离线保存。

在电脑本地运行 `npm run preview -- --outDir dist-pages` 可预览发布版。另一个预览已占用端口时按终端显示的地址访问。

## 刷新到新版

在「我的学习」中点「检查更新」。新版本的离线资源准备完成后，点「刷新使用新版」即可。考试期间不会提示刷新。请只在一个标签页中答题。若页面提示进度保存失败，请先导出备份。刷新后仅保存在内存中的 AI 密钥需要重填。

旧版没有检查按钮时，联网打开[更新入口](https://albert-li-sz.github.io/Stack408/update.html)。该路径不在离线缓存中，打开后回到原站点地址，沿用这个浏览器的学习数据。无需清理网站数据或卸载主屏幕应用。

## 换设备或站点

1. 在旧设备的「我的学习 → 进度备份与恢复」导出 JSON。文件内含个人作答与草稿，请妥善保管。
2. 打开新设备上的网页。网站已内置真题、讲义和模拟卷，无需另行迁移题库。
3. 在新设备上先导出现有记录，再导入旧设备的 JSON。核对日期与题数后点「确认替换」。恢复覆盖当前浏览器的学习进度。计时中的试卷沿用原截止时间。
4. 按需重新配置 [个人 AI](ai.md)。模型设置和历史对话仅存于原浏览器。共享电脑请使用各自的浏览器用户资料。

本机预览和 Pages 分属不同站点，各自保存进度。旧版游客记录在相同来源下自动沿用。当前静态版不会读取旧版 PostgreSQL 的账号、对话或密钥。旧版部署如有独立数据，请先保留数据库与配置备份。
