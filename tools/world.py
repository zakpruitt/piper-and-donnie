"""Build a part of the world in Blender, preview it with Cycles, or bake its light.

    blender -b --factory-startup -P tools/world.py -- <ext|int> preview <tex> <out> [cam ...]
    blender -b --factory-startup -P tools/world.py -- <ext|int> bake    <tex> <out> <base|lamps> [samples]

"geo" writes just the geometry. "bake" also writes the geometry (geo_<part>.npz + meta_<part>.json) that
tools/pack.py turns into what the site downloads.
"""
import json
import math
import os
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from kit import MATS, Kit, lin  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
PART, MODE, TEX, OUT = argv[0], argv[1], Path(argv[2]), Path(argv[3])
REST = argv[4:]
OUT.mkdir(parents=True, exist_ok=True)
T0 = time.time()


def log(*a):
    print(f'[{time.time() - T0:5.1f}s]', *a, flush=True)


# ── build geometry ──────────────────────────────────────────────────────
K = Kit()
if PART == 'ext':
    import exterior as mod
    ATLAS = (2048, 2048)
else:
    import interior as mod
    ATLAS = (2048, 2048)
PANES = mod.build(K)
scale = K.pack(ATLAS)
F = K.faces
ntri = sum(len(f[2]) - 2 for f in F)
log(f'{len(F)} faces, {ntri} tris, {len(K.charts)} charts, light texel scale {scale:.2f}, {len(K.lights)} bulbs')

groups = sorted({f[0] for f in F})
verts = np.concatenate([f[2] for f in F])
cnt = np.array([len(f[2]) for f in F])
start = np.concatenate([[0], np.cumsum(cnt)[:-1]])
uv1 = np.concatenate([f[3] for f in F])
nrm = np.concatenate([f[4] for f in F])
uv2 = np.concatenate([K.lm_uv(f[5], f[6]) for f in F])
col = np.concatenate([np.repeat([list(f[7]) + [f[8]]], len(f[2]), 0) for f in F])
mat_i = np.array([MATS.index(f[1]) for f in F])
grp_i = np.array([groups.index(f[0]) for f in F])
is_lm = np.array([f[5] >= 0 for f in F])

def write_geo():
    np.savez_compressed(OUT / f'geo_{PART}.npz', verts=verts, cnt=cnt, start=start, uv1=uv1, uv2=uv2, nrm=nrm, col=col,
                        mat=mat_i, grp=grp_i, lm=is_lm)
    json.dump(dict(groups=groups, mats=MATS, panes=PANES, atlas=ATLAS, glasses=getattr(K, 'glasses', []),
                   lights=[[*map(float, p), k, float(s), g] for p, k, s, g in K.lights]), open(OUT / f'meta_{PART}.json', 'w'), default=float)
    log('geometry written')


if MODE == 'geo':
    write_geo()
    sys.exit()

# ── scene ───────────────────────────────────────────────────────────────
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
cy = scene.cycles
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'OPTIX'
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == 'OPTIX'
cy.device = 'GPU'

me = bpy.data.meshes.new('world')
me.vertices.add(len(verts))
me.vertices.foreach_set('co', verts.astype(np.float32).ravel())
me.loops.add(len(verts))
me.loops.foreach_set('vertex_index', np.arange(len(verts), dtype=np.int32))
me.polygons.add(len(F))
me.polygons.foreach_set('loop_start', start.astype(np.int32))
me.polygons.foreach_set('material_index', mat_i.astype(np.int32))
for name, data in (('UV', uv1), ('LM', uv2)):
    l = me.uv_layers.new(name=name, do_init=False)
    l.data.foreach_set('uv', data.astype(np.float32).ravel())
ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
ca.data.foreach_set('color', col.astype(np.float32).ravel())
me.update(calc_edges=True)
me.normals_split_custom_set(nrm.astype(np.float32).tolist())
obj = bpy.data.objects.new('world', me)
scene.collection.objects.link(obj)

BAKE = MODE == 'bake'


def tex_node(nt, path, uvn, color=True):
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(str(path), check_existing=True)
    if not color:
        t.image.colorspace_settings.name = 'Non-Color'
    nt.links.new(uvn.outputs[0], t.inputs[0])
    return t


def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = 'UV'
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    if name != 'flat':
        t = tex_node(nt, TEX / f'{name}_c.png', uvn)
        mx = nt.nodes.new('ShaderNodeVectorMath')
        mx.operation = 'MULTIPLY'
        nt.links.new(t.outputs['Color'], mx.inputs[0])
        nt.links.new(vc.outputs['Color'], mx.inputs[1])
        nt.links.new(mx.outputs[0], bsdf.inputs['Base Color'])
    else:
        nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    if BAKE:
        bsdf.inputs['Specular IOR Level'].default_value = 0
        bsdf.inputs['Roughness'].default_value = 1
        return m
    if name not in ('flat', 'sign'):
        t = tex_node(nt, TEX / f'{name}_n.png', uvn, False)
        sp = nt.nodes.new('ShaderNodeSeparateColor')
        cb = nt.nodes.new('ShaderNodeCombineColor')
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.uv_map = 'UV'
        nm.inputs['Strength'].default_value = {'asphalt': .35, 'pavers': .55}.get(name, 1.0)
        nt.links.new(t.outputs[0], sp.inputs[0])
        nt.links.new(sp.outputs[0], cb.inputs[0])
        nt.links.new(sp.outputs[1], cb.inputs[1])
        cb.inputs[2].default_value = 1
        nt.links.new(cb.outputs[0], nm.inputs['Color'])
        nt.links.new(nm.outputs[0], bsdf.inputs['Normal'])
    rough = {'asphalt': .16, 'pavers': .22, 'floor': .28, 'flat': .5}.get(name, .75)
    bsdf.inputs['Roughness'].default_value = rough
    if name == 'flat':
        sub = nt.nodes.new('ShaderNodeMath')
        sub.operation = 'SUBTRACT'
        sub.inputs[0].default_value = .72
        nt.links.new(vc.outputs['Alpha'], sub.inputs[1])
        nt.links.new(sub.outputs[0], bsdf.inputs['Roughness'])
    return m


for n in MATS:
    me.materials.append(material(n))

# ── light ───────────────────────────────────────────────────────────────
lamps = bpy.data.collections.new('lamps')
base = bpy.data.collections.new('base')
scene.collection.children.link(lamps)
scene.collection.children.link(base)
WARM = (1.0, .64, .34)
AMBER = (1.0, .52, .18)
CANDLE = (1.0, .55, .23)


def light(kind, pos, power, color, size=.05, direction=None, coll=lamps, spot=None, size_y=None, spread=None):
    d = bpy.data.lights.new('l', kind)
    d.energy = power
    d.color = color
    if kind == 'POINT':
        d.shadow_soft_size = size
    elif kind == 'SPOT':
        d.shadow_soft_size = size
        d.spot_size, d.spot_blend = spot
    elif kind == 'AREA':
        d.shape = 'RECTANGLE'
        d.size, d.size_y = size, size_y or size
        if spread:
            d.spread = spread
    elif kind == 'SUN':
        d.angle = size
    o = bpy.data.objects.new('l', d)
    o.location = pos
    if direction is not None:
        o.rotation_euler = Vector(direction).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = False
    coll.objects.link(o)
    return o


world = bpy.data.worlds.new('w')
scene.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
mod.light_up(K, PANES, light, bg, dict(WARM=WARM, AMBER=AMBER, CANDLE=CANDLE))
log('scene ready,', len(lamps.objects), 'lamps')

# ── preview ─────────────────────────────────────────────────────────────
if MODE == 'preview':
    # glowing bulbs + panes, camera and mirror rays only
    def emitter(name, color, power):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        e = nt.nodes.new('ShaderNodeEmission')
        e.inputs[0].default_value = (*color, 1)
        e.inputs[1].default_value = power
        o = nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(e.outputs[0], o.inputs[0])
        return m, e, nt

    import bmesh
    R = dict(lantern=.045, flame=.012, shade=.05, string=.026, festoon=.035, fairy=.011, pendant=.05, uplight=.03)
    for kind, r in R.items():
        pts = [l for l in K.lights if l[1] == kind]
        if not pts:
            continue
        bm = bmesh.new()
        for p, _, s, _g in pts:
            bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r * (s if kind == 'lantern' else 1), matrix=Matrix.Translation(p))
        m = bpy.data.meshes.new(kind)
        bm.to_mesh(m)
        m.materials.append(emitter(kind, WARM if kind != 'flame' else CANDLE, {'lantern': 60, 'shade': 40, 'string': 40, 'festoon': 40, 'fairy': 26, 'pendant': 30, 'uplight': 40, 'flame': 40}[kind])[0])
        o = bpy.data.objects.new(kind, m)
        scene.collection.objects.link(o)
        o.visible_diffuse = o.visible_shadow = False
    photos = sorted((HERE.parent / 'assets').glob('*.jpg'))
    for i, p in enumerate(PANES):
        if not p['lit']:
            continue
        w, h = p['hw'], p['hh']
        c = Vector(p['c'])
        m = bpy.data.meshes.new('pane')
        s = -p['n']
        m.from_pydata([c + Vector((-w * s, 0, -h)), c + Vector((w * s, 0, -h)), c + Vector((w * s, 0, h)), c + Vector((-w * s, 0, h))], [], [(0, 1, 2, 3)])
        l = m.uv_layers.new(name='UV')
        for k, uv in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
            l.data[k].uv = uv
        mm, e, nt = emitter('pane', (1, .62, .30), {'house': .5, 'door': .6, 'curtain': 1.2}.get(p['kind'], 1.0))
        if p.get('photo'):
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = bpy.data.images.load(str(HERE.parent / 'assets' / (p['photo'] + '.jpg')))
            nt.links.new(t.outputs[0], e.inputs[0])
            e.inputs[1].default_value = 1.0
        m.materials.append(mm)
        o = bpy.data.objects.new('pane', m)
        scene.collection.objects.link(o)
        o.visible_diffuse = o.visible_shadow = False
    cy.samples = 80
    cy.use_denoising = True
    try:
        cy.denoiser = 'OPTIX'
    except TypeError:
        pass
    cy.max_bounces = 5
    cy.sample_clamp_indirect = 4
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 90
    cams = mod.CAMS
    for name in (REST or cams):
        pos, look, vfov, res, exposure = cams[name]
        cd = bpy.data.cameras.new(name)
        cd.sensor_fit = 'VERTICAL'
        cd.angle = math.radians(vfov)
        co = bpy.data.objects.new(name, cd)
        scene.collection.objects.link(co)
        co.location = pos
        co.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
        scene.camera = co
        scene.render.resolution_x, scene.render.resolution_y = res
        scene.view_settings.exposure = exposure
        scene.render.filepath = str(OUT / f'pv_{PART}_{name}.jpg')
        bpy.ops.render.render(write_still=True)
        log('rendered', name)
    sys.exit()

# ── bake ────────────────────────────────────────────────────────────────
which = REST[0]
spp = int(REST[1]) if len(REST) > 1 else 512
(lamps if which == 'base' else base).hide_render = True
if which == 'lamps':
    bg.inputs[1].default_value = 0
cy.samples = spp
cy.max_bounces = 6
cy.diffuse_bounces = 5
cy.use_denoising = False
cy.sample_clamp_indirect = 6
img = bpy.data.images.new('lm', *ATLAS, float_buffer=True, alpha=False)
for m in me.materials:
    n = m.node_tree.nodes.new('ShaderNodeTexImage')
    n.image = img
    m.node_tree.nodes.active = n
me.uv_layers.active = me.uv_layers['LM']
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
scene.render.bake.margin = 4
scene.render.bake.use_clear = True
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='IMAGE_TEXTURES')
px = np.empty(ATLAS[0] * ATLAS[1] * 4, np.float32)
img.pixels.foreach_get(px)
np.save(OUT / f'lm_{PART}_{which}.npy', px.reshape(ATLAS[1], ATLAS[0], 4)[..., :3].astype(np.float16))
log('lightmap baked')

vl = me.color_attributes.new('Light', 'FLOAT_COLOR', 'CORNER')
me.color_attributes.active_color = vl
cy.samples = max(256, spp // 2)
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS')
buf = np.empty(len(verts) * 4, np.float32)
me.color_attributes['Light'].data.foreach_get('color', buf)
np.save(OUT / f'vl_{PART}_{which}.npy', buf.reshape(-1, 4)[:, :3].astype(np.float16))
log('vertex light baked')

if which == 'lamps':
    write_geo()
