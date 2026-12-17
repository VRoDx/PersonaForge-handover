#!/usr/bin/env python3
"""Face-level software render of a Java pack model in the head slot, overlaid on a QA screenshot.

Reuses sim-head.py's documented head-slot transform (engine RESEARCH_REPORT):
  v      = Rxyz(display.rotation) * (display.scale * (p - 8)) + display.translation   (model units)
  player = (0, 28, 0) + 0.625 * v     (player px, neck pivot at 24)
  model -Z = player front, +X = player right
Then projects onto the QA camera and paints faces with a painter's algorithm + textures.
"""
import json, math, sys, zipfile
import numpy as np
from PIL import Image

sys.path.insert(0, '/home/z/my-project/scripts')
from sim_head import elem_corners, model_to_player, project, VIEWS  # noqa

PACK = '/tmp/pfpack/Oraxen/pack'
TEXROOT = f'{PACK}/textures'

FACE_QUADS = {
    'north': [(1,1,0),(0,1,0),(0,0,0),(1,0,0)],
    'south': [(0,1,1),(1,1,1),(1,0,1),(0,0,1)],
    'west':  [(0,1,1),(0,1,0),(0,0,0),(0,0,1)],
    'east':  [(1,1,0),(1,1,1),(1,0,1),(1,0,0)],
    'up':    [(0,1,1),(1,1,1),(1,1,0),(0,1,0)],
    'down':  [(0,0,0),(1,0,0),(1,0,1),(0,0,1)],
}
# UV corner fractions matching sim/pfrender FACE_UV_CORNERS
UV_CORNERS = {
    'north': [(1,0),(0,0),(0,1),(1,1)],
    'south': [(0,0),(1,0),(1,1),(0,1)],
    'east':  [(0,1),(1,1),(1,0),(0,0)],
    'west':  [(1,1),(0,1),(0,0),(1,0)],
    'up':    [(1,1),(0,1),(0,0),(1,0)],
    'down':  [(0,1),(1,1),(1,0),(0,0)],
}

def load_texture(rel):
    p = f'{TEXROOT}/{rel}.png'
    return Image.open(p).convert('RGBA')

def render(cid, view, out, size=1280):
    m = json.load(open(f'{PACK}/models/persona/{cid}.json'))
    hd = m.get('display', {}).get('head', {})
    t, r, s = hd.get('translation',[0,0,0]), hd.get('rotation'), hd.get('scale',[1,1,1])
    texw, texh = m.get('texture_size', [64,64])
    texcache = {}
    faces = []
    for e in m.get('elements', []):
        frm, to = np.array(e['from'],float), np.array(e['to'],float)
        for fname, face in e.get('faces', {}).items():
            rel = m['textures'].get(face['texture'].lstrip('#'))
            if rel is None: continue
            if rel not in texcache: texcache[rel] = load_texture(rel)
            tex = texcache[rel]
            th, tw = tex.height, tex.width
            # animated vertical strip: frame 0 only
            if th > tw and th % tw == 0:
                fh = tw
                tex0 = tex.crop((0,0,tw,fh))
            else:
                fh, tw = tex.height, tex.width
                tex0 = tex
            u1,v1,u2,v2 = face['uv']
            U1,V1,U2,V2 = u1/16*tw, v1/16*tw*fh/tw if False else v1/16*tw, u2/16*tw, v2/16*tw
            quad = []
            for fx,fy,fz in FACE_QUADS[fname]:
                p = np.array([frm[0]+(to[0]-frm[0])*fx, frm[1]+(to[1]-frm[1])*fy, frm[2]+(to[2]-frm[2])*fz])
                quad.append(p)
            quad = np.array(quad)
            # element rotation
            rot = e.get('rotation')
            if rot:
                from sim_head import rot_zyx
                R = rot_zyx(rot.get('x',0), rot.get('y',0), rot.get('z',0))
                o = np.array(rot['origin'],float)
                quad = np.array([R @ (p - o) + o for p in quad])
            # uv corners: model quad order [TL,TR,BR,BL] per FACE_QUADS; uv corners per UV_CORNERS
            uvq = []
            for fu,fv in UV_CORNERS[fname]:
                uvq.append((U1+(U2-U1)*fu, V1+(V2-V1)*fv))
            # to player space
            pp = model_to_player(quad, t, r, s)
            faces.append((pp, uvq, tex0, fname))
    # project
    W,H = size, int(size*720/1280)
    H = 720
    img = Image.new('RGBA',(W,H),(0,0,0,0))
    # painter sort by mean camera-space depth (far first). project returns f (depth along fwd)
    allpts = np.concatenate([f[0] for f in faces])
    # depth via project on all
    items = []
    for pp, uvq, tex, fname in faces:
        sp, dep = project(pp, view)
        items.append((float(np.mean(dep)), sp, uvq, tex))
    items.sort(key=lambda x: x[0])
    # draw via PIL polygon+texture: approximate affine per face using Image.transform
    for dep, sp, uvq, tex in items:
        dst = [(sp[0][0],sp[0][1]),(sp[1][0],sp[1][1]),(sp[2][0],sp[2][1])]
        src = [(uvq[0][0],uvq[0][1]),(uvq[1][0],uvq[1][1]),(uvq[2][0],uvq[2][1])]
        A = []
        for i in range(3):
            A.append([dst[i][0],dst[i][1],1,0,0,0])
        for i in range(3):
            A.append([0,0,0,dst[i][0],dst[i][1],1])
        b = np.array([src[0][0],src[1][0],src[2][0],src[0][1],src[1][1],src[2][1]],float)
        try:
            co = np.linalg.solve(np.array(A,float), b)
        except Exception:
            continue
        mapped = tex.transform((W,H), Image.AFFINE, (co[0],co[1],co[2],co[3],co[4],co[5]), resample=Image.BILINEAR)
        # mask polygon
        mask = Image.new('L',(W,H),0)
        from PIL import ImageDraw
        md = ImageDraw.Draw(mask)
        md.polygon([tuple(p) for p in sp], fill=255)
        img.paste(mapped, (0,0), mask)
    img.save(out)
    print('saved', out, 'faces:', len(faces))

if __name__ == '__main__':
    cid = sys.argv[1]
    view = sys.argv[2]
    out = sys.argv[3] if len(sys.argv)>3 else f'/tmp/render/facesim_{cid}_{view}.png'
    render(cid, view, out)
