#!/usr/bin/env python3
"""PersonaForge QA — compare generated pack model vs source persona geometry bones."""
import json
import sys
import zipfile
import glob

COSMETIC = sys.argv[1] if len(sys.argv) > 1 else 'arrow_head_hat'
TITLE = ' '.join(w.capitalize() for w in COSMETIC.replace('persona_', '').split('_'))

pack = zipfile.ZipFile('/home/z/my-project/mc-test/server/plugins/Oraxen/pack/pack.zip')
m = json.loads(pack.read(f'assets/minecraft/models/persona/{COSMETIC}.json'))
print(f'PACK MODEL {COSMETIC}.json: elements={len(m.get("elements", []))}')
for e in m.get('elements', []):
    print(f"  elem from={e['from']} to={e['to']}")
if 'display' in m:
    for k in m['display']:
        print(f"  display: {k}")

src_zip = glob.glob(f'/home/z/my-project/work/references/{TITLE}/*.zip')
print(f'\nSOURCE ZIP: {src_zip}')
if src_zip:
    zs = zipfile.ZipFile(src_zip[0])
    print('files:', [n for n in zs.namelist() if n.endswith('.json')])
    for n in zs.namelist():
        if not n.endswith('.json'):
            continue
        try:
            d = json.loads(zs.read(n))
        except Exception as ex:
            print(n, 'unparseable', ex)
            continue
        if isinstance(d, list):
            d = {'minecraft:geometry': d}
        geos = d.get('minecraft:geometry')
        if not geos:
            continue
        for g in geos:
            desc = g['description']
            bones = g.get('bones', [])
            print(f"\ngeometries {desc.get('identifier')} tex={desc.get('texture_width')}x{desc.get('texture_height')} bones={len(bones)}")
            for b in bones:
                cubes = b.get('cubes', [])
                sizes = [tuple(c.get('size', [])) for c in cubes][:4]
                print(f"  bone {b['name']}: pivot={b.get('pivot')} cubes={len(cubes)} sizes={sizes}")
