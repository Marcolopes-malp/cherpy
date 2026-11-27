#!/usr/bin/env python3
"""
Converts FarmAnimals_v1 binary FBX models into src/models_animals.js.
Extracts used vertices, triangulates polygons, preserves FBX per-corner
normals and LayerElementColor vertex colors, and normalizes scales
to match Vale Dourado / Cherpy character proportions.
"""

import json
import math
import os
import struct
import sys
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FBX_DIR = os.path.join(ROOT, 'Pacotes', 'FarmAnimals_v1')
OUT_PATH = os.path.join(ROOT, 'src', 'models_animals.js')

ANIMAL_SPECS = [
    ('chicken', 'ChickenBrown.fbx', 0.42),
    ('duck',    'DuckWhite.fbx',    0.38),
    ('pig',     'Pig.fbx',          0.54),
    ('sheep',   'SheepWhite.fbx',   0.68),
    ('cow',     'CowBlW.fbx',       0.94),
]


def parse_fbx_nodes(path):
    with open(path, 'rb') as f:
        data = f.read()
    if not data.startswith(b'Kaydara FBX Binary'):
        raise ValueError(f'Not a binary FBX: {path}')
    ver = struct.unpack('<I', data[23:27])[0]
    is_64 = ver >= 7500
    pos = 27

    def read_prop(p):
        t = chr(data[p])
        p += 1
        if t in ('Y', 'C', 'I', 'F', 'D', 'L'):
            fmt = {'Y': '<h', 'C': '<B', 'I': '<i', 'F': '<f', 'D': '<d', 'L': '<q'}[t]
            sz = struct.calcsize(fmt)
            return t, struct.unpack(fmt, data[p:p + sz])[0], p + sz
        if t in ('f', 'd', 'l', 'i', 'b'):
            arr_len, enc, comp_len = struct.unpack('<III', data[p:p + 12])
            p += 12
            raw = data[p:p + comp_len]
            p += comp_len
            if enc == 1:
                raw = zlib.decompress(raw)
            fmt_c = {'f': 'f', 'd': 'd', 'l': 'q', 'i': 'i', 'b': 'B'}[t]
            return t, struct.unpack('<' + str(arr_len) + fmt_c, raw), p
        if t in ('S', 'R'):
            slen = struct.unpack('<I', data[p:p + 4])[0]
            p += 4
            raw = data[p:p + slen]
            return t, raw.decode('utf-8', 'replace') if t == 'S' else raw, p + slen
        raise ValueError(f'Unsupported FBX property type: {t}')

    def read_node(p):
        if is_64:
            end_off, num_props, _, name_len = struct.unpack('<QQQB', data[p:p + 25])
            p += 25
        else:
            end_off, num_props, _, name_len = struct.unpack('<IIIB', data[p:p + 13])
            p += 13
        if end_off == 0:
            return None, p
        name = data[p:p + name_len].decode('utf-8', 'replace')
        p += name_len
        props = []
        for _ in range(num_props):
            t, v, p = read_prop(p)
            props.append((t, v))
        children = []
        while p < end_off:
            child, p = read_node(p)
            if child is None:
                break
            children.append(child)
        return {'name': name, 'props': props, 'children': children}, end_off

    nodes = []
    while pos < len(data) - 16:
        node, pos = read_node(pos)
        if node is None:
            break
        nodes.append(node)
    return nodes


def extract_animal(fbx_path, target_height):
    nodes = parse_fbx_nodes(fbx_path)
    objs = next(n for n in nodes if n['name'] == 'Objects')
    geom = next(c for c in objs['children'] if c['name'] == 'Geometry')

    verts = next(c['props'][0][1] for c in geom['children'] if c['name'] == 'Vertices')
    pvi = next(c['props'][0][1] for c in geom['children'] if c['name'] == 'PolygonVertexIndex')
    lenorm = next(c for c in geom['children'] if c['name'] == 'LayerElementNormal')
    norms = next(c['props'][0][1] for c in lenorm['children'] if c['name'] == 'Normals')
    lec = next(c for c in geom['children'] if c['name'] == 'LayerElementColor')
    cols = next(c['props'][0][1] for c in lec['children'] if c['name'] == 'Colors')
    cidx = next(c['props'][0][1] for c in lec['children'] if c['name'] == 'ColorIndex')

    used_v = sorted(set((idx if idx >= 0 else ~idx) for idx in pvi))
    used_pts = [(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]) for i in used_v]
    min_x = min(p[0] for p in used_pts)
    max_x = max(p[0] for p in used_pts)
    min_y = min(p[1] for p in used_pts)
    max_y = max(p[1] for p in used_pts)
    min_z = min(p[2] for p in used_pts)
    max_z = max(p[2] for p in used_pts)

    cx = (min_x + max_x) * 0.5
    cz = (min_z + max_z) * 0.5
    raw_h = max(1e-4, max_y - min_y)
    scale = target_height / raw_h

    # Deduplicate (pos, norm, col) corners for compact storage
    corner_map = {}
    out_v = []
    out_n = []
    out_c = []
    out_t = []

    def add_corner(vi, ci):
        px = round((verts[vi * 3] - cx) * scale, 4)
        py = round((verts[vi * 3 + 1] - min_y) * scale, 4)
        pz = round((verts[vi * 3 + 2] - cz) * scale, 4)

        nx = norms[ci * 3]
        ny = norms[ci * 3 + 1]
        nz = norms[ci * 3 + 2]
        nl = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
        nx = round(nx / nl, 3)
        ny = round(ny / nl, 3)
        nz = round(nz / nl, 3)

        col_i = cidx[ci]
        r = round(max(0.0, min(1.0, cols[col_i * 4])), 3)
        g = round(max(0.0, min(1.0, cols[col_i * 4 + 1])), 3)
        b = round(max(0.0, min(1.0, cols[col_i * 4 + 2])), 3)

        key = (px, py, pz, nx, ny, nz, r, g, b)
        idx = corner_map.get(key)
        if idx is None:
            idx = len(out_v) // 3
            corner_map[key] = idx
            out_v.extend((px, py, pz))
            out_n.extend((nx, ny, nz))
            out_c.extend((r, g, b))
        return idx

    poly = []
    for corner_i, raw_i in enumerate(pvi):
        vi = raw_i if raw_i >= 0 else ~raw_i
        poly.append(add_corner(vi, corner_i))
        if raw_i < 0:
            for k in range(1, len(poly) - 1):
                out_t.extend((poly[0], poly[k], poly[k + 1]))
            poly = []

    return {
        'size': [
            round((max_x - min_x) * scale, 3),
            round(target_height, 3),
            round((max_z - min_z) * scale, 3),
        ],
        'v': out_v,
        'n': out_n,
        'c': out_c,
        't': out_t,
    }


def build_all():
    if not os.path.isdir(FBX_DIR):
        print(f'FBX directory not found: {FBX_DIR}', file=sys.stderr)
        sys.exit(1)

    animals = {}
    for species, fname, target_h in ANIMAL_SPECS:
        fpath = os.path.join(FBX_DIR, fname)
        animals[species] = extract_animal(fpath, target_h)

    js = (
        '// Generated from Pacotes/FarmAnimals_v1/*.fbx via scripts/build_animal_models.py\n'
        '(function (root) {\n'
        '  \'use strict\';\n'
        '  const ANIMAL_MODELS = ' + json.dumps(animals, separators=(',', ':')) + ';\n'
        '  if (typeof module !== \'undefined\' && module.exports) {\n'
        '    module.exports = ANIMAL_MODELS;\n'
        '  } else {\n'
        '    root.ValeDourado = root.ValeDourado || {};\n'
        '    root.ValeDourado.ANIMAL_MODELS = ANIMAL_MODELS;\n'
        '  }\n'
        '})(typeof window !== \'undefined\' ? window : globalThis);\n'
    )

    with open(OUT_PATH, 'w', encoding='utf-8') as f:
        f.write(js)

    size_kb = os.path.getsize(OUT_PATH) / 1024.0
    print(f'Generated {OUT_PATH} ({size_kb:.1f} KB, {len(animals)} animals)')
    for k, a in animals.items():
        print(f'  {k:8s} size={a["size"]} verts={len(a["v"]) // 3} tris={len(a["t"]) // 3}')


if __name__ == '__main__':
    build_all()

