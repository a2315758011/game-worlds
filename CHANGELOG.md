# 改动账本 · 游戏大厅（根目录）

> 铁律：改完必须在下面追加一行，不记账 = 没改完。动手前先读最近几条，避免重复改、避免覆盖别人。
> 一行格式：`日期 | 谁改的 | 分类 | 一句话说清改了什么`
> 分类只有四个：玩法、bug修复、美术风格、新内容。

- 2026-12-14 | 灵光 | 新内容 | 大厅账号系统完整注册页上线：新增 account.html（注册含选填资料/头像上传、登录、个人主页/编辑资料、每字段独立公开开关、?u=用户名看他人主页），index.html 注册登录改走云端安全函数（register_user/verify_login/get_profile/update_profile/admin_reset_password），云端新建 avatars 存储桶；隐私由函数级过滤+密码列禁公开读取实现（REST 实测：陌生人读不到隐藏字段、anon 直查 password 列被拒、salt/hash 保留给管理员流程）。开发测试期密码明文存 accounts.password（负责人上线前改造），前端代码已注明。提交 9b2b66f，线上 account.html 已生效
- 2026-12-14 | 灵光 | 新内容 | 大厅账号系统新增管理员区：账号弹窗内🔑管理员入口（第一次输入即设管理员密码），验证后可建号、重置玩家密码；重置走云端安全函数 admin_reset_password（先验管理员密码再改，密码仍加盐哈希存云端，不明文不还原）。测试账号已清理，提交 d3b3a34
- 2026-12-14 | 灵光 | 新内容 | 大厅账号系统配置收尾：index.html 填入 Supabase 项目地址（apjzfrheriekbbcialrm.supabase.co）与 publishable key（新版权钥体系，替代旧 anon JWT，公开可放前端）；云端 accounts 表已建（username/salt/hash/created，RLS 开启，anon 授予 select/insert/delete），REST 端到端验证通过（GET 200/POST 201/查询/清理测试数据）。提交 175d50d
- 2026-12-14 | 灵光 | 新内容 | 大厅账号系统上线（6995208）：游客默认账号+进游戏丢数据提醒+注册登录界面，注册登录对接 Supabase 云数据库（当时配置待填）
- 2026-12-14 | 灵光 | 新内容 | 应用户要求彻底移除大厅 #2 球球塔防：删除 games/procedural-3d-4 目录，worlds.json 移除该条目（25→24），AGENTS.md/README.md 同步清理引用；编号不重排，其余游戏编号不变
- 2026-12-14 | 灵光 | 新内容 | 大厅编号重排为连续序号（1-24）：移除球球塔防后空位自动补齐，原#3起全部前移一位，AGENTS.md/README.md 同步更新；此后删除游戏一律自动补位
