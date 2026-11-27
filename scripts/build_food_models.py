#!/usr/bin/env python3
"""
Converts selected Kenney Food Kit (.glb + Textures/colormap.png) models into src/models_food.js.

Kenney models are UV-mapped onto a flat-swatch palette texture, so each vertex color is baked by
sampling colormap.png at its UV (nearest). Output per model: positions, normals, a palette index
per vertex and triangle indices, all ready for MeshBuilder in src/renderer3d.js. Zero dependencies
(includes a tiny PNG decoder and GLB reader).
"""

import json
import math
import os
import struct
import sys
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GLB_DIR = os.path.join(ROOT, 'Pacotes', 'kenney_food-kit', 'Models', 'GLB format')
OUT_PATH = os.path.join(ROOT, 'src', 'models_food.js')

# Only the models the game actually uses (keeps the generated module small)
MODELS = [
    # Colheitas e coletas
    'pumpkin', 'corn', 'strawberry', 'watermelon', 'radish', 'beet', 'cherries', 'grapes',
    'mushroom', 'apple', 'carrot', 'cabbage',
    # Peixe e pratos cozinhados
    'fish', 'cup-coffee', 'pie', 'mincemeat-pie', 'bowl-soup', 'bowl-broth', 'loaf', 'loaf-round', 'plate',
    # Utensílios e despensa (casa da fazenda e armazém)
    'pot-stew', 'frying-pan', 'cutting-board', 'knife-block', 'barrel', 'bag', 'honey', 'cheese',
    # Rancho: ovos, leite e pratos com ovo/leite
    'egg', 'egg-cooked', 'carton', 'pancakes', 'pudding', 'cake', 'bag-flat',
]


# ---------------------------------------------------------------- PNG (8-bit, não entrelaçado)
def decode_png(path):
    data = open(path, 'rb').read()
    if data[:8] != b'\x89PNG\r\n\x1a\n':
        raise ValueError('not a PNG: ' + path)
    pos = 8
    width = height = None
    color_type = bit_depth = interlace = None
    palette = []
    idat = b''
    while pos < len(data):
        length, = struct.unpack('>I', data[pos:pos + 4])
        ctype = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        if ctype == b'IHDR':
            width, height, bit_depth, color_type, _, _, interlace = struct.unpack('>IIBBBBB', chunk)
        elif ctype == b'PLTE':
            palette = [tuple(chunk[i:i + 3]) for i in range(0, len(chunk), 3)]
        elif ctype == b'IDAT':
            idat += chunk
        elif ctype == b'IEND':
            break
    if bit_depth != 8 or interlace != 0 or color_type not in (2, 3, 6):
        raise ValueError(f'unsupported PNG (depth={bit_depth}, type={color_type}, interlace={interlace})')

    bpp = {2: 3, 3: 1, 6: 4}[color_type]
    stride = width * bpp
    raw = zlib.decompress(idat)
    rows = []
    prev = bytearray(stride)
    p = 0
    for _ in range(height):
        ftype = raw[p]
        line = bytearray(raw[p + 1:p + 1 + stride])
        p += 1 + stride
        for i in range(stride):
            a = line[i - bpp] if i >= bpp else 0
            b = prev[i]
            c = prev[i - bpp] if i >= bpp else 0
            if ftype == 1:
                line[i] = (line[i] + a) & 0xFF
            elif ftype == 2:
                line[i] = (line[i] + b) & 0xFF
            elif ftype == 3:
                line[i] = (line[i] + ((a + b) >> 1)) & 0xFF
            elif ftype == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pred = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pred) & 0xFF
        rows.append(line)
        prev = line

    def pixel(x, y):
        row = rows[y]
        if color_type == 3:
            return palette[row[x]]
        o = x * bpp
        return (row[o], row[o + 1], row[o + 2])

    return width, height, pixel


# ---------------------------------------------------------------- GLB
COMP_FMT = {5120: 'b', 5121: 'B', 5122: 'h', 5123: 'H', 5125: 'I', 5126: 'f'}
TYPE_N = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def read_glb(path):
    data = open(path, 'rb').read()
    magic, _, _ = struct.unpack('<III', data[:12])
    if magic != 0x46546C67:
        raise ValueError('not a GLB: ' + path)
    pos = 12
    gltf = None
    binary = b''
    while pos < len(data):
        clen, ctype = struct.unpack('<II', data[pos:pos + 8])
        chunk = data[pos + 8:pos + 8 + clen]
        pos += 8 + clen
        if ctype == 0x4E4F534A:
            gltf = json.loads(chunk)
        elif ctype == 0x004E4942:
            binary = chunk
    return gltf, binary


def read_accessor(gltf, binary, idx):
    acc = gltf['accessors'][idx]
    view = gltf['bufferViews'][acc['bufferView']]
    fmt = COMP_FMT[acc['componentType']]
    n = TYPE_N[acc['type']]
    csize = struct.calcsize('<' + fmt)
    stride = view.get('byteStride') or csize * n
    base = view.get('byteOffset', 0) + acc.get('byteOffset', 0)
    out = []
    for i in range(acc['count']):
        o = base + i * stride
        vals = struct.unpack('<' + fmt * n, binary[o:o + csize * n])
        out.append(vals if n > 1 else vals[0])
    return out


def mat_mul(a, b):
    return [[sum(a[r][k] * b[k][c] for k in range(4)) for c in range(4)] for r in range(4)]


def node_matrix(node):
    if 'matrix' in node:
        m = node['matrix']  # column-major
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    tx, ty, tz = node.get('translation', [0, 0, 0])
    qx, qy, qz, qw = node.get('rotation', [0, 0, 0, 1])
    sx, sy, sz = node.get('scale', [1, 1, 1])
    r = [
        [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
        [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
        [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)],
    ]
    return [
        [r[0][0] * sx, r[0][1] * sy, r[0][2] * sz, tx],
        [r[1][0] * sx, r[1][1] * sy, r[1][2] * sz, ty],
        [r[2][0] * sx, r[2][1] * sy, r[2][2] * sz, tz],
        [0, 0, 0, 1],
    ]


def apply_point(m, p):
    return tuple(m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3] for r in range(3))


def apply_dir(m, d):
    v = [m[r][0] * d[0] + m[r][1] * d[1] + m[r][2] * d[2] for r in range(3)]
    ln = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) or 1.0
    return (v[0] / ln, v[1] / ln, v[2] / ln)


def extract_model(path, sample, palette, palette_index):
    gltf, binary = read_glb(path)
    scene = gltf['scenes'][gltf.get('scene', 0)]
    out_v, out_n, out_c, out_t = [], [], [], []
    corner_map = {}

    def add_corner(p, n, col):
        pk = (round(p[0], 3), round(p[1], 3), round(p[2], 3))
        nk = (round(n[0], 2), round(n[1], 2), round(n[2], 2))
        ci = palette_index.get(col)
        if ci is None:
            ci = len(palette)
            palette.append(col)
            palette_index[col] = ci
        key = pk + nk + (ci,)
        idx = corner_map.get(key)
        if idx is None:
            idx = len(out_v) // 3
            corner_map[key] = idx
            out_v.extend(pk)
            out_n.extend(nk)
            out_c.append(ci)
        return idx

    def visit(node_idx, parent):
        node = gltf['nodes'][node_idx]
        m = mat_mul(parent, node_matrix(node))
        if 'mesh' in node:
            for prim in gltf['meshes'][node['mesh']]['primitives']:
                if prim.get('mode', 4) != 4:
                    continue
                attrs = prim['attributes']
                pos = read_accessor(gltf, binary, attrs['POSITION'])
                nor = read_accessor(gltf, binary, attrs['NORMAL']) if 'NORMAL' in attrs else None
                uvs = read_accessor(gltf, binary, attrs['TEXCOORD_0']) if 'TEXCOORD_0' in attrs else None
                idxs = read_accessor(gltf, binary, prim['indices']) if 'indices' in prim else list(range(len(pos)))
                remap = {}
                for k in range(0, len(idxs) - 2, 3):
                    tri = []
                    for vi in idxs[k:k + 3]:
                        if vi not in remap:
                            p = apply_point(m, pos[vi])
                            n = apply_dir(m, nor[vi]) if nor else (0.0, 1.0, 0.0)
                            col = sample(uvs[vi]) if uvs else (204, 204, 204)
                            remap[vi] = add_corner(p, n, col)
                        tri.append(remap[vi])
                    out_t.extend(tri)
        for child in node.get('children', []):
            visit(child, m)

    identity = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
    for root_idx in scene['nodes']:
        visit(root_idx, identity)

    xs, ys, zs = out_v[0::3], out_v[1::3], out_v[2::3]
    return {
        'min': [round(min(xs), 3), round(min(ys), 3), round(min(zs), 3)],
        'max': [round(max(xs), 3), round(max(ys), 3), round(max(zs), 3)],
        'v': out_v,
        'n': out_n,
        'c': out_c,
        't': out_t,
    }


def build_all():
    if not os.path.isdir(GLB_DIR):
        print(f'GLB directory not found: {GLB_DIR}', file=sys.stderr)
        sys.exit(1)

    width, height, pixel = decode_png(os.path.join(GLB_DIR, 'Textures', 'colormap.png'))

    def sample(uv):
        u, v = uv
        x = min(width - 1, max(0, int(math.floor((u % 1.0) * width))))
        y = min(height - 1, max(0, int(math.floor((v % 1.0) * height))))
        return pixel(x, y)

    palette, palette_index = [], {}
    models = {}
    for name in MODELS:
        models[name] = extract_model(os.path.join(GLB_DIR, f'{name}.glb'), sample, palette, palette_index)

    payload = {
        'palette': [[round(c / 255.0, 3) for c in col] for col in palette],
        'models': models,
    }
    js = (
        '// Generated from Pacotes/kenney_food-kit (GLB + colormap.png, CC0 by Kenney) via scripts/build_food_models.py\n'
        '(function (root) {\n'
        '  \'use strict\';\n'
        '  const FOOD_MODELS = ' + json.dumps(payload, separators=(',', ':')) + ';\n'
        '  if (typeof module !== \'undefined\' && module.exports) {\n'
        '    module.exports = FOOD_MODELS;\n'
        '  } else {\n'
        '    root.ValeDourado = root.ValeDourado || {};\n'
        '    root.ValeDourado.FOOD_MODELS = FOOD_MODELS;\n'
        '  }\n'
        '})(typeof window !== \'undefined\' ? window : globalThis);\n'
    )
    with open(OUT_PATH, 'w', encoding='utf-8') as f:
        f.write(js)

    size_kb = os.path.getsize(OUT_PATH) / 1024.0
    print(f'Generated {OUT_PATH} ({size_kb:.1f} KB, {len(models)} models, {len(palette)} palette colors)')
    for k, m in models.items():
        size = [round(m['max'][i] - m['min'][i], 3) for i in range(3)]
        print(f'  {k:14s} size={size} verts={len(m["v"]) // 3} tris={len(m["t"]) // 3}')


if __name__ == '__main__':
    build_all()
