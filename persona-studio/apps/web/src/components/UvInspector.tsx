import { useEffect, useMemo, useRef, useState } from 'react';
import type { Detail, FaceName, IrModel } from '../api/types';

const FACE_COLOR: Record<FaceName, string> = {
  north: '#ff6b6b', south: '#ffa94d', east: '#ffe066', west: '#69db7c', up: '#4dabf7', down: '#da77f2',
};

interface Rect { cubeId: string; face: FaceName; x0: number; y0: number; x1: number; y1: number }

export function UvInspector({ detail, model, frame, selectedCube, onSelectCube }: {
  detail: Detail; model: IrModel; frame: number; selectedCube: string | null; onSelectCube: (id: string | null) => void;
}) {
  const used = useMemo(() => [...new Set(model.bones.flatMap((b) => b.cubes.flatMap((c) => Object.values(c.faces).map((f) => f!.texture))))], [model]);
  const [texId, setTexId] = useState(used[0] ?? model.textureId);
  useEffect(() => { if (!used.includes(texId) && used.length) setTexId(used[0]); }, [used, texId]);
  const info = detail.textures.find((t) => t.id === texId);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [showAll, setShowAll] = useState(true);

  useEffect(() => {
    setImg(null);
    if (!info) return;
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = info.url;
  }, [info?.url]); // eslint-disable-line react-hooks/exhaustive-deps

  const rects = useMemo(() => {
    const out: Rect[] = [];
    for (const b of model.bones) for (const c of b.cubes) for (const [face, f] of Object.entries(c.faces)) {
      if (!f || f.texture !== texId) continue;
      const [u1, v1, u2, v2] = f.uv;
      out.push({ cubeId: c.id, face: face as FaceName, x0: Math.min(u1, u2), x1: Math.max(u1, u2), y0: Math.min(v1, v2), y1: Math.max(v1, v2) });
    }
    return out;
  }, [model, texId]);

  const fw = info?.frameWidth ?? model.textureWidth;
  const fh = info?.frameHeight ?? model.textureHeight;
  const scale = Math.max(1, Math.min(320 / fw, 320 / fh));
  const W = Math.round(fw * scale);
  const H = Math.round(fh * scale);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    if (img && info) {
      const cols = Math.max(1, info.layout.columns || 1);
      const f = ((frame % info.frameCount) + info.frameCount) % info.frameCount;
      ctx.drawImage(img, (f % cols) * fw, Math.floor(f / cols) * fh, fw, fh, 0, 0, W, H);
    }
    for (const r of rects) {
      const sel = r.cubeId === selectedCube;
      if (!sel && !showAll) continue;
      ctx.strokeStyle = FACE_COLOR[r.face];
      ctx.globalAlpha = sel ? 1 : selectedCube ? 0.25 : 0.7;
      ctx.lineWidth = sel ? 2 : 1;
      if (sel) { ctx.fillStyle = `${FACE_COLOR[r.face]}44`; ctx.fillRect(r.x0 * scale, r.y0 * scale, (r.x1 - r.x0) * scale, (r.y1 - r.y0) * scale); }
      ctx.strokeRect(r.x0 * scale + 0.5, r.y0 * scale + 0.5, Math.max(1, (r.x1 - r.x0) * scale - 1), Math.max(1, (r.y1 - r.y0) * scale - 1));
    }
    ctx.globalAlpha = 1;
  }, [img, rects, selectedCube, showAll, frame, W, H, scale, fw, fh, info]);

  function click(e: React.MouseEvent<HTMLCanvasElement>) {
    const b = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - b.left) / b.width) * fw;
    const y = ((e.clientY - b.top) / b.height) * fh;
    const hits = rects.filter((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1).sort((a, c) => (a.x1 - a.x0) * (a.y1 - a.y0) - (c.x1 - c.x0) * (c.y1 - c.y0));
    onSelectCube(hits[0] && hits[0].cubeId !== selectedCube ? hits[0].cubeId : null);
  }

  if (!info) return <div className="muted">Texture “{texId}” is not available.</div>;
  return (
    <div className="col">
      <div className="row">
        {used.length > 1 && <select aria-label="Texture" value={texId} onChange={(e) => setTexId(e.target.value)}>{used.map((u) => <option key={u}>{u}</option>)}</select>}
        <span className="mono dim">{fw}×{fh} · {rects.length} faces</span>
        <label className="check"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />All faces</label>
      </div>
      <div className="checker" style={{ width: W, aspectRatio: `${W} / ${H}`, maxWidth: '100%', borderRadius: 8, overflow: 'hidden' }}>
        <canvas ref={canvas} width={W} height={H} onClick={click} style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair', imageRendering: 'pixelated' }} data-testid="uv-canvas" />
      </div>
      <div className="row" style={{ gap: 6 }}>
        {(Object.keys(FACE_COLOR) as FaceName[]).map((f) => <span key={f} className="mono" style={{ color: FACE_COLOR[f], fontSize: 11 }}>■ {f}</span>)}
      </div>
    </div>
  );
}
