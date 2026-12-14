# 改动账本 · 游戏大厅（根目录）

> 铁律：改完必须在下面追加一行，不记账 = 没改完。动手前先读最近几条，避免重复改、避免覆盖别人。
> 一行格式：`日期 | 谁改的 | 分类 | 一句话说清改了什么`
> 分类只有四个：玩法、bug修复、美术风格、新内容。

- 2026-12-14 | 灵光 | 新内容 | 大厅账号系统配置收尾：index.html 填入 Supabase 项目地址（apjzfrheriekbbcialrm.supabase.co）与 publishable key（新版权钥体系，替代旧 anon JWT，公开可放前端）；云端 accounts 表已建（username/salt/hash/created，RLS 开启，anon 授予 select/insert/delete），REST 端到端验证通过（GET 200/POST 201/查询/清理测试数据）。提交 175d50d
- 2026-12-14 | 灵光 | 新内容 | 大厅账号系统上线（6995208）：游客默认账号+进游戏丢数据提醒+注册登录界面，注册登录对接 Supabase 云数据库（当时配置待填）
