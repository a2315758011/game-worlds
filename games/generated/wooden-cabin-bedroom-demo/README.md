# 木屋卧室 3D 场景制作实验

## 交付内容
- `wooden-cabin-bedroom.blend`：Blender 可编辑源工程。
- `wooden-cabin-bedroom.glb`：游戏引擎通用交付模型（glTF 2.0 binary）。
- `wooden-cabin-bedroom-preview.png`：Blender 相机渲染预览。
- `preview.html`：Three.js 浏览器交互预览（旋转、缩放、平移、线框检查）。
- `build_scene.py`：可重复执行的程序化建模脚本。
- `WORKFLOW_FOR_SMALL_MODEL.md`：小模型照做的制作 SOP 与提示词。

## 本次建模方式
采用「结构先行 + 组件化补细节」而不是单张图贴平面：
1. 依据四视图参考图推断房间尺寸、开口、床的位置与摄像机视角。
2. 先建地面、三面墙、屋顶和门窗，锁定空间结构。
3. 再建床架、床垫、枕头、被褥、凳子、储物箱和散落衣物。
4. 用材质分组统一木材、石材、亚麻和茅草的色彩。
5. 设置窗户方向的暖色主光和弱补光，最后放置展示相机。
6. 保存 .blend 源文件，导出 GLB，生成静态预览。
7. 在浏览器中加载 GLB，检查模型可加载、可旋转、可缩放。

## 复现
Windows CMD:
```bat
"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b -t 6 --python build_scene.py
```

预览网页（在此目录运行）:
```bat
python -m http.server 8097
```
浏览器打开 `http://127.0.0.1:8097/preview.html`。

## 重要边界
- 这是可编辑的程序化几何白盒到风格化资产实验，不是 WonderZoom 的 AI 无限细节重建。
- 当前模型以基础几何、简单 PBR 材质和程序化布料起伏构成；没有真正的高分辨率雕刻、UV 贴图烘焙或 Nanite 级细节。
- GLB 是本地验证交付件，尚未接入中央 game-assets 仓库或线上某一款游戏的大厅场景。
- 下一步若确定目标游戏，需要按该游戏的比例、相机、性能预算与素材中央仓库规则做适配。

## 游戏内资源商店
本资产已注册到 `games/procedural-3d/assets/packs/manifest.json` 的「木屋卧室场景」官方资源包。进入游戏2的资源商店，在官方资源包中下载「木屋卧室」，加入背包后即可在地面放置。完整步骤与边界见 `GAME_LOBBY_INTEGRATION.md`。
