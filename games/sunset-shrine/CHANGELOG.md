# 落日神殿 · 改动账本（大厅侧）

> 源码正本在 creator-worlds/games/sunset-shrine/，本目录是挂载壳 + vendor/utils/assets 同步副本。

| 日期 | 谁改 | 分类 | 说明 |
| --- | --- | --- | --- |
| 2026-12-10 | 灵光 | 新增 | 挂载壳 + worlds.json 登记（#19） |
| 2026-12-10 | 灵光 | 修复 | 用户真机卡加载：壳拉来的 HTML 相对路径在本域名 404。先试 jsdelivr gh（沙箱 502 不稳）后定案：vendor/utils/assets 同步副本入库，相对路径走本域名，零外网 CDN 依赖；raw 的 text/plain MIME 挡 ES module，故不走 raw |
| 2026-12-10 | 灵光 | 验收 | 域名下 three.module.js/three.core.js/GLTFLoader.js/BufferGeometryUtils.js 均 200 且 MIME 正确，GLB 为 model/gltf-binary 200 |
| 2026-12-11 | 灵光 | 修复 | 用户真机卡加载：正本 12-11 拆出 src/ 后漏同步副本，壳拉到新页面后 ./src/main.js 本域名 404。补同步 src/ 全量 10 个文件，本地模拟挂载壳验证加载屏正常退出、0 报错 |
