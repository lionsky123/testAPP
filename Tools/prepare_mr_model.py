"""Build a reduced RealityKit scene from the archived Three.js GLBs.

uv run --with numpy --with meshoptimizer==0.2.30a0 --with usd-core --with pillow Tools/prepare_mr_model.py
"""

from collections import defaultdict
from functools import lru_cache
import json
from pathlib import Path
import re
import shutil
import struct
import tempfile

import meshoptimizer as opt
import numpy as np
from PIL import Image
from pxr import Gf, Sdf, Usd, UsdGeom, UsdShade, Vt

ROOT = Path(__file__).resolve().parents[1] / "WestLake"
MODEL = ROOT.parent / "Tools/SourceAssets/model"
WATER = {
    "ScenicMat_077": "OpenLake",
    "ScenicMat_071": "GardenPonds",
    "MAT_XY_Inner_Water": "InnerLake",
}


class Part:
    def __init__(self, path):
        raw = path.read_bytes()
        end = 20 + struct.unpack_from("<I", raw, 12)[0]
        self.doc = json.loads(raw[20:end])
        self.blob = memoryview(raw)[end + 8 :]
        self.buffers = {}

    def array(self, index):
        a = self.doc["accessors"][index]
        vi = a["bufferView"]
        view = self.doc["bufferViews"][vi]
        packed = view["extensions"]["EXT_meshopt_compression"]
        if vi not in self.buffers:
            start = packed.get("byteOffset", 0)
            source = self.blob[start : start + packed["byteLength"]]
            count, stride = packed["count"], packed["byteStride"]
            if packed["mode"] == "TRIANGLES":
                raw = opt.decode_index_buffer(count, stride, source)
            else:
                assert packed.get("filter", "NONE") == "NONE"
                raw = opt.decode_vertex_buffer(
                    count, stride, source, dtype=np.dtype((np.uint8, stride))
                )
            self.buffers[vi] = raw
        dtype = np.dtype(
            {5126: "<f4", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5121: "u1"}[
                a["componentType"]
            ]
        )
        cols = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        ary = np.ndarray(
            (a["count"], cols),
            dtype=dtype,
            buffer=self.buffers[vi],
            offset=a.get("byteOffset", 0),
            strides=(packed["byteStride"], dtype.itemsize),
        )
        if a.get("normalized"):
            ary = np.maximum(-1, ary.astype("f4") / np.iinfo(dtype).max)
        return ary

    def material(self, index):
        mat = self.doc["materials"][index]
        pbr = mat["pbrMetallicRoughness"]

        def image(info):
            if info is None:
                return None
            return self.doc["images"][self.doc["textures"][info["index"]]["source"]][
                "uri"
            ]

        return (
            mat["name"],
            tuple(pbr.get("baseColorFactor", [1] * 4)),
            image(pbr.get("baseColorTexture")),
            image(mat.get("normalTexture")),
            image(pbr.get("metallicRoughnessTexture")),
            pbr.get("roughnessFactor", 1),
            pbr.get("metallicFactor", 1),
            mat.get("alphaMode", "OPAQUE"),
        )

    def geometry(self, primitive, copies):
        attrs = primitive["attributes"]
        p = np.ascontiguousarray(self.array(attrs["POSITION"]))
        n = self.array(attrs["NORMAL"])
        uv = self.array(attrs["TEXCOORD_0"]) if "TEXCOORD_0" in attrs else None
        idx = self.array(primitive["indices"]).astype("u4").ravel()
        tris = len(idx) // 3
        target = min(tris, max(180, min(16000, int(tris**0.72))))
        # Narrow causeways, railings and the strokes on signboards become
        # visibly discontinuous when collapsed into the surrounding terrain.
        scenic = self.material(primitive["material"])[0].startswith("ScenicMat_")
        if scenic and copies == 1 and tris <= 12000:
            target = tris
        if copies > 8:
            target = min(tris, max(22, int(1000 / copies**0.42)))
        if target < tris:
            out = np.empty_like(idx)
            written = opt.simplify(
                out, idx, p, target_index_count=3 * target, target_error=0.012
            )
            # Scans and tiled roofs contain disconnected UV islands. A clustered
            # reduction preserves the object outline while bounding their cost.
            if written > max(3 * target * 2, 300):
                coarse = np.empty_like(idx)
                count = opt.simplify_sloppy(
                    coarse, idx, p, target_index_count=3 * target, target_error=0.018
                )
                if count >= 3:
                    out, written = coarse, count
            if written >= 3:
                idx = out[:written]
        used, inverse = np.unique(idx, return_inverse=True)
        return p[used], n[used], None if uv is None else uv[used], inverse.astype("i4")


def expand(geom, transforms):
    p, n, uv, idx = geom
    if transforms is None:
        return geom
    t, q, s = transforms
    q = q / np.linalg.norm(q, axis=1, keepdims=True)
    xyz, w = q[:, None, :3], q[:, None, 3:]

    def rotate(v):
        cross = 2 * np.cross(xyz, v)
        return v + w * cross + np.cross(xyz, cross)

    points = rotate(p[None, :, :] * s[:, None, :]) + t[:, None, :]
    normals = rotate(n[None, :, :] / s[:, None, :])
    normals /= np.maximum(np.linalg.norm(normals, axis=2, keepdims=True), 1e-9)
    inds = idx[None, :] + (np.arange(len(t), dtype="i4") * len(p))[:, None]
    return (
        points.reshape(-1, 3),
        normals.reshape(-1, 3),
        None if uv is None else np.tile(uv, (len(t), 1)),
        inds.ravel(),
    )


def make_scene(directory):
    groups = defaultdict(list)
    for name in json.loads((MODEL / "manifest.json").read_text()):
        part = Part(MODEL / name)
        for node in part.doc["nodes"]:
            assert not any(
                k in node
                for k in ("matrix", "translation", "rotation", "scale", "children")
            )
            inst = node.get("extensions", {}).get("EXT_mesh_gpu_instancing")
            trs = (
                tuple(
                    part.array(inst["attributes"][key])
                    for key in ("TRANSLATION", "ROTATION", "SCALE")
                )
                if inst
                else None
            )
            for prim in part.doc["meshes"][node["mesh"]]["primitives"]:
                mat = part.material(prim["material"])
                groups[mat].append(
                    expand(part.geometry(prim, len(trs[0]) if trs else 1), trs)
                )
        print("Reduced", name, flush=True)
    stage = Usd.Stage.CreateNew(str(directory / "Scenery.usdc"))
    root = UsdGeom.Xform.Define(stage, "/WestLake")
    stage.SetDefaultPrim(root.GetPrim())
    UsdGeom.SetStageUpAxis(stage, UsdGeom.Tokens.y)
    UsdGeom.SetStageMetersPerUnit(stage, 1.0)
    (directory / "Textures").mkdir()

    @lru_cache(maxsize=None)
    def prepare_image(uri):
        with Image.open(MODEL / uri) as im:
            limit = 2048 if max(im.size) >= 4096 else 1024
            im.thumbnail((limit, limit), Image.Resampling.LANCZOS)
            target = directory / "Textures" / Path(uri).name
            im.save(
                target,
                **(
                    {"quality": 90}
                    if target.suffix.lower() in (".jpg", ".jpeg")
                    else {}
                ),
            )
            return "Textures/" + target.name

    total = 0
    for i, (material, pieces) in enumerate(groups.items()):
        name, tint, color, normal, orm, rough, metallic, alpha = material
        label = WATER.get(name, re.sub(r"[^A-Za-z0-9_]", "_", name) + "_" + str(i))
        mesh = UsdGeom.Mesh.Define(stage, "/WestLake/" + label)
        p, n = (np.concatenate([g[k] for g in pieces]) for k in (0, 1))
        offsets = np.cumsum([0] + [len(g[0]) for g in pieces[:-1]])
        idx = np.concatenate(
            [g[3] + offset for g, offset in zip(pieces, offsets)]
        ).astype("i4")
        mesh.CreatePointsAttr(
            Vt.Vec3fArray.FromNumpy(np.ascontiguousarray(p, dtype="f4"))
        )
        mesh.CreateNormalsAttr(
            Vt.Vec3fArray.FromNumpy(np.ascontiguousarray(n, dtype="f4"))
        )
        mesh.SetNormalsInterpolation("vertex")
        mesh.CreateFaceVertexIndicesAttr(Vt.IntArray.FromNumpy(idx))
        mesh.CreateFaceVertexCountsAttr(
            Vt.IntArray.FromNumpy(np.full(len(idx) // 3, 3, dtype="i4"))
        )
        mesh.CreateSubdivisionSchemeAttr("none")
        mesh.CreateDoubleSidedAttr(True)
        mesh.CreateExtentAttr(
            [Gf.Vec3f(*p.min(axis=0).tolist()), Gf.Vec3f(*p.max(axis=0).tolist())]
        )
        total += len(idx) // 3
        if name in WATER:
            # Project every water surface onto the same map of the model.
            uv = p[:, [0, 2]].copy() / 1.4 + 0.5
        elif any(g[2] is not None for g in pieces):
            uv = np.concatenate(
                [
                    g[2] if g[2] is not None else np.zeros((len(g[0]), 2), "f4")
                    for g in pieces
                ]
            )
        else:
            uv = None
        if uv is not None:
            uv[:, 1] = 1 - uv[:, 1]
            UsdGeom.PrimvarsAPI(mesh).CreatePrimvar(
                "st", Sdf.ValueTypeNames.TexCoord2fArray, "vertex"
            ).Set(Vt.Vec2fArray.FromNumpy(np.ascontiguousarray(uv, dtype="f4")))
        path = "/WestLake/Looks/M" + str(i)
        look = UsdShade.Material.Define(stage, path)
        shader = UsdShade.Shader.Define(stage, path + "/Surface")
        shader.CreateIdAttr("UsdPreviewSurface")

        def param(key, ty, val):
            return shader.CreateInput(key, ty).Set(val)

        ty = Sdf.ValueTypeNames
        param("diffuseColor", ty.Color3f, Gf.Vec3f(*tint[:3]))
        param("roughness", ty.Float, rough)
        param("metallic", ty.Float, metallic)
        reader = UsdShade.Shader.Define(stage, path + "/UV")
        reader.CreateIdAttr("UsdPrimvarReader_float2")
        reader.CreateInput("varname", ty.String).Set("st")
        st = reader.CreateOutput("result", ty.Float2)

        def texture(key, uri, srgb):
            t = UsdShade.Shader.Define(stage, path + "/" + key)
            t.CreateIdAttr("UsdUVTexture")
            t.CreateInput("file", ty.Asset).Set(Sdf.AssetPath(prepare_image(uri)))
            t.CreateInput("sourceColorSpace", ty.Token).Set("sRGB" if srgb else "raw")
            t.CreateInput("wrapS", ty.Token).Set("repeat")
            t.CreateInput("wrapT", ty.Token).Set("repeat")
            t.CreateInput("st", ty.Float2).ConnectToSource(st)
            return t

        if color:
            tex = texture("Color", color, True)
            tex.CreateInput("scale", ty.Float4).Set(Gf.Vec4f(*tint))
            shader.GetInput("diffuseColor").ConnectToSource(
                tex.CreateOutput("rgb", ty.Float3)
            )
            if alpha != "OPAQUE":
                shader.CreateInput("opacity", ty.Float).ConnectToSource(
                    tex.CreateOutput("a", ty.Float)
                )
                param("opacityThreshold", ty.Float, 0.35)
        if normal:
            tex = texture("Normal", normal, False)
            tex.CreateInput("scale", ty.Float4).Set(Gf.Vec4f(2, 2, 2, 1))
            tex.CreateInput("bias", ty.Float4).Set(Gf.Vec4f(-1, -1, -1, 0))
            shader.CreateInput("normal", ty.Normal3f).ConnectToSource(
                tex.CreateOutput("rgb", ty.Float3)
            )
        if orm:
            tex = texture("SurfaceMap", orm, False)
            shader.GetInput("roughness").ConnectToSource(
                tex.CreateOutput("g", ty.Float)
            )
            shader.GetInput("metallic").ConnectToSource(tex.CreateOutput("b", ty.Float))
        look.CreateSurfaceOutput().ConnectToSource(
            shader.CreateOutput("surface", ty.Token)
        )
        UsdShade.MaterialBindingAPI.Apply(mesh.GetPrim()).Bind(look)
    stage.GetRootLayer().Save()
    print(total, "native triangles in", len(groups), "material meshes", flush=True)
    return directory / "Scenery.usdc"


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as scratch:
        directory = Path(scratch)
        src = make_scene(directory)
        result = directory / "Scenery.usdz"
        # Preserve the relative Textures/ paths authored above. The root layer
        # must be the first archive member for USDZ readers.
        with Sdf.ZipFileWriter.CreateNew(str(result)) as archive:
            for file in [src, *sorted((directory / "Textures").iterdir())]:
                archive.AddFile(str(file), file.relative_to(directory).as_posix())
        target = ROOT / "Native/Scenery.usdz"
        target.parent.mkdir(exist_ok=True)

        shutil.copyfile(result, target)
        print(target, target.stat().st_size, flush=True)
