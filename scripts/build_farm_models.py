#!/usr/bin/env python3
"""
Converts Quaternius Farm Buildings (.obj + .mtl) into src/models_farm.js.
Produces compact indexed vertex arrays + material-grouped triangle indices
ready for MeshBuilder in src/renderer3d.js without external runtime dependencies.
"""

import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OBJ_DIR = os.path.join(ROOT, 'Pacotes', 'Farm Buildings by Quaternius', 'OBJ')
OUT_PATH = os.path.join(ROOT, 'src', 'models_farm.js')

MODELS = [
    'Barn',
    'BigBarn',
    'SmallBarn',
    'OpenBarn',
    'ChickenCoop',
    'Silo',
    'Silo_House',
    'TowerWindmill',
    'Windmill',
    'WaterTower',
    'Well',
    'Fence',
    'Fence2',
]


def kd_to_cozy_srgb(kd, mat_name):
    lift = 1.12 if mat_name in ('White', 'Grey') else (1.20 if mat_name == 'RoofBlack' else 1.16)
    return [round(min(0.95, (max(0.0, c) ** (1.0 / 2.2)) * lift), 3) for c in kd]


def parse_mtl(path):
    mats = {}
    cur = None
    with open(path, 'r', encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if line.startswith('newmtl '):
                cur = line.split(None, 1)[1]
                mats[cur] = [0.8, 0.8, 0.8]
            elif line.startswith('Kd ') and cur:
                parts = line.split()[1:4]
                mats[cur] = kd_to_cozy_srgb([float(p) for p in parts], cur)
    return mats


def parse_obj(path):
    raw_verts = []
    cur_obj = 'body'
    cur_mat = 'White'
    groups = {'body': {}, 'blades': {}}

    with open(path, 'r', encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            if line.startswith('v '):
                parts = line.split()
                raw_verts.append((float(parts[1]), float(parts[2]), float(parts[3])))
            elif line.startswith('o ') or line.startswith('g '):
                name = line.split(None, 1)[1]
                cur_obj = 'blades' if 'Blades' in name else 'body'
            elif line.startswith('usemtl '):
                cur_mat = line.split(None, 1)[1]
            elif line.startswith('f '):
                tokens = line.split()[1:]
                idxs = []
                for tok in tokens:
                    vi = int(tok.split('/')[0])
                    if vi < 0:
                        vi = len(raw_verts) + vi
                    else:
                        vi -= 1
                    idxs.append(vi)
                bucket = groups[cur_obj].setdefault(cur_mat, [])
                for k in range(1, len(idxs) - 1):
                    bucket.extend((idxs[0], idxs[k], idxs[k + 1]))

    return raw_verts, groups


def compact_part(verts, mat_faces, origin):
    ox, oy, oz = origin
    remap = {}
    out_v = []
    out_mats = {}
    for mat_name, tri_indices in mat_faces.items():
        if not tri_indices:
            continue
        remapped = []
        for old_i in tri_indices:
            new_i = remap.get(old_i)
            if new_i is None:
                new_i = len(out_v) // 3
                remap[old_i] = new_i
                x, y, z = verts[old_i]
                out_v.extend((round(x - ox, 3), round(y - oy, 3), round(z - oz, 3)))
            remapped.append(new_i)
        out_mats[mat_name] = remapped
    return {'v': out_v, 'mats': out_mats}


def build_all():
    if not os.path.isdir(OBJ_DIR):
        print(f'OBJ directory not found: {OBJ_DIR}', file=sys.stderr)
        sys.exit(1)

    palette = {}
    models_out = {}

    for name in MODELS:
        obj_path = os.path.join(OBJ_DIR, f'{name}.obj')
        mtl_path = os.path.join(OBJ_DIR, f'{name}.mtl')
        mats = parse_mtl(mtl_path)
        for m_name, m_col in mats.items():
            palette.setdefault(m_name, m_col)

        raw_verts, groups = parse_obj(obj_path)
        min_y = min(v[1] for v in raw_verts)
        base_vs = [v for v in raw_verts if v[1] <= min_y + 1.5]
        cx = (min(v[0] for v in base_vs) + max(v[0] for v in base_vs)) * 0.5
        cz = (min(v[2] for v in base_vs) + max(v[2] for v in base_vs)) * 0.5

        body_part = compact_part(raw_verts, groups['body'], (cx, min_y, cz))
        b_xs = body_part['v'][0::3]
        b_ys = body_part['v'][1::3]
        b_zs = body_part['v'][2::3]
        all_v = raw_verts
        full_xs = [v[0] - cx for v in all_v]
        full_ys = [v[1] - min_y for v in all_v]
        full_zs = [v[2] - cz for v in all_v]

        entry = {
            'size': [
                round(max(full_xs) - min(full_xs), 3),
                round(max(full_ys) - min(full_ys), 3),
                round(max(full_zs) - min(full_zs), 3),
            ],
            'baseSize': [
                round(max(b_xs) - min(b_xs), 3),
                round(max(b_ys) - min(b_ys), 3),
                round(max(b_zs) - min(b_zs), 3),
            ],
            'parts': {
                'body': body_part,
            },
        }

        if any(groups['blades'].values()):
            blade_v_idxs = set()
            for idxs in groups['blades'].values():
                blade_v_idxs.update(idxs)
            bvs = [raw_verts[i] for i in blade_v_idxs]
            bcx = (min(v[0] for v in bvs) + max(v[0] for v in bvs)) * 0.5
            bcy = (min(v[1] for v in bvs) + max(v[1] for v in bvs)) * 0.5
            near = [v for v in bvs if math.hypot(v[0] - bcx, v[1] - bcy) < 0.6]
            hx = (min(v[0] for v in near) + max(v[0] for v in near)) * 0.5
            hy = (min(v[1] for v in near) + max(v[1] for v in near)) * 0.5
            hz = (min(v[2] for v in near) + max(v[2] for v in near)) * 0.5
            entry['bladePivot'] = [round(hx - cx, 3), round(hy - min_y, 3), round(hz - cz, 3)]
            entry['parts']['blades'] = compact_part(raw_verts, groups['blades'], (hx, hy, hz))

        models_out[name] = entry

    payload = {
        'palette': palette,
        'models': models_out,
    }

    js = (
        '// Generated from Pacotes/Farm Buildings by Quaternius (OBJ + MTL) via scripts/build_farm_models.py\n'
        '(function (root) {\n'
        '  \'use strict\';\n'
        '  const FARM_MODELS = ' + json.dumps(payload, separators=(',', ':')) + ';\n'
        '  if (typeof module !== \'undefined\' && module.exports) {\n'
        '    module.exports = FARM_MODELS;\n'
        '  } else {\n'
        '    root.ValeDourado = root.ValeDourado || {};\n'
        '    root.ValeDourado.FARM_MODELS = FARM_MODELS;\n'
        '  }\n'
        '})(typeof window !== \'undefined\' ? window : globalThis);\n'
    )

    with open(OUT_PATH, 'w', encoding='utf-8') as f:
        f.write(js)

    size_kb = os.path.getsize(OUT_PATH) / 1024.0
    print(f'Generated {OUT_PATH} ({size_kb:.1f} KB, {len(models_out)} models)')


if __name__ == '__main__':
    build_all()

