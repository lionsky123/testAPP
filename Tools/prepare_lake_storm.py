"""Bake the West Lake adaptation of ABYSSAL's Open storm preset.

Run with uv run --with numpy --with triangle --with meshoptimizer==0.2.30a0 Tools/prepare_lake_storm.py
Spectrum and breaking criterion adapted from squall01337/abyssal-ocean (142265f),
MIT, see WestLake/Native/ABYSSAL-LICENSE.txt. Distances in the spectrum
are simulation metres. The rendered model uses 0.00165 model units per metre.
"""
from collections import Counter
import json
from pathlib import Path
import struct

import meshoptimizer
import numpy as np
import triangle

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "Tools/SourceAssets/model"
OUT = ROOT / "WestLake/Native/storm"
GRAVITY, WIND, FETCH, DEPTH = 9.81, 24., 42_000., 18.
WIND_DIR = np.array([0.8, -0.6])


def initial_spectrum(k, kx, kz, low, high, rng):
    omega = np.sqrt(GRAVITY * k * np.tanh(k * DEPTH))
    peak = 22 * (GRAVITY**2 / (WIND * FETCH)) ** (1/3)
    ratio = omega / peak
    sigma = np.where(ratio <= 1, 0.07, 0.09)
    peak_gain = np.exp(-0.5 * ((ratio - 1) / sigma)**2)
    jonswap = omega**-5 * np.exp(-1.25 / ratio**4) * 3.3**peak_gain
    kh = np.minimum(k * DEPTH, 20)
    group_speed = GRAVITY * (np.tanh(kh) + kh / np.cosh(kh)**2) / (2 * omega)
    wh = omega * np.sqrt(DEPTH / GRAVITY)
    tma = np.where(wh < 1, 0.5*wh**2, 1 - 0.5 * np.maximum(2-wh, 0)**2)
    cosine = np.clip((kx * WIND_DIR[0] + kz * WIND_DIR[1]) / k, -1, 1)
    spread = np.where(ratio > 1, 9.77 * ratio**-2.5, 6.97 * ratio**5)
    spread += 16 * np.tanh(ratio) * 0.35**2
    # Normalise the cos^(2s) directional lobe approximately; an additional
    # directional bias keeps coherent travelling rows legible on the table.
    lobe = np.sqrt((spread+1) / (4*np.pi)) * ((1+cosine)/2)**spread
    # Long crests share a narrow wind cone; the short chop can cross them.
    cone = 68 if low < 0.1 else 7
    directional = (0.85*lobe + 0.15*2/np.pi*np.maximum(cosine, 0)**2) * ((1+cosine)/2)**cone
    energy = jonswap * tma * directional * group_speed / k
    energy *= (k >= low) & (k < high)
    energy[0, 0] = 0
    h0 = (rng.normal(size=k.shape) + 1j*rng.normal(size=k.shape)) * np.sqrt(energy)
    return h0, omega


def advect_foam(previous, shift):
    """Bilinear periodic backtrace in the wind current, then mild diffusion."""
    dx, dz = shift
    step_x, step_z = int(np.floor(dx)), int(np.floor(dz))
    fx, fz = dx-step_x, dz-step_z
    row = (1-fx)*np.roll(previous, step_x, axis=1) + fx*np.roll(previous, step_x+1, axis=1)
    trail = (1-fz)*np.roll(row, step_z, axis=0) + fz*np.roll(row, step_z+1, axis=0)
    neighbours = sum(np.roll(trail, offset, axis=axis) for axis in (0, 1) for offset in (-1, 1))
    return 0.92*trail + 0.02*neighbours


def bake_foam_lace():
    """Tileable, antialiased bubble edges for the interior of breaking crests."""
    size = 256
    y, x = (np.indices((size, size)) + 0.5) / size
    rng = np.random.default_rng(7265)

    def edges(cells):
        # Warp a jittered cell field so bubble walls curve and join irregularly.
        u = cells*x + 0.36*np.sin(2*np.pi*(5*y + 2*x))
        v = cells*y + 0.31*np.sin(2*np.pi*(3*x - 4*y))
        cx, cy = np.floor(u).astype(int), np.floor(v).astype(int)
        centres = rng.uniform(0.04, 0.96, (cells, cells, 2))
        distances = []
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                jitter = centres[(cy+dy) % cells, (cx+dx) % cells]
                distances.append(np.hypot(cx+dx+jitter[..., 0]-u, cy+dy+jitter[..., 1]-v))
        nearest = np.partition(distances, 1, axis=0)
        return np.exp(-((nearest[1]-nearest[0])/0.15)**2)

    # Thin or interrupt the bubble walls in patches as the crest disperses.
    axis = np.fft.fftfreq(size)*size
    kx, ky = np.meshgrid(axis, axis)
    noise = np.fft.fft2(rng.normal(size=(size, size)))
    erosion = np.fft.ifft2(noise*np.exp(-(kx*kx/48 + ky*ky/150))).real
    retention = np.clip(0.53 + 0.36*erosion/erosion.std(), 0, 1)
    coverage = np.clip(0.84*edges(14)*retention + 0.31*edges(33), 0, 1)
    (OUT/'foam.r8').write_bytes(np.rint(255*coverage).astype('u1').tobytes())
    return size


def bake_band(name, n, length, frames, period, wavelengths, rms_slope, seed):
    axis = 2*np.pi*np.fft.fftfreq(n, d=length/n)
    kx, kz = np.meshgrid(axis, axis)
    k = np.hypot(kx, kz)
    k[0, 0] = 1  # DC is explicitly zeroed.
    h0, omega = initial_spectrum(k, kx, kz, 2*np.pi/wavelengths[1],
                                 2*np.pi/wavelengths[0], np.random.default_rng(seed))
    # With one travelling complex spectrum and a real-valued output, each
    # mode contributes half its squared amplitude to time-averaged variance.
    h0 *= n*n*rms_slope / np.sqrt(0.5*np.sum(np.abs(h0*k)**2))
    harmonics = np.maximum(1, np.rint(omega * 1.65 * period / (2*np.pi)))
    fields = np.empty((frames, n, n, 3), dtype=np.float32)
    injections = np.empty((frames, n, n), dtype=np.float32)
    for i in range(frames):
        h = h0 * np.exp(-2j*np.pi*harmonics*i/frames)
        height, sx, sz, dxx, dzz, dxz = np.fft.ifft2(
            [h, 1j*kx*h, 1j*kz*h, -kx*kx/k*h, -kz*kz/k*h, -kx*kz/k*h], axes=(-2, -1)).real
        chop = 1.75
        jacobian = (1+chop*dxx)*(1+chop*dzz) - (chop*dxz)**2
        # The compressed face steepens before breaking. Bound the slope to
        # keep tiny folded facets from turning into isolated specular flashes.
        downwind_slope = sx*WIND_DIR[0] + sz*WIND_DIR[1]
        sx /= np.clip(1+chop*dxx, 0.60, 1.65)
        sz /= np.clip(1+chop*dzz, 0.60, 1.65)
        fields[i] = np.stack((sx, sz, height), axis=-1)
        crest_lip = np.exp(-((downwind_slope-0.055)/0.090)**2)
        injections[i] = np.clip((0.44-jacobian)*2, 0, 1) * crest_lip

    slope_range = float(np.quantile(np.abs(fields[..., :2]), 0.9998))
    height_range = float(np.quantile(np.abs(fields[..., 2]), 0.9998))
    rgba = np.empty((frames, n, n, 4), dtype=np.uint8)
    rgba[..., :3] = np.rint(255*np.clip(0.5 + 0.5*fields /
                             [slope_range, slope_range, height_range], 0, 1)).astype('u1')
    dt = period/frames
    foam = np.zeros((n, n))
    # Warm through two complete periods so the stored loop has no foam reset.
    for cycle in range(3):
        for i, injection in enumerate(injections):
            drift = advect_foam(foam, WIND_DIR * 2.4 * dt * n/length)
            foam = np.maximum(injection, drift*np.exp(-0.40*dt) - 0.033*dt)
            if cycle == 2:
                rgba[i, ..., 3] = np.rint(255*foam).astype('u1')
    (OUT / (name+'.rgba')).write_bytes(rgba.tobytes())
    return dict(size=n, frames=frames, period=period, tile=length*0.00165,
                slopeRange=round(slope_range, 6), heightRange=round(height_range*0.00165, 7))


def lake_boundary():
    raw = (MODEL/'part-02.glb').read_bytes()
    end = 20 + struct.unpack_from('<I', raw, 12)[0]
    doc = json.loads(raw[20:end])
    blob = memoryview(raw)[end+8:]
    primitive = next(p for mesh in doc['meshes'] for p in mesh['primitives']
                     if doc['materials'][p['material']]['name'] == 'ScenicMat_077')

    def accessor(index):
        a = doc['accessors'][index]
        v = doc['bufferViews'][a['bufferView']]['extensions']['EXT_meshopt_compression']
        start = v.get('byteOffset', 0)
        compressed = blob[start:start+v['byteLength']]
        count, stride = v['count'], v['byteStride']
        if a['type'] == 'SCALAR':
            # The wrapper allocates 32-bit storage even for a 16-bit result.
            buf = meshoptimizer.decode_index_buffer(count, stride, compressed).view(f'<u{stride}')
        else:
            buf = meshoptimizer.decode_vertex_buffer(count, stride, compressed)
        first = a.get('byteOffset', 0)//stride
        return buf[first:first+a['count']]

    xyz = accessor(primitive['attributes']['POSITION'])
    uv = accessor(primitive['attributes']['TEXCOORD_0'])
    triangles = accessor(primitive['indices']).reshape(-1, 3)
    edges = Counter(tuple(sorted((a, b))) for tri in triangles for a, b in zip(tri, np.roll(tri, -1)))
    boundary = np.array([edge for edge, count in edges.items() if count == 1])
    return xyz, uv, boundary


def bake_mesh():
    xyz, uv, boundary = lake_boundary()
    xz = xyz[:, ::2]
    mesh = triangle.triangulate(dict(vertices=xz, segments=boundary), 'pq25a0.000027')
    vertices = mesh['vertices']
    uv_map = np.linalg.lstsq(np.column_stack((xz, np.ones(len(xz)))), uv, rcond=None)[0]
    assert np.max(np.abs(np.column_stack((xz, np.ones(len(xz)))) @ uv_map - uv)) < 1e-5
    # Distance to the exact exported shoreline. Displacements taper to zero
    # over 12 mm of the model; the source outline stays pinned at all times.
    distance = np.full(len(vertices), np.inf)
    for a, b in xz[boundary]:
        edge = b-a
        along = np.clip(np.sum((vertices-a)*edge, axis=1)/np.dot(edge,edge), 0, 1)
        distance = np.minimum(distance, np.linalg.norm(vertices-a-along[:, None]*edge, axis=1))
    weight = np.clip(distance/0.012, 0, 1)
    normal = np.zeros((len(vertices), 3), dtype='<f4')
    normal[:, 1] = 1
    positions = np.column_stack((vertices[:, 0], np.full(len(vertices), xyz[0, 1]), vertices[:, 1])).astype('<f4')
    # A compact companion buffer for the original material. The source GLB
    # remains usable by other viewers. CCW in XZ has a downward Y normal.
    arrays = [positions, normal, (np.column_stack((vertices, np.ones(len(vertices)))) @ uv_map).astype('<f4'),
              (weight*weight*(3-2*weight)).astype('<f4'), mesh['triangles'][:, ::-1].astype('<u2').ravel()]
    assert len(vertices) < 65536
    (OUT/'shore-mesh.bin').write_bytes(b''.join(a.tobytes() for a in arrays))
    return dict(vertices=len(vertices), indices=len(arrays[-1]))


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    bands = dict(swell=bake_band('swell', 192, 432, 144, 18, (23, 108), 0.245, 3749),
                 chop=bake_band('chop', 128, 81, 96, 11, (3.6, 23), 0.12, 1021),
                 ripple=bake_band('ripple', 96, 22, 80, 6, (0.75, 3.6), 0.071, 4261))
    metadata = dict(**bands, foamSize=bake_foam_lace(), mesh=bake_mesh())
    (OUT/'storm.json').write_text(json.dumps(metadata, indent=2)+'\n')
    print(metadata)
