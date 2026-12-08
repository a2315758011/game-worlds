# 北京四合院建筑群 · Blender 一键构建脚本
# 用法: blender --background --python siheyuan_blender_build.py
# 产物: 同目录 siheyuan.blend（源工程）+ siheyuan.glb（Three.js 可加载）
# 规格与游戏内 Three.js 版本一致：院落 24x20，正房庑殿顶带举架曲线与筒瓦阵列。
import bpy, bmesh, math, os
from mathutils import Vector

# ---------- 基础工具 ----------
def clean_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def new_mesh(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob

def new_box(name, w, h, d, x=0, y=0, z=0):
    """轴对齐盒体，y 为高度方向（Blender 中 z-up，这里统一用 z 作高度）。"""
    hw, hd = w / 2, d / 2
    verts = [(x-hw, y-hd, z), (x+hw, y-hd, z), (x+hw, y+hd, z), (x-hw, y+hd, z),
             (x-hw, y-hd, z+h), (x+hw, y-hd, z+h), (x+hw, y+hd, z+h), (x-hw, y+hd, z+h)]
    faces = [(0,1,2,3),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    return new_mesh(name, verts, faces)

def new_cyl(name, r, h, x=0, y=0, z=0, seg=16):
    """竖直圆柱，底面在 z。"""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=h)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free_mesh()
    ob = bpy.data.objects.new(name, me)
    ob.location = (x, y, z + h/2)
    bpy.context.collection.objects.link(ob)
    return ob

def join(objs, name):
    """把多个对象合并成一个（按激活对象合并）。"""
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    return objs[0]

def select_only(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob

def shade_smooth(ob):
    select_only(ob)
    bpy.ops.object.shade_smooth()

# ---------- 材质（全程序化节点，不依赖外部贴图） ----------
def mat_principled(name, color, rough=0.8, spec=0.4):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Specular IOR Level"].default_value = spec
    return m, bsdf, m.node_tree

def brick_bump(nt, bsdf, scale=1.0, mortar_dark=0.35):
    """灰砖：Brick Texture 做砖缝凹凸 + 颜色变化。"""
    n = nt.nodes
    brick = n.new("ShaderNodeTexBrick")
    brick.inputs["Scale"].default_value = scale
    brick.inputs["Mortar Size"].default_value = 0.02
    brick.inputs["Color1"].default_value = (0.42, 0.40, 0.37, 1)
    brick.inputs["Color2"].default_value = (0.38, 0.36, 0.33, 1)
    brick.inputs["Mortar"].default_value = (0.22, 0.21, 0.20, 1)
    noise = n.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 8.0
    mixc = n.new("ShaderNodeMix")
    mixc.data_type = 'RGBA'
    mixc.inputs["Factor"].default_value = 0.25
    nt.links.new(brick.outputs["Color"], mixc.inputs[6])
    nt.links.new(noise.outputs["Color"], mixc.inputs[7])
    nt.links.new(mixc.outputs[2], bsdf.inputs["Base Color"])
    bump = n.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = mortar_dark
    nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

def wood_grain(nt, bsdf, base=(0.42, 0.10, 0.07, 1)):
    """红漆木纹：Wave 拉丝 + Noise 扰动。"""
    n = nt.nodes
    mapping = n.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.0, 12.0, 1.0)  # 沿一个方向拉丝
    tc = n.new("ShaderNodeTexCoord")
    wave = n.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value = 3.0
    wave.inputs["Distortion"].default_value = 6.0
    noise = n.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 20.0
    mixc = n.new("ShaderNodeMix")
    mixc.data_type = 'RGBA'
    mixc.inputs["Factor"].default_value = 0.15
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], wave.inputs["Vector"])
    nt.links.new(wave.outputs["Color"], mixc.inputs[6])
    nt.links.new(noise.outputs["Color"], mixc.inputs[7])
    tint = n.new("ShaderNodeMix")
    tint.data_type = 'RGBA'
    tint.inputs["Factor"].default_value = 0.7
    tint.inputs[6].default_value = base
    tint.inputs[7].default_value = (0.30, 0.06, 0.04, 1)
    nt.links.new(mixc.outputs[2], tint.inputs[7])
    nt.links.new(tint.outputs[2], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.45  # 漆面

def stone_floor(nt, bsdf):
    """青石板：Voronoi 石板缝 + 高低磨损。"""
    n = nt.nodes
    vor = n.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 2.2
    noise = n.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 1.5
    mixc = n.new("ShaderNodeMix")
    mixc.data_type = 'RGBA'
    mixc.inputs["Factor"].default_value = 0.3
    mixc.inputs[6].default_value = (0.55, 0.53, 0.50, 1)
    mixc.inputs[7].default_value = (0.48, 0.46, 0.43, 1)
    nt.links.new(noise.outputs["Fac"], mixc.inputs["Factor"])
    nt.links.new(mixc.outputs[2], bsdf.inputs["Base Color"])
    bump = n.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.25
    nt.links.new(vor.outputs["Distance"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

def make_materials():
    M = {}
    M['brick'], b1, nt1 = mat_principled('灰砖', (0.40, 0.38, 0.35), rough=0.9)
    brick_bump(nt1, b1, scale=6.0)
    M['tile'], b2, nt2 = mat_principled('筒瓦', (0.16, 0.17, 0.20), rough=0.7)
    noise = nt2.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 15.0
    mixr = nt2.nodes.new("ShaderNodeMix")
    mixr.data_type = 'FLOAT'
    mixr.inputs["Factor"].default_value = 0.3
    mixr.inputs[4].default_value = 0.6
    mixr.inputs[5].default_value = 0.85
    nt2.links.new(noise.outputs["Fac"], mixr.inputs["Factor"])
    nt2.links.new(mixr.outputs[0], b2.inputs["Roughness"])
    M['wood'], b3, nt3 = mat_principled('红漆木', (0.42, 0.10, 0.07), rough=0.45)
    wood_grain(nt3, b3)
    M['wood_dark'], b4, _ = mat_principled('深木', (0.16, 0.09, 0.05), rough=0.6)
    M['stone'], b5, nt5 = mat_principled('白石板', (0.62, 0.60, 0.56), rough=0.85)
    stone_floor(nt5, b5)
    M['plaque'], b6, _ = mat_principled('匾额', (0.06, 0.06, 0.08), rough=0.4)
    M['gold'], b7, _ = mat_principled('金字', (0.85, 0.68, 0.20), rough=0.3, spec=0.8)
    M['lantern'], b8, _ = mat_principled('灯笼', (0.9, 0.15, 0.08), rough=0.5)
    M['pine'], b9, _ = mat_principled('松叶', (0.12, 0.30, 0.10), rough=0.9)
    M['trunk'], b10, _ = mat_principled('松干', (0.25, 0.16, 0.09), rough=0.9)
    M['pot'], b11, _ = mat_principled('陶缸', (0.30, 0.26, 0.20), rough=0.75)
    M['water'], b12, _ = mat_principled('水', (0.20, 0.40, 0.50), rough=0.05, spec=0.9)
    return M

# ---------- 屋面：举架曲线 + 筒瓦阵列 ----------
def roof_h(s, rise=1.5, lift=0.22):
    """举架凹曲线：檐口 s=0 到屋脊 s=1。"""
    return rise * s ** 1.45 + lift * (1 - s) ** 3

def curved_roof(name, half_w, half_d, overhang=0.75, rise=1.5, lift=0.22, ridge_len=None, M=None):
    """两坡曲面瓦顶（沿 x 出檐，屋脊沿 z 向）。返回合并对象。"""
    parts = []
    e = overhang
    # 屋面板：x 从 -half_w-e 到 +half_w+e，两侧坡向中间升高
    rows, cols = 14, 2
    verts, faces = [], []
    for i in range(rows + 1):
        s = i / rows
        x = -(half_w + e) + (2 * (half_w + e)) * s
        t = 1 - abs(x) / (half_w + e)      # 0 檐口 → 1 屋脊
        z = roof_h(t, rise, lift)
        y0, y1 = -half_d - (e if t > 0.01 else e * 0.3), half_d + (e if t > 0.01 else e * 0.3)
        verts.append((-0, y0, z - 0.02))
        verts.append((0, y1, z - 0.02))
        verts.append((x, y0, z))
        verts.append((x, y1, z))
    # 简化：直接生成坡面板（左右两片）
    verts, faces = [], []
    for side in (-1, 1):
        base = len(verts)
        for i in range(rows + 1):
            s = i / rows
            x = side * ((half_w + e) - (half_w + e - ridge_len) * s) if ridge_len else side * (half_w + e) * (1 - s)
            x = side * (half_w + e) * (1 - s) + side * 0  # 屋脊在 x=0
            t = s
            z = roof_h(t, rise, lift)
            ye = half_d + e * (1 - 0.5 * s)
            verts += [(x, -ye, z - 0.03), (x, ye, z - 0.03)]
        for i in range(rows):
            b = base + i * 2
            faces += [(b, b+2, b+3, b+1)]
    slab = new_mesh(name + '_slab', verts, faces)
    shade_smooth(slab)
    slab.data.materials.append(M['tile'])
    parts.append(slab)
    # 筒瓦：半圆管，行距 0.28，沿坡向逐行重叠
    n_rows = max(6, int((half_w + e) / 0.28))
    tile_objs = []
    for side in (-1, 1):
        for i in range(n_rows):
            s = (i + 0.5) / n_rows
            x = side * (half_w + e) * (1 - s)
            z = roof_h(s, rise, lift)
            n_cols = max(4, int((half_d * 2 + 2 * e) / 0.30))
            for j in range(n_cols):
                y = -half_d - e * 0.7 + (2 * half_d + 1.4 * e) * j / (n_cols - 1)
                t = new_cyl(f'{name}_tile', 0.09, 0.34, x=x, y=y, z=z - 0.02, seg=8)
                t.rotation_euler = (math.pi / 2, 0, side * math.atan(roof_h(1/n_rows, rise, lift) / ((half_w + e) / n_rows)) * -1)
                t.data.materials.append(M['tile'])
                tile_objs.append(t)
    # 正脊
    ridge = new_box(name + '_ridge', 0.5, 0.22, half_d * 2 + e, 0, 0, roof_h(1, rise, lift) + 0.10)
    ridge.data.materials.append(M['tile'])
    parts.append(ridge)
    # 鸱吻（正脊两端翘起）
    for sy in (-1, 1):
        cw = new_box(f'{name}_chiwen', 0.28, 0.16, 0.34, 0, sy * (half_d + e * 0.5), roof_h(1, rise, lift) + 0.30)
        cw.data.materials.append(M['tile'])
        parts.append(cw)
    return parts

def hip_roof(name, half_w, half_d, overhang=0.75, rise=1.5, lift=0.22, M=None):
    """庑殿顶：四坡 + 正脊 + 四条垂脊。"""
    parts = []
    e = overhang
    for side in (-1, 1):  # 前后坡（主坡，沿 x）
        rows = 12
        verts, faces = [], []
        for i in range(rows + 1):
            s = i / rows
            x = side * (half_w + e) * (1 - s)
            z = roof_h(s, rise, lift)
            ye = (half_d + e) * (1 - 0.55 * s)   # 前后坡向屋脊收窄
            verts += [(x, -ye, z - 0.03), (x, ye, z - 0.03)]
        for i in range(rows):
            b = i * 2
            faces += [(b, b+2, b+3, b+1)]
        p = new_mesh(f'{name}_slope{side}', verts, faces)
        shade_smooth(p)
        p.data.materials.append(M['tile'])
        parts.append(p)
    for side in (-1, 1):  # 左右坡（戗坡，沿 y）
        rows = 12
        verts, faces = [], []
        for i in range(rows + 1):
            s = i / rows
            y = side * (half_d + e) * (1 - s)
            z = roof_h(s, rise, lift)
            xe = (half_w + e) * (1 - 0.55 * s)
            verts += [(-xe, y, z - 0.03), (xe, y, z - 0.03)]
        for i in range(rows):
            b = i * 2
            faces += [(b, b+2, b+3, b+1)]
        p = new_mesh(f'{name}_hip{side}', verts, faces)
        shade_smooth(p)
        p.data.materials.append(M['tile'])
        parts.append(p)
    # 正脊 + 鸱吻
    ridge = new_box(name + '_ridge', 0.5, 0.22, half_d * 2 * 0.45 + 0.4, 0, 0, roof_h(1, rise, lift) + 0.10)
    ridge.data.materials.append(M['tile'])
    parts.append(ridge)
    for sy in (-1, 1):
        cw = new_box(f'{name}_chiwen', 0.28, 0.16, 0.34, 0, sy * (half_d * 0.45 + 0.2), roof_h(1, rise, lift) + 0.30)
        cw.data.materials.append(M['tile'])
        parts.append(cw)
    return parts

# ---------- 主构建 ----------
def build():
    clean_scene()
    M = make_materials()
    W, D, WH, WT = 24, 20, 2.3, 0.55   # 院落外皮、墙高、墙厚
    objs = []

    # 台基 + 地面
    floor = new_box('台基', W + 1.6, 0.14, D + 1.6, 0, 0, -0.07)
    floor.data.materials.append(M['stone'])
    objs.append(floor)
    path = new_box('甬道', 2.2, 0.10, D - 7, 0, 0, 2.6)
    path.data.materials.append(M['stone'])
    objs.append(path)

    # 院墙（南墙留门洞 ±2.0）+ 墙帽
    def wall(name, w, d, x, y):
        m = new_box(name, w, WH, d, x, y, 0)
        m.data.materials.append(M['brick'])
        cap = new_box(name + '_cap', w + 0.18, 0.16, d + 0.18, x, y, WH)
        cap.data.materials.append(M['stone'])
        objs += [m, cap]
    wall('北墙', W, WT, 0, -D/2)
    wall('南墙西', W/2 - 2.0, WT, -(2.0 + (W/2 - 2.0)/2), D/2)
    wall('南墙东', W/2 - 2.0, WT, (2.0 + (W/2 - 2.0)/2), D/2)
    wall('西墙', WT, D, -W/2, 0)
    wall('东墙', WT, D, W/2, 0)

    # 门楼
    for sx in (-2.25, 2.25):
        col = new_cyl(f'门柱{sx}', 0.15, 2.7, sx, D/2 - 0.05, 0.14)
        col.data.materials.append(M['wood'])
        objs.append(col)
    lintel = new_box('门楣', 5.0, 0.45, 0.66, 0, D/2, 2.62)
    lintel.data.materials.append(M['wood_dark'])
    objs.append(lintel)
    gate_roof = curved_roof('门楼顶', 2.6, 0.9, overhang=0.4, rise=0.7, lift=0.12, ridge_len=1.2, M=M)
    for p in gate_roof:
        p.location = (0, D/2, 3.05)
        objs.append(p)
    # 匾额 + 文字
    plaque = new_box('匾额', 1.9, 0.08, 0.75, 0, D/2 + 0.38, 2.62)
    plaque.data.materials.append(M['plaque'])
    objs.append(plaque)
    bpy.ops.object.text_add()
    txt = bpy.context.object
    txt.data.body = "四合院"
    txt.data.size = 0.42
    txt.data.extrude = 0.02
    txt.location = (0, D/2 + 0.44, 2.42)
    txt.rotation_euler = (math.pi / 2, 0, 0)
    txt.data.materials.append(M['gold'])
    objs.append(txt)
    for sx in (-2.75, 2.75):
        lan = new_cyl(f'挂灯{sx}', 0.24, 0.42, sx, D/2 + 0.15, 2.1)
        lan.data.materials.append(M['lantern'])
        objs.append(lan)

    # 正房（北）
    hx, hz, HW, HD, HH = 0, -D/2 + 2.7, 9.5, 4.4, 3.0
    body = new_box('正房', HW, HH, HD, hx, hz, 0.14)
    body.data.materials.append(M['brick'])
    objs.append(body)
    for cx in (-HW/2 + 0.2, HW/2 - 0.2):
        for cz in (HD/2 + 0.08, -HD/2 - 0.08):
            c = new_cyl('正房柱', 0.14, HH, hx + cx, hz + cz, 0.14)
            c.data.materials.append(M['wood'])
            objs.append(c)
    door = new_box('正房门', 1.5, 2.2, 0.14, hx, hz + HD/2 + 0.1, 0.14)
    door.data.materials.append(M['wood'])
    objs.append(door)
    for sx in (-2.7, 2.7):
        win = new_box('窗', 1.15, 1.3, 0.12, hx + sx, hz + HD/2 + 0.1, 1.25)
        win.data.materials.append(M['wood_dark'])
        objs.append(win)
        # 窗棂格栅
        for k in range(3):
            g1 = new_box(f'窗棂横{k}', 1.15, 0.05, 0.14, hx + sx, hz + HD/2 + 0.12, 1.45 + k * 0.35)
            g1.data.materials.append(M['wood'])
            objs.append(g1)
        for k in range(4):
            g2 = new_box(f'窗棂竖{k}', 0.05, 1.3, 0.14, hx + sx - 0.4 + k * 0.27, hz + HD/2 + 0.12, 1.25)
            g2.data.materials.append(M['wood'])
            objs.append(g2)
    roof = hip_roof('正房顶', HW/2 + 0.35, HD/2 + 0.35, overhang=0.75, rise=1.5, lift=0.22, M=M)
    for p in roof:
        p.location = (hx, hz, HH + 0.14)
        objs.append(p)

    # 东西厢房（两坡顶 + 正脊）
    for sx in (-1, 1):
        wx2, wz2, WW, WD2, WH2 = sx * 7.7, 1.2, 3.6, 6.6, 2.5
        wb = new_box(f'厢房{sx}', WW, WH2, WD2, wx2, wz2, 0.14)
        wb.data.materials.append(M['brick'])
        objs.append(wb)
        wd = new_box(f'厢房门{sx}', 0.14, 1.9, 1.1, wx2 - sx * 1.86, wz2, 0.14)
        wd.data.materials.append(M['wood'])
        objs.append(wd)
        wroof = curved_roof(f'厢房顶{sx}', WD2/2 + 0.3, WW/2 + 0.3, overhang=0.6, rise=1.1, lift=0.18, ridge_len=1.0, M=M)
        for p in wroof:
            p.location = (wx2, wz2, WH2 + 0.14)
            p.rotation_euler = (0, 0, math.pi / 2)  # 屋脊沿 z（厢房长向）
            objs.append(p)

    # 院内陈设：松树、石桌石凳、水缸、石碑
    for sx in (-1, 1):
        px2, pz2 = sx * 6.2, 5.6
        pot = new_cyl('花缸', 0.5, 0.5, px2, pz2, 0.14)
        pot.data.materials.append(M['pot'])
        objs.append(pot)
        for k, (r, h, zz) in enumerate([(1.05, 1.6, 1.5), (0.7, 1.2, 2.5)]):
            pine = new_cyl(f'松{k}', r, h, px2, pz2, zz - h/2 + 0.14, seg=8)
            pine.data.materials.append(M['pine'])
            objs.append(pine)
    tbl = new_cyl('石桌', 1.0, 0.14, 4.4, 1.6, 0.95)
    tbl.data.materials.append(M['stone'])
    objs.append(tbl)
    leg = new_cyl('石桌腿', 0.22, 0.85, 4.4, 1.6, 0.14)
    leg.data.materials.append(M['stone'])
    objs.append(leg)
    for sx, sz in ((3.2, 0.6), (5.6, 2.6)):
        st = new_cyl('石凳', 0.32, 0.55, sx, sz, 0.14)
        st.data.materials.append(M['stone'])
        objs.append(st)
    for sx in (-1, 1):
        vat = new_cyl('水缸', 0.75, 1.0, sx * 9.6, -3.4, 0.14)
        vat.data.materials.append(M['pot'])
        objs.append(vat)
        wat = new_cyl('水面', 0.66, 0.06, sx * 9.6, -3.4, 1.05)
        wat.data.materials.append(M['water'])
        objs.append(wat)
    stele = new_box('石碑', 0.85, 1.7, 0.3, W/2 + 2.6, D/2 + 2.5, 0.85)
    stele.data.materials.append(M['stone'])
    objs.append(stele)

    # 导出
    out_dir = os.path.dirname(os.path.abspath(__file__))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, 'siheyuan.blend'))
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=os.path.join(out_dir, 'siheyuan.glb'), use_draco_mesh_compression=False, export_yup=True)

build()
print("四合院构建完成：siheyuan.blend + siheyuan.glb")
