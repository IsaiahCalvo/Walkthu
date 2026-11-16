# Blender 4.0: renders the WT-1 card. Run: blender -b -P render/scene.py -- <shot> <out.png>
import bpy, json, math, sys, os
from mathutils import Vector
argv = sys.argv[sys.argv.index("--") + 1:]
SHOT, OUT = argv[0], argv[1]
D = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(D)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = int(os.environ.get("SAMPLES", "96")); sc.cycles.use_denoising = False
sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
sc.view_settings.view_transform = "AgX" if "AgX" in [v.identifier for v in bpy.types.ColorManagedViewSettings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
S = 0.001  # mm -> m

def mat(name, color, rough=0.5, metal=0.0, emit=None, strength=0.0, alpha=1.0, trans=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*color, 1); p.inputs["Roughness"].default_value = rough; p.inputs["Metallic"].default_value = metal
    if emit: p.inputs["Emission Color"].default_value = (*emit, 1); p.inputs["Emission Strength"].default_value = strength
    if trans: p.inputs["Transmission Weight"].default_value = trans
    return m
LID = mat("lid", (0.045, 0.048, 0.055), 0.42)
BASE = mat("base", (0.62, 0.64, 0.66), 0.35)
METAL = mat("can", (0.8, 0.8, 0.82), 0.25, 1.0)
CHIP = mat("chip", (0.02, 0.02, 0.022), 0.4)
CER = mat("cer", (0.55, 0.45, 0.32), 0.5)
BATT = mat("batt", (0.75, 0.76, 0.8), 0.3, 0.8)
LED = mat("led", (0.2, 1.0, 0.45), 0.3, emit=(0.25, 1.0, 0.45), strength=6)
LEDO = mat("ledo", (1.0, 0.5, 0.1), 0.3, emit=(1.0, 0.45, 0.08), strength=0)
FLOORM = mat("floor", (0.86, 0.85, 0.83), 0.8)
CARD = mat("card", (0.16, 0.3, 0.55), 0.35)
WHITE = mat("white", (0.9, 0.9, 0.9), 0.5)

def stl(path, m, dz=0, name=None):
    bpy.ops.import_mesh.stl(filepath=path)
    o = bpy.context.selected_objects[0]; o.scale = (S, S, S); o.location.z += dz * S
    o.data.materials.append(m)
    if name: o.name = name
    bpy.ops.object.shade_smooth(); 
    o.data.use_auto_smooth = True; o.data.auto_smooth_angle = math.radians(35)
    return o
def box(x0, y0, x1, y1, z0, z1, m, name="box"):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.active_object; o.name = name
    o.scale = ((x1 - x0) * S, (y1 - y0) * S, (z1 - z0) * S)
    o.location = ((x0 + x1) / 2 * S, -(y0 + y1) / 2 * S, (z0 + z1) / 2 * S)
    o.data.materials.append(m)
    bev = o.modifiers.new("b", "BEVEL"); bev.width = 0.00015; bev.segments = 2
    return o
def flipy(o):
    o.scale.y *= -1   # board drawing y is down; Blender y is up
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

Z_BOARD, Z_TOP = 1.3, 2.1
explode = SHOT == "exploded"
dz_lid, dz_board, dz_batt = (18, 8, 4) if explode else (0, 0, 0)
base = stl(f"{ROOT}/out/case/wt1-card-base.stl", BASE, name="base"); flipy(base)
lid = stl(f"{ROOT}/out/case/wt1-card-lid.stl", LID, dz_lid, name="lid"); flipy(lid)
# board with its texture
bpy.ops.mesh.primitive_plane_add(size=1)
pl = bpy.context.active_object; pl.scale = (44 * S, 48 * S, 1); pl.location = (22 * S, -24 * S, (Z_TOP + dz_board) * S + 0.00001)
bm = bpy.data.materials.new("pcb"); bm.use_nodes = True; nt = bm.node_tree
tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = bpy.data.images.load(f"{D}/board_top.png")
p = nt.nodes["Principled BSDF"]; p.inputs["Roughness"].default_value = 0.35
nt.links.new(tex.outputs["Color"], p.inputs["Base Color"]); pl.data.materials.append(bm)
box(0, 0, 44, 48, Z_BOARD + dz_board, Z_TOP + dz_board - 0.01, CHIP, "pcb")
# parts
H = {"U4": 3.1, "J1": 3.2, "J2": 2.9, "SW1": 1.4, "SW2": 1.6, "SW3": 2.5, "U1": 1.1, "U2": 1.1, "U3": 1.1, "U5": 0.9, "U6": 0.9, "U7": 0.8, "U8": 1.0}
for prt in json.load(open(f"{D}/parts.json")):
    r = prt["ref"]; x0, y0, x1, y1 = prt["x0"] + 0.25, prt["y0"] + 0.25, prt["x1"] - 0.25, prt["y1"] - 0.25
    z0 = Z_TOP + dz_board
    if r == "U4":
        box(13, -5.7, 31, 0.0, z0, z0 + 0.8, CHIP, "antenna")
        box(13.5, 0.2, 30.5, 19.0, z0, z0 + 3.1, METAL, "can"); continue
    h = H.get(r, 0.55 if r[0] in "RC" else 0.6)
    m = METAL if r in ("J1",) else WHITE if r in ("J2", "SW1") else CER if r[0] == "C" else CHIP
    if r[0] == "D": m = LEDO if r == "D1" else LED
    box(x0, y0, x1, y1, z0, z0 + h, m, r)
# battery (503450) and its glowing lights through the lid
box(-5.3, 49.6, 44.3, 83.2, 1.05 + dz_batt, 6.0 + dz_batt, BATT, "battery")
for x in (33.6, 36.0, 38.4, 41.0):
    bpy.ops.mesh.primitive_cylinder_add(radius=0.6 * S, depth=0.05 * S, location=(x * S, -3.6 * S, (7.2 + 0.02 + dz_lid) * S))
    o = bpy.context.active_object; o.data.materials.append(LED if x < 40 else LED)
# floor + a bank card for scale (plain, no branding)
bpy.ops.mesh.primitive_plane_add(size=2, location=(0.02, -0.04, -0.0001)); bpy.context.active_object.data.materials.append(FLOORM)
if SHOT == "hero":
    bpy.ops.mesh.primitive_cube_add(size=1); c = bpy.context.active_object
    c.scale = (85.6 * S, 54 * S, 0.76 * S); c.location = (0.088, 0.012, 0.38 * S); c.rotation_euler.z = math.radians(-14)
    c.data.materials.append(CARD); bev = c.modifiers.new("b", "BEVEL"); bev.width = 0.003; bev.segments = 6; bev.limit_method = "NONE"
# lights + camera
world = bpy.data.worlds.new("w"); sc.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.9, 0.92, 0.95, 1); world.node_tree.nodes["Background"].inputs[1].default_value = 0.12
def area(loc, size, energy, rot):
    bpy.ops.object.light_add(type="AREA", location=loc); l = bpy.context.active_object; l.data.size = size; l.data.energy = energy
    l.rotation_euler = rot
area((0.15, 0.1, 0.35), 0.35, 4, (math.radians(-25), math.radians(25), 0))
area((-0.2, -0.2, 0.25), 0.4, 1.6, (math.radians(40), math.radians(-35), 0))
area((0.0, 0.25, 0.1), 0.3, 1.0, (math.radians(-75), 0, 0))
cam_d = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cam_d); sc.collection.objects.link(cam); sc.camera = cam
target = Vector((0.03 if SHOT == "hero" else 0.02, -0.04, 0.004 if not explode else 0.012))
pos = {"hero": (0.17, -0.2, 0.17), "exploded": (0.15, -0.17, 0.13), "top": (0.02, -0.0395, 0.33), "edge": (0.16, -0.03, 0.03)}[SHOT]
cam.location = pos
d = target - cam.location; cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
cam_d.lens = {"hero": 70, "exploded": 60, "top": 85, "edge": 85}[SHOT]
if SHOT == "edge":
    target = Vector((0.044, -0.03, 0.004)); cam.location = (0.16, 0.0, 0.03); d = target - cam.location; cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler(); cam_d.lens = 110
cam_d.dof.use_dof = SHOT == "hero"; cam_d.dof.focus_distance = (target - Vector(pos)).length; cam_d.dof.aperture_fstop = 5.6
sc.render.filepath = OUT
bpy.ops.render.render(write_still=True)
