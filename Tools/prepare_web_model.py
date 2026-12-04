"""Run with Blender --background --factory-startup --python-exit-code 1 --python
this_file -- SOURCE.usdz OUTPUT_DIR PATH_TO_GLTFPACK. Run on a volume with
several GB of free scratch space (TMPDIR). No mesh decimation is requested.
"""
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import unquote

import bpy
from pxr import Usd, UsdGeom


def batches(source):
    stage = Usd.Stage.Open(str(source))
    cache = UsdGeom.BBoxCache(Usd.TimeCode.Default(), ["default", "render"])
    parts = []
    for child in stage.GetDefaultPrim().GetChildren():
        if child.IsA(UsdGeom.Scope):
            continue
        faces = sum(
            len(UsdGeom.Mesh(prim).GetFaceVertexCountsAttr().Get())
            for prim in Usd.PrimRange(child) if prim.IsA(UsdGeom.Mesh)
        )
        extent = cache.ComputeWorldBound(child).ComputeAlignedRange().GetSize()
        parts.append((max(extent[0], extent[2]), str(child.GetPath()), faces))

    # The lake and terrain arrive first. Keep large landmarks and the
    # instanced vegetation in separate transfers to bound decoding memory.
    group, count = [], 0
    for _, path, faces in sorted(parts, reverse=True):
        if group and (count + faces > 900_000 or faces == 0):
            yield group
            group, count = [], 0
        if faces == 0:
            yield [path]
        else:
            group.append(path)
            count += faces
    if group:
        yield group


def convert(source, output, packer):
    output.mkdir(parents=True, exist_ok=True)
    groups = list(batches(source))
    names = []
    with tempfile.TemporaryDirectory() as temporary:
        intermediate = Path(temporary) / "part.gltf"
        textures = output / "textures"
        textures.mkdir(exist_ok=True)
        for index, paths in enumerate(groups):
            name = f"part-{index:02d}.glb"
            print(f"Converting {name} ({index+1}/{len(groups)}): {paths[0]}", flush=True)
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.ops.wm.usd_import(filepath=str(source), prim_path_mask=",".join([*paths, "/WestLake/_materials"]),
                                  import_textures_mode="IMPORT_PACK", support_scene_instancing=True)
            if not any(obj.type == "MESH" for obj in bpy.data.objects):
                raise RuntimeError(f"No mesh imported for {paths}")
            bpy.ops.export_scene.gltf(filepath=str(intermediate), export_format="GLTF_SEPARATE",
                                      export_animations=False, export_cameras=False,
                                      export_lights=False, use_visible=True, export_gpu_instances=False)
            document = json.loads(intermediate.read_text())
            for image in document.get("images", []):
                path = intermediate.parent / unquote(image["uri"])
                data = path.read_bytes()
                target = textures / (hashlib.sha256(data).hexdigest() + path.suffix.lower())
                if not target.exists():
                    target.write_bytes(data)
                image["uri"] = "textures/" + target.name
            # gltfpack resolves external image paths relative to its input.
            texture_link = intermediate.parent / "textures"
            if not texture_link.exists():
                texture_link.symlink_to(textures, target_is_directory=True)
            intermediate.write_text(json.dumps(document))
            subprocess.run([str(packer), "-i", str(intermediate), "-o", str(output / name),
                            "-c", "-ce", "ext", "-noq", "-mi", "-tr"], check=True)
            names.append(name)
    (output / "manifest.json").write_text(json.dumps(names, indent=2) + "\n")


if __name__ == "__main__":
    source, output, packer = (Path(p).resolve() for p in sys.argv[sys.argv.index("--") + 1:])
    convert(source, output, packer)
