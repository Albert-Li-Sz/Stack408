# 运行与数据维护

## 本机运行

使用 Node.js 24 和已启动的 Docker。首次按照 [README](../README.md) 安装依赖，执行 `npm run db` 初始化本地配置。使用外部 PostgreSQL 时设置 `DATABASE_URL`，数据库角色需能在目标 schema 创建表与索引。前端及题库构建到 `dist/`。后端还从 `public/` 读取对应的题库索引和图片。题库更新后需要重建静态文件并重启后端。

```sh
npm run db
npm run build
npm start
```

本机地址为 [408 刷题](http://127.0.0.1:4173/)，可检查 [健康状态](http://127.0.0.1:4173/api/health)。按 Ctrl+C 停止当前网页服务，`docker compose stop db` 停止数据库并保留数据卷。关闭网页后数据仍保存在名为 `practice408_pgdata` 的 Docker 卷中。请保留 `.env` 内首次初始化使用的数据库密码。

## 访问控制

- 默认数据库只映射到 `127.0.0.1:54408`，应用端口默认 4173。扫码模式仅在主动运行时监听选中的私网网卡，使用 HTTP 和每次变化的路径。路径适合临时访问，无法提供传输加密。
- 如需要长期访问，可将网页服务置于受访问控制的 HTTPS 反向代理之后，保留原始 Host，转发整个站点和同源 API。代理应允许 4 MiB 请求体，读取超时建议超过 60 秒。开启 HTTPS 后设置 `COOKIE_SECURE=true`，此时普通 HTTP 局域网链接不能用于登录。
- 本机默认允许注册。可在创建自己的账号后将 `REGISTRATION_OPEN=false` 并重启应用。此设置控制新账号注册。题库静态文件仍可由能访问站点的人读取，切勿将含有王道讲义的完整站点直接暴露到公网。
- 保持 `.env` 与 `.env.ai-storage` 私有。后端首次运行时自动生成 `.env.ai-storage`，其中只存储用于加密个人配置的随机密钥。请与数据库分开安全备份，迁移和多实例运行时需使用同一份文件，权限设为 0600。若丢失该文件，原个人密钥无法解密，需要各用户重新填写。
- 站点没有共用的服务商或计费账户，旧版 `AI_*` 模型配置已停用。用户在网页保存个人设置后无需重启任何实例。请勿记录配置请求体或上游授权头。不要将配置文件、数据库备份、题库原书或测试账号写入版本库。
- 账号密码处理与会话设计参考 [OWASP 密码存储指南](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) 和 [会话管理指南](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)。站点用于个人学习，尚未完成公网生产环境的安全与负载验收。

## 数据库备份

在项目目录执行以下命令，备份文件保存到当前用户的私有目录中。备份包含密码摘要、会话摘要、作答、个人服务配置、加密后的 API 密钥与模型对话，请妥善保管。

```sh
umask 077
mkdir -p "$HOME/408-backups"
docker compose exec -T db pg_dump -U study408 -d study408 -Fc > "$HOME/408-backups/study408-$(date +%Y%m%d-%H%M%S).dump"
```

恢复演练请使用新的空库。将 `BACKUP` 改为要恢复的实际备份路径。先验证数据再决定是否切换服务配置。

```sh
BACKUP="$HOME/408-backups/实际文件名.dump"
docker compose exec -T db createdb -U study408 study408_restore
docker compose exec -T db pg_restore --exit-on-error --no-owner -U study408 -d study408_restore < "$BACKUP"
docker compose exec -T db psql -U study408 -d study408_restore -c 'SELECT count(*) FROM accounts'
```

数据库备份不包含题库图片、原书或浏览器中的游客进度。迁移时应同时保留授权范围内的题库和导入脚本。
