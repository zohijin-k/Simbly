# Simbly BLD-1 workload scene: self-authored, built procedurally at run time.
# No .blend file, no textures, no HDRI, no external assets. All geometry, materials and settings are created
# by this script, so the project owner holds every right to the job input.
#
# Run (the adapter v3/measure/blender/adapter.mjs builds this exact command from enumerated presets only):
#   blender -b --factory-startup --disable-autoexec --python-exit-code 2 --python scene.py \
#           -o <out>/frame_#### -x 1 -t 0 -f 1 -- --simbly-preset <preset-id>
#
# Fixed by this script: Cycles, device CPU, fixed seed (no animated seed), fixed sample count (adaptive sampling off),
# denoising off, one tile (auto tile off, tile size 2048), dither off, Standard view transform, PNG 8-bit RGB,
# frame 1. The effective settings are printed once as a single "SIMBLY_SCENE {json}" line so every run log records them.
#
# GPU rendering is intentionally NOT implemented here. A GPU variant needs its own scene config, protocol and
# measurement; it is never inferred from CPU results.
#
# Compatibility target: Blender 3.x - 5.x (bmesh "radius"/"size" keywords exist since 3.0). Older versions are rejected.
import json
import sys

import bmesh
import bpy
from mathutils import Vector

SCENE_VERSION = "simbly-blender-scene-0.1.0"

# id: (width, height, samples). Must equal BLENDER_PRESETS in v3/measure/blender/adapter.mjs (checked by tests).
PRESETS = {
    "res360-s32": (640, 360, 32),
    "res360-s128": (640, 360, 128),
    "res720-s32": (1280, 720, 32),
    "res720-s128": (1280, 720, 128),
}

SEED = 0
TILE_SIZE = 2048


def preset_from_argv():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    if len(args) != 2 or args[0] != "--simbly-preset" or args[1] not in PRESETS:
        raise ValueError("expected exactly: -- --simbly-preset <%s>" % "|".join(sorted(PRESETS)))
    return args[1]


def clear_scene():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras):
        for block in list(coll):
            coll.remove(block)


def node_of_type(nodes, type_name):
    for n in nodes:
        if n.type == type_name:
            return n
    return None


def material_nodes(name):
    m = bpy.data.materials.new(name)
    if hasattr(m, "use_nodes"):
        m.use_nodes = True
    nt = m.node_tree
    out = node_of_type(nt.nodes, "OUTPUT_MATERIAL")
    if out is None:
        out = nt.nodes.new("ShaderNodeOutputMaterial")
    return m, nt, out


def principled(name, color, roughness, metallic=0.0):
    m, nt, out = material_nodes(name)
    bsdf = node_of_type(nt.nodes, "BSDF_PRINCIPLED")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs[0], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return m


def glass(name, color, ior, roughness):
    m, nt, out = material_nodes(name)
    for n in list(nt.nodes):
        if n != out:
            nt.nodes.remove(n)
    g = nt.nodes.new("ShaderNodeBsdfGlass")
    g.inputs["Color"].default_value = (color[0], color[1], color[2], 1.0)
    g.inputs["IOR"].default_value = ior
    g.inputs["Roughness"].default_value = roughness
    nt.links.new(g.outputs[0], out.inputs["Surface"])
    return m


def mesh_object(name, build, location, material, smooth=False, rotation=(0.0, 0.0, 0.0)):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.materials.append(material)
    ob = bpy.data.objects.new(name, me)
    ob.location = location
    ob.rotation_euler = rotation
    bpy.context.scene.collection.objects.link(ob)
    return ob


def add_light(name, kind, location, energy, size=None, angle=None, target=(0.0, 0.0, 0.0)):
    data = bpy.data.lights.new(name, type=kind)
    data.energy = energy
    if size is not None:
        data.size = size
    if angle is not None:
        data.angle = angle
    ob = bpy.data.objects.new(name, data)
    ob.location = location
    ob.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(ob)
    return ob


def build_scene():
    ground = principled("ground", (0.42, 0.42, 0.40), 0.65)
    red = principled("red", (0.70, 0.08, 0.06), 0.30, 0.0)
    blue = principled("blue", (0.08, 0.20, 0.65), 0.55, 0.0)
    gold = principled("gold", (0.85, 0.62, 0.22), 0.25, 1.0)
    clear = glass("glass", (0.95, 0.97, 1.0), 1.45, 0.02)

    mesh_object("Ground", lambda bm: bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=8.0), (0.0, 0.0, 0.0), ground)
    mesh_object("Sphere", lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=32, radius=1.0), (-1.6, 0.4, 1.0), red, smooth=True)
    mesh_object("Glass", lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=32, radius=0.75), (0.6, -1.2, 0.75), clear, smooth=True)
    mesh_object("Cube", lambda bm: bmesh.ops.create_cube(bm, size=1.4), (1.7, 1.1, 0.7), blue, rotation=(0.0, 0.0, 0.5))
    mesh_object("Cone", lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=48, radius1=0.7, radius2=0.0, depth=1.8), (-0.2, 2.2, 0.9), gold, smooth=True)

    add_light("Sun", "SUN", (4.0, -3.0, 8.0), 3.0, angle=0.1)
    add_light("Area", "AREA", (-4.0, -4.0, 5.0), 600.0, size=3.0)

    cam_data = bpy.data.cameras.new("Camera")
    cam_data.lens = 38.0
    cam = bpy.data.objects.new("Camera", cam_data)
    cam.location = (7.0, -7.0, 4.6)
    cam.rotation_euler = (Vector((0.0, 0.3, 0.7)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    world = bpy.context.scene.world or bpy.data.worlds.new("World")
    bpy.context.scene.world = world
    if hasattr(world, "use_nodes"):
        world.use_nodes = True
    bg = node_of_type(world.node_tree.nodes, "BACKGROUND")
    if bg is not None:
        bg.inputs[0].default_value = (0.05, 0.06, 0.08, 1.0)
        bg.inputs[1].default_value = 1.0


def set_if(obj, attr, value, applied):
    """Set an attribute only if this Blender version has it; record what was actually applied."""
    if obj is not None and hasattr(obj, attr):
        setattr(obj, attr, value)
        applied[attr] = getattr(obj, attr)
    else:
        applied[attr] = None


def configure_render(preset_id):
    width, height, samples = PRESETS[preset_id]
    s = bpy.context.scene
    r = s.render
    r.engine = "CYCLES"
    c = s.cycles
    applied = {}
    c.device = "CPU"
    c.samples = samples
    set_if(c, "use_adaptive_sampling", False, applied)
    c.seed = SEED
    set_if(c, "use_animated_seed", False, applied)
    set_if(c, "use_denoising", False, applied)
    set_if(c, "use_preview_denoising", False, applied)
    set_if(c, "use_auto_tile", False, applied)
    set_if(c, "tile_size", TILE_SIZE, applied)
    for vl in s.view_layers:
        if hasattr(vl, "cycles") and hasattr(vl.cycles, "use_denoising"):
            vl.cycles.use_denoising = False
    c.max_bounces = 8
    c.diffuse_bounces = 4
    c.glossy_bounces = 4
    c.transmission_bounces = 8
    c.volume_bounces = 0
    c.transparent_max_bounces = 8
    r.threads_mode = "AUTO"
    r.use_persistent_data = False
    r.resolution_x = width
    r.resolution_y = height
    r.resolution_percentage = 100
    r.film_transparent = False
    set_if(r, "dither_intensity", 0.0, applied)
    set_if(r, "use_compositing", False, applied)
    set_if(r, "use_sequencer", False, applied)
    set_if(r, "use_stamp", False, applied)
    set_if(r, "use_motion_blur", False, applied)
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = "8"
    r.image_settings.compression = 15
    try:
        s.display_settings.display_device = "sRGB"
        s.view_settings.view_transform = "Standard"
        s.view_settings.look = "None"
        s.view_settings.exposure = 0.0
        s.view_settings.gamma = 1.0
    except (TypeError, ValueError) as e:  # recorded, not hidden
        applied["colorManagementError"] = str(e)
    s.frame_start = 1
    s.frame_end = 1
    s.frame_current = 1

    build_hash = bpy.app.build_hash
    if isinstance(build_hash, bytes):
        build_hash = build_hash.decode("ascii", "replace")
    info = {
        "scene": SCENE_VERSION,
        "preset": preset_id,
        "blender": bpy.app.version_string,
        "buildHash": build_hash,
        "engine": r.engine,
        "device": c.device,
        "width": r.resolution_x,
        "height": r.resolution_y,
        "samples": c.samples,
        "seed": c.seed,
        "threadsMode": r.threads_mode,
        "threads": r.threads,
        "bounces": [c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.volume_bounces, c.transparent_max_bounces],
        "lightTree": getattr(c, "use_light_tree", None),
        "viewTransform": s.view_settings.view_transform,
        "displayDevice": s.display_settings.display_device,
        "fileFormat": [r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth],
        "applied": applied,
        "objects": sorted(o.name for o in s.objects),
    }
    print("SIMBLY_SCENE " + json.dumps(info, sort_keys=True), flush=True)


def main():
    if bpy.app.version < (3, 0, 0):
        raise RuntimeError("Blender 3.0 or newer is required by this scene script")
    preset_id = preset_from_argv()
    clear_scene()
    build_scene()
    configure_render(preset_id)


main()
