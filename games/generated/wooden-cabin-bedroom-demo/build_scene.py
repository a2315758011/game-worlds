import bpy, math, random, os
from mathutils import Vector
from math import radians, sin, cos

OUT = os.path.dirname(os.path.abspath(__file__))
random.seed(27)

# Reset scene
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for datablocks in (bpy.data.materials, bpy.data.curves, bpy.data.meshes, bpy.data.cameras, bpy.data.lights):
    pass

def mat(name, color, rough=0.82, metallic=0.0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    nodes=m.node_tree.nodes
    bs=next((n for n in nodes if n.type=="BSDF_PRINCIPLED"),None)
    if bs is None: bs=nodes.new("ShaderNodeBsdfPrincipled")
    out=next((n for n in nodes if n.type=="OUTPUT_MATERIAL"),None)
    if out is None: out=nodes.new("ShaderNodeOutputMaterial")
    if not any(l.from_node==bs and l.to_node==out for l in m.node_tree.links):
        m.node_tree.links.new(bs.outputs["BSDF"],out.inputs["Surface"])
    bs.inputs["Base Color"].default_value=(*color,1)
    bs.inputs["Roughness"].default_value=rough
    if metallic: bs.inputs["Metallic"].default_value=metallic
    return m

wood=mat("Wood | weathered walnut",(0.19,0.105,0.055))
wood2=mat("Wood | sunlit edges",(0.31,0.19,0.105))
woodDark=mat("Wood | deep shadow",(0.095,0.052,0.029))
plaster=mat("Wall | aged lime plaster",(0.34,0.29,0.21))
stone=mat("Stone | warm grey",(0.22,0.20,0.16))
thatch=mat("Roof | straw",(0.38,0.29,0.15))
thatch2=mat("Roof | pale straw",(0.52,0.40,0.22))
linen=mat("Linen | warm ivory",(0.68,0.60,0.46))
linen2=mat("Linen | shadow taupe",(0.38,0.31,0.23))
pillow=mat("Pillow | faded cream",(0.76,0.68,0.54))
floorMat=mat("Floor | dusty earth",(0.27,0.22,0.16))
cloth=mat("Discarded cloth",(0.19,0.17,0.14))
metal=mat("Iron fittings",(0.12,0.13,0.12),0.42,0.55)
glass=mat("Window glass | soft daylight",(0.75,0.82,0.63),0.25)

def cube(name, loc, scale, material, bevel=0.035, rot=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o=bpy.context.object; o.name=name; o.dimensions=scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if rot: o.rotation_euler=rot
    if material: o.data.materials.append(material)
    if bevel:
        mod=o.modifiers.new("Soft worn edges","BEVEL"); mod.width=bevel; mod.segments=2
        o.modifiers.new("Weighted corner normals","WEIGHTED_NORMAL")
    return o

def beam(name,a,b,width,material,depth=None):
    mid=(Vector(a)+Vector(b))*0.5; vec=Vector(b)-Vector(a)
    o=cube(name,mid,(width, depth or width, vec.length),material,min(width*0.16,0.05))
    o.rotation_euler=vec.to_track_quat('Z','Y').to_euler()
    return o

def cylinder(name, loc, radius, depth, material, vertices=12, rot=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc)
    o=bpy.context.object; o.name=name
    if rot:o.rotation_euler=rot
    o.data.materials.append(material)
    bevel=o.modifiers.new("Worn edge","BEVEL"); bevel.width=0.025; bevel.segments=2
    o.modifiers.new("Normals","WEIGHTED_NORMAL")
    return o

def uv_sphere(name,loc,scale,material):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, location=loc)
    o=bpy.context.object;o.name=name;o.scale=scale;o.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return o

# Room dimensions: x=-4..4, y=-3.5..3.5, floor z=0. Camera faces the open front (-Y).
cube("Packed earth floor",(0,0,-0.12),(8.4,7.3,0.24),floorMat,0.02)

# Back wall: plaster infill and exposed timber frame
cube("Back wall plaster",(0,3.42,2.05),(8.0,0.22,4.1),plaster,0.02)
for x in [-3.85,-2.0,0.0,2.0,3.85]:
    cube("Back wall upright",(x,3.25,2.05),(0.18,0.25,4.1),wood,0.025)
for z in [0.25,2.0,3.9]:
    cube("Back wall horizontal beam",(0,3.22,z),(8.0,0.28,0.18),wood2,0.025)

# Back wall vertical plank texture panels
for x in [i*0.32-3.65 for i in range(24)]:
    cube("Back wall plank seam",(x,3.285,1.12),(0.025,0.025,1.45),woodDark,0.004)

# Right wall intentionally omitted in cutaway showcase to expose the bed and interior.
# Left wall with broad window opening, split into lower and upper wall sections
cube("Left lower wall",( -3.92,0,0.72),(0.2,6.9,1.44),plaster,0.02)
cube("Left upper wall",(-3.92,0,3.35),(0.2,6.9,1.5),plaster,0.02)
for y in [-3.2,-1.85,1.65,3.2]:
    cube("Left wall post",(-3.76,y,2.05),(0.24,0.16,4.1),wood,0.02)
for z in [0.22,1.45,3.95]:
    cube("Left wall rail",(-3.76,0,z),(0.25,6.8,0.17),wood2,0.02)
# Window inset and frame
cube("Window sill",(-3.63,-0.1,1.47),(0.5,2.65,0.14),wood2,0.035)
cube("Window lintel",(-3.63,-0.1,3.05),(0.5,2.65,0.16),wood2,0.035)
for y in [-1.38,1.18]:
    cube("Window jamb",(-3.63,y,2.25),(0.48,0.14,1.65),wood,0.025)
# A subtle outdoor light panel beyond opening
cube("Soft daylight outside window",(-4.42,-0.1,2.25),(0.04,2.25,1.38),glass,0.0)

# Door on back wall, right of center
cube("Door leaf",(1.05,3.255,1.15),(1.12,0.09,2.25),wood,0.035)
for x in [0.68,1.05,1.42]:
    cube("Door vertical board",(x,3.195,1.15),(0.035,0.025,2.05),wood2,0.008)
for z in [0.48,1.28,1.95]:
    cube("Door cross brace",(1.05,3.17,z),(1.03,0.07,0.12),wood2,0.015)
cube("Door iron latch",(1.48,3.12,1.15),(0.09,0.035,0.16),metal,0.015)
# Small door frame
for x in [0.43,1.67]:
    cube("Door frame upright",(x,3.13,1.18),(0.14,0.28,2.4),woodDark,0.025)
cube("Door frame header",(1.05,3.13,2.38),(1.38,0.28,0.15),woodDark,0.02)

# Roof pitched gable, rafters and thatch planes
ridge_z=4.45
for x in [-3.9,-2.6,-1.3,0,1.3,2.6,3.9]:
    beam("Roof rafter left",(x,-3.55,2.95),(x,0,ridge_z),0.13,wood)
    beam("Roof rafter right",(x,0,ridge_z),(x,3.55,2.95),0.13,wood)
beam("Roof ridge",( -4,0,ridge_z),(4,0,ridge_z),0.2,woodDark)
beam("Front roof cross beam",(-4,-3.5,2.95),(4,-3.5,2.95),0.16,wood2)
beam("Back roof cross beam",(-4,3.5,2.95),(4,3.5,2.95),0.16,wood2)
# Thatch roof as two large sloping slabs plus layered straw bundles
# Cutaway showcase: omit opaque roof sheets so the room interior remains visible.
# Partial thatch on the far roof slope: keeps the cutaway readable while retaining the reference silhouette.
for row in range(5):
    y=1.45+row*0.43
    z=4.43-y*0.70+0.035
    for col in range(18):
        x=-3.78+col*0.445+random.uniform(-0.035,0.035)
        o=uv_sphere("Far roof thatch bundle",(x,y,z),(0.23,0.28,0.055),thatch2 if random.random()<0.3 else thatch)
# interior roof underside cross braces
for y in [-2.7,-1.5,1.5,2.7]:
    z=4.45-abs(y)*0.70
    beam("Roof tie beam",(-3.9,y,z),(3.9,y,z),0.10,wood2)

# Floor planks and cracks
for y in [i*0.38-3.3 for i in range(18)]:
    cube("Floor board",(0,y,0.015),(7.9,0.34,0.035),wood2 if int((y+3.3)/0.38)%4==0 else wood,0.008)
for x in [-3.2,-1.4,0.6,2.8]:
    for y in [-2.9,-1.4,0.2,1.7,2.9]:
        cube("Floor board joint",(x,y,0.04),(0.025,0.36,0.008),woodDark,0.002)

# Bed, oriented lengthwise toward back wall, occupying right-center
# Four stout legs
for x in [0.0,2.45]:
    for y in [-0.35,2.35]:
        cube("Bed carved leg",(x,y,0.42),(0.24,0.24,0.82),wood2,0.045)
        cube("Bed foot cap",(x,y,0.08),(0.28,0.28,0.12),woodDark,0.025)
cube("Bed side rail",(1.22,-0.35,0.75),(2.65,0.16,0.24),wood,0.035)
cube("Bed far side rail",(1.22,2.35,0.75),(2.65,0.16,0.24),wood,0.035)
cube("Bed headboard",(1.22,2.28,1.1),(2.72,0.18,1.05),wood2,0.05)
cube("Bed footboard",(1.22,-0.28,0.82),(2.72,0.18,0.34),wood2,0.045)
for x in [0.25,0.8,1.22,1.65,2.2]:
    cube("Headboard inset plank",(x,2.17,1.13),(0.035,0.035,0.72),wood,0.008)
# mattress
cube("Mattress",(1.22,1.02,0.93),(2.43,2.45,0.38),linen,0.16)
# blanket base and soft irregular folded surface using mesh grid
def blanket_mesh():
    verts=[]; faces=[]; nx=20; ny=24
    for j in range(ny+1):
        v=j/ny
        for i in range(nx+1):
            u=i/nx
            x=0.06+u*2.32
            y=-0.05+v*2.05
            z=1.19 + 0.035*sin(u*math.pi*5+v*2.4)+0.025*sin(v*math.pi*8+u*3.2)
            # drape over foot and side
            if v<0.12: z-=0.10*(0.12-v)/0.12
            if u<0.08: z-=0.06*(0.08-u)/0.08
            verts.append((x,y,z))
    for j in range(ny):
        for i in range(nx):
            a=j*(nx+1)+i; b=a+1; c=b+nx+1; d=a+nx+1
            faces.append((a,b,c,d))
    mesh=bpy.data.meshes.new("Blanket drape mesh"); mesh.from_pydata(verts,[],faces); mesh.update()
    ob=bpy.data.objects.new("Heavy rumpled linen blanket",mesh); bpy.context.collection.objects.link(ob); ob.data.materials.append(linen2)
    for p in mesh.polygons:p.use_smooth=True
    sol=ob.modifiers.new("Blanket thickness","SOLIDIFY");sol.thickness=0.035
    sub=ob.modifiers.new("Soft cloth folds","SUBSURF");sub.levels=1
    return ob
blanket_mesh()
# Folded blanket at foot
cube("Folded blanket at foot",(1.2,-0.08,1.31),(2.2,0.42,0.16),linen,0.07)
# pillows
for x,y,ang in [(0.67,1.82,-0.10),(1.72,1.88,0.12)]:
    p=cube("Soft pillow",(x,y,1.22),(0.88,0.62,0.22),pillow,0.13,(0,0,ang))
    p.modifiers.new("Pillow weighted normals","WEIGHTED_NORMAL")
# stool
cube("Low stool seat",(3.25,0.4,0.65),(0.72,0.62,0.15),wood2,0.045)
for x in [2.98,3.52]:
    for y in [0.18,0.62]:
        beam("Stool leg",(x,y,0.08),(x,y,0.62),0.09,wood)
# bedside small chest
cube("Bedside chest",(3.22,2.45,0.48),(0.85,0.72,0.85),wood,0.045)
cube("Chest lid",(3.22,2.45,0.94),(0.93,0.8,0.12),wood2,0.035)
cube("Chest latch",(3.22,2.05,0.55),(0.12,0.035,0.14),metal,0.015)

# discarded clothes on floor: overlapping folded cloth pieces
for i,(x,y,z,ang) in enumerate([(0.0,-1.85,0.12,0.2),(0.35,-1.95,0.16,-0.35),(-0.15,-2.15,0.18,0.45)]):
    o=cube("Discarded travel cloak",(x,y,z),(0.95,0.68,0.12),cloth,0.08,(0,0,ang))
    o.modifiers.new("Cloth soft normals","WEIGHTED_NORMAL")
# hanging sack by door
uv_sphere("Hanging linen sack",(3.25,2.95,2.8),(0.22,0.18,0.34),linen2)
beam("Sack cord",(3.25,2.95,3.25),(3.25,2.95,3.05),0.035,woodDark)

# wall hooks, shelves, a few sparse props
cube("Wall shelf",(3.73,1.65,2.55),(0.42,1.0,0.12),wood2,0.025)
for y in [1.3,1.7,2.0]:
    cylinder("Small pottery jar",(3.68,y,2.78),0.12,0.28,stone,12)
# scattered stones at wall base
for i in range(10):
    x=random.uniform(-3.5,3.5); y=random.choice([-3.1,3.05])
    uv_sphere("Wall-base rubble",(x,y,0.12),(random.uniform(.08,.18),.09,random.uniform(.05,.12)),stone)

# Dust motes in the sun beam (small low-contrast particles)
dust=mat("Dust motes",(0.82,0.68,0.42),0.9)
for i in range(45):
    x=random.uniform(-2.6,-0.6); y=random.uniform(-2.8,0.2); z=random.uniform(0.35,2.7)
    uv_sphere("Sunlit dust mote",(x,y,z),(0.012,0.012,0.012),dust)

# Lighting: warm sun enters through left window, with soft ambient fill
world=bpy.context.scene.world
world.color=(0.22,0.22,0.22)
world.use_nodes=True
world.node_tree.nodes["Background"].inputs[0].default_value=(0.30,0.26,0.19,1)
world.node_tree.nodes["Background"].inputs[1].default_value=0.5
bpy.ops.object.light_add(type='AREA', location=(-3.2,-0.1,3.1))
key=bpy.context.object;key.name="Warm window light";key.data.energy=950;key.data.shape='RECTANGLE';key.data.size=2.4;key.data.size_y=1.4
key.rotation_euler=(radians(18),radians(-28),radians(-18)
)
bpy.ops.object.light_add(type='AREA', location=(1.0,-4.5,3.2))
fill=bpy.context.object;fill.name="Front soft fill";fill.data.energy=280;fill.data.size=5
fill.rotation_euler=(radians(22),0,0)

# Camera: open-front isometric cinematic view
bpy.ops.object.camera_add(location=(8.2,-12.0,7.2))
cam=bpy.context.object;cam.name="Lobby showcase camera"
target=Vector((0,0.2,1.55));cam.rotation_euler=(target-Vector(cam.location)).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO';cam.data.ortho_scale=11.8
bpy.context.scene.camera=cam

scene=bpy.context.scene
scene.render.engine='BLENDER_EEVEE'
scene.eevee.taa_render_samples=64
scene.render.resolution_x=1440;scene.render.resolution_y=1080;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.render.film_transparent=False
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.camera.data.lens=48
scene.render.filepath=os.path.join(OUT,"wooden-cabin-bedroom-preview.png")
scene.world.color=(0.18,0.16,0.12)

# Set origin and save editable source
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type=='MESH': o.select_set(True)
bpy.context.view_layer.objects.active=next(o for o in bpy.context.scene.objects if o.type=='MESH')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,"wooden-cabin-bedroom.blend"))

# Export all scene geometry and lighting-free runtime asset, camera excluded
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type in {'MESH','LIGHT'}: o.select_set(True)
bpy.context.view_layer.objects.active=next(o for o in bpy.context.scene.objects if o.type=='MESH')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,"wooden-cabin-bedroom.glb"),export_format='GLB',use_selection=True,export_apply=True,export_yup=True)
scene.render.filepath=os.path.join(OUT,"wooden-cabin-bedroom-preview.png")
bpy.ops.render.render(write_still=True)
print("WOODCABIN_EXPORT_OK",len([o for o in scene.objects if o.type=='MESH']),os.path.getsize(os.path.join(OUT,"wooden-cabin-bedroom.glb")))
