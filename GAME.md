# 现状卡 · 游戏大厅（根目录）

> 每次改完同步更新本卡，让下一个 AI（和未来的自己）30 秒看懂现状。

## 一句话现状
大厅账号系统全链路上线：游客默认账号即玩，注册登录走 Supabase 云数据库（配置已填、accounts 表已建、REST 验证通过），待用户真机验收注册登录流程。

## 关键事实
- 线上地址：https://jmqxgp.5yu.fun/ （5yu 代理，缓存 TTL 600s，推送后需预热核验）
- 云数据库：Supabase 项目 apjzfrheriekbbcialrm（免费版 NANO，区域 ap-northeast-2）
  - 表 accounts：username(text PK) / salt / hash / created(date)；密码为客户端 salt+SHA-256
  - RLS 开启；策略：anon 可 select/insert（to public）；GRANT select/insert/delete 给 anon+authenticated
  - 前端密钥用新版权钥 sb_publishable_…（替代旧 anon JWT），REST apikey 头直接可用
- 大厅代码：index.html 内 SUPA_URL/SUPA_KEY 已填（提交 175d50d，2026-12-14）
- 无 delete 策略给 anon 的删除走 dashboard（Table Editor/SQL Editor）；REST DELETE 对 anon 返回 204 但实际不删（RLS 拦截），清理数据用 dashboard

## 注意事项
- Supabase dashboard 的 SQL Editor 用 ego 浏览器自动化时：textarea 注入 SQL 必须单行（多行会被 insertText 打乱换行导致语法错误）；Run 按钮点击不稳定，删数据可走 Table Editor 勾选行→Delete 1 row→确认
- 注册登录真机流程尚未验收；用户注册第一个账号后可复核 POST 链路
