import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, errMsg } from '../api/client';
import type { Detail, IrCube, JavaPreview, Vec3 } from '../api/types';
import { BoneTree, modelStats } from '../components/BoneTree';
import { CosmeticSelect, CosmeticTool, invalidateDetail, useAsync, useProject } from '../components/hooks';
import { UvInspector } from '../components/UvInspector';
import { ViewportHost } from '../components/ViewportHost';
import { useToast } from '../components/toast';
import { DiagList, EmptyState, ErrorBox, Icon, Loading, Num, PageHead, Seg } from '../components/ui';
import type { CameraPreset, Viewport } from '../three/viewport';

export const MC_VERSIONS = ['1.21.4', '1.21.6', '1.21.11'];
type Tab = 'bones' | 'attach' | 'java' | 'uv';

export function EditorPage() {
  return <CosmeticTool tool="editor" prefer={(s) => s.models > 0}>{(d) => <Editor d={d} />}</CosmeticTool>;
}

const WEAR_LABEL: Record<JavaPreview['wearMode'], string> = {
  head_slot: 'Head slot (wearable — back pieces sit behind the torso)',
  limb_slot: 'Armour slot (wearable — shirt on chest, trousers on legs, boots on feet)',
  not_wearable: 'Not wearable', emote: 'Emote',
};

export function JavaSummary({ pid, cid, mc }: { pid: string; cid: string; mc: string }) {
  const { data, error, loading } = useAsync(() => api.java(pid, cid, mc), [pid, cid, mc]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return <JavaView j={data} stale={loading} />;
}

export function JavaView({ j, stale }: { j: JavaPreview; stale?: boolean }) {
  const stats = j.wearable?.stats ?? j.display?.stats;
  const diags = [...j.diagnostics, ...(j.wearable?.diagnostics ?? []), ...(j.display?.diagnostics ?? [])];
  return (
    <div className="col" style={{ opacity: stale ? 0.6 : 1 }} data-testid="java-summary">
      <table className="kv"><tbody>
        <tr><td>Minecraft</td><td className="mono">{j.mcVersion}</td></tr>
        <tr><td>Wear mode</td><td><span className={`badge ${j.wearMode === 'not_wearable' ? 'warn' : 'ok'}`} data-testid="wear-mode">{j.wearMode}</span> <span className="muted">{WEAR_LABEL[j.wearMode]}</span></td></tr>
        <tr><td>Rotation mode</td><td className="mono">{j.rotationMode}</td></tr>
        <tr><td>Unworn parts</td><td>{j.unwornParts.length ? j.unwornParts.map((p) => <span key={p} className="badge warn" style={{ marginRight: 4 }}>{p}</span>) : <span className="dim">none</span>}</td></tr>
        {j.display && !j.wearable && <tr><td>Model kind</td><td>{j.wearMode === 'limb_slot' ? 'armour layer + 3D display model' : 'display item (no wearable model)'}</td></tr>}
        {j.equipment && <tr><td>Armour slot</td><td><span className="badge ok">{j.equipment.slot}</span> <span className="muted">equippable asset {j.equipment.assetId}{j.equipment.animated ? ` · animated source (${j.equipment.frameCount} frames, worn layer shows frame 0)` : ''}</span></td></tr>}
        {j.emote && <tr><td>Emote frames</td><td className="mono">{j.emote.frameCount}</td></tr>}
      </tbody></table>
      {stats && (
        <table className="kv" data-testid="java-stats"><tbody>
          <tr><td>Elements</td><td className="mono">{stats.elements}</td></tr>
          <tr><td>Exact rotations</td><td className="mono">{stats.exactRotations}</td></tr>
          <tr><td>Approximated rotations</td><td className="mono" style={{ color: stats.approximatedRotations ? 'var(--color-warning)' : undefined }}>{stats.approximatedRotations}</td></tr>
          <tr><td>Max rotation error</td><td className="mono">{stats.maxRotationErrorPx} px</td></tr>
          <tr><td>Dropped faces</td><td className="mono" style={{ color: stats.droppedFaces ? 'var(--color-warning)' : undefined }}>{stats.droppedFaces}</td></tr>
        </tbody></table>
      )}
      {j.textures.length > 0 && <div className="mono dim" style={{ whiteSpace: 'pre-wrap' }}>{j.textures.map((t) => t.path).join('\n')}</div>}
      <div style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}><DiagList items={diags} empty="No Java conversion diagnostics." /></div>
    </div>
  );
}

function Editor({ d }: { d: Detail }) {
  const { pid = '' } = useParams();
  const { reload: reloadProject } = useProject();
  const [vp, setVp] = useState<Viewport | null>(null);
  const [modelId, setModelId] = useState(d.primaryModelId ?? d.models[0]?.identifier ?? '');
  const model = d.models.find((m) => m.identifier === modelId) ?? d.models[0];
  const [wireframe, setWireframe] = useState(false);
  const [textured, setTextured] = useState(true);
  const [mannequin, setMannequin] = useState(true);
  const [slim, setSlim] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [frame, setFrame] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [mc, setMc] = useState(MC_VERSIONS[0]);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<Tab>('bones');
  const toast = useToast();

  const base = d.override ?? d.attachment;
  const [offset, setOffset] = useState<Vec3>([...(d.override?.offset ?? d.attachment.offset)] as Vec3);
  const [rotation, setRotation] = useState<Vec3>([...(d.override?.rotation ?? d.attachment.rotation)] as Vec3);
  const [scale, setScale] = useState(d.override?.scale ?? d.attachment.scale);
  const java = useAsync(() => api.java(pid, d.id, mc), [pid, d.id, mc]);
  const frames = Math.max(1, ...d.textures.map((t) => t.frameCount));
  const savedBase = useRef(base);
  savedBase.current = base;

  // viewport wiring
  useEffect(() => { if (vp) { vp.onPick = setSelected; vp.preset('third'); } }, [vp]);
  useEffect(() => {
    if (!vp) return;
    vp.setCosmetic(d, model ?? null);
    vp.frameCosmetic();
  }, [vp, d, model]);
  useEffect(() => { vp?.setWireframe(wireframe); }, [vp, wireframe]);
  useEffect(() => { vp?.setTextured(textured); }, [vp, textured]);
  useEffect(() => { vp?.setMannequin(mannequin, slim); }, [vp, mannequin, slim]);
  useEffect(() => { vp?.setFrame(frame); }, [vp, frame, model]);
  useEffect(() => { vp?.setSelected(selected); }, [vp, selected, model]);
  useEffect(() => { vp?.setHidden(hidden); }, [vp, hidden, model]);
  useEffect(() => { vp?.setTransform({ offset, rotation, scale }); }, [vp, offset, rotation, scale, model]);
  useEffect(() => {
    if (!playing || frames <= 1) return;
    const t = setInterval(() => setFrame((f) => (f + 1) % frames), 100);
    return () => clearInterval(t);
  }, [playing, frames]);
  useEffect(() => { setSelected(null); setHidden(new Set()); }, [modelId]);

  const selCube: IrCube | undefined = useMemo(() => model?.bones.flatMap((b) => b.cubes).find((c) => c.id === selected), [model, selected]);
  const stats = model ? modelStats(model) : null;

  function chooseSlim(v: boolean) {
    setSlim(v);
    const target = v ? d.slimModelId : d.primaryModelId;
    if (target && d.models.some((m) => m.identifier === target)) setModelId(target);
  }

  async function save() {
    setSaving(true);
    setSaveMsg(null);
    try {
      const body = { offset, rotation, scale };
      await api.saveAttachment(pid, d.id, body);
      invalidateDetail(pid, d.id);
      await reloadProject();
      java.reload();
      setSaveMsg('Saved override');
      toast.success('Attachment override stored');
    } catch (e) { setSaveMsg(`Save failed: ${errMsg(e)}`); toast.error(`Save failed: ${errMsg(e)}`); }
    setSaving(false);
  }
  async function reset() {
    setSaving(true);
    setSaveMsg(null);
    try {
      await api.saveAttachment(pid, d.id, null);
      invalidateDetail(pid, d.id);
      setOffset([...d.attachment.offset] as Vec3);
      setRotation([...d.attachment.rotation] as Vec3);
      setScale(d.attachment.scale);
      await reloadProject();
      java.reload();
      setSaveMsg('Reset to automatic attachment');
      toast.info('Attachment back to automatic');
    } catch (e) { setSaveMsg(`Reset failed: ${errMsg(e)}`); toast.error(`Reset failed: ${errMsg(e)}`); }
    setSaving(false);
  }

  const setVec = (set: (v: Vec3) => void, cur: Vec3, i: number) => (v: number) => { const n = [...cur] as Vec3; n[i] = v; set(n); };
  const dirty = offset.some((v, i) => v !== base.offset?.[i]) || rotation.some((v, i) => v !== base.rotation?.[i]) || scale !== base.scale;

  if (!model) {
    return <div className="page"><PageHead title={d.metadata.displayName}><CosmeticSelect tool="editor" cid={d.id} filter={(s) => s.models > 0} /></PageHead><div className="panel"><EmptyState icon="cube" title="Nothing to edit in 3D">This cosmetic has no geometry to edit ({d.content.replace('_', '-')}).</EmptyState></div></div>;
  }

  const pane = (id: Tab, extra = '') => `panel pane ${tab === id ? 'is-active' : ''} ${extra}`;

  return (
    <div className="tool editor">
      <div className="vp-wrap">
        <div className="vp-toolbar">
          <Seg<CameraPreset | ''> value="" label="Camera" onChange={(p) => { if (p) { vp?.preset(p); vp?.frameCosmetic(); } }} options={[
            { value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }, { value: 'third', label: '3rd person' },
          ]} />
          <button type="button" className={`toggle ${wireframe ? 'on' : ''}`} aria-pressed={wireframe} onClick={() => setWireframe(!wireframe)} data-testid="toggle-wireframe">Wireframe</button>
          <button type="button" className={`toggle ${textured ? 'on' : ''}`} aria-pressed={textured} onClick={() => setTextured(!textured)} data-testid="toggle-textures">Textures</button>
          <button type="button" className={`toggle ${mannequin ? 'on' : ''}`} aria-pressed={mannequin} onClick={() => setMannequin(!mannequin)} data-testid="toggle-mannequin">Mannequin</button>
          {mannequin && <Seg value={slim ? 'alex' : 'steve'} label="Mannequin model" onChange={(v) => chooseSlim(v === 'alex')} options={[{ value: 'steve', label: 'Steve' }, { value: 'alex', label: 'Alex' }]} />}
          {frames > 1 && (
            <>
              <button type="button" className={`toggle ${playing ? 'on' : ''}`} aria-pressed={playing} onClick={() => setPlaying(!playing)} data-testid="toggle-play"><Icon name={playing ? 'pause' : 'play'} />Texture anim</button>
              <input type="range" aria-label="Texture frame" min={0} max={frames - 1} value={frame} onChange={(e) => { setPlaying(false); setFrame(+e.target.value); }} style={{ width: 90 }} />
              <span className="mono dim" data-testid="frame-label">f{frame}/{frames - 1}</span>
            </>
          )}
        </div>
        <ViewportHost onReady={setVp}>
          <div className="vp-msg"><span className="hint-mouse">drag: orbit · right-drag: pan · wheel: zoom · click: select cube</span><span className="hint-touch">drag: orbit · pinch: zoom · tap: select</span></div>
          <div className="vp-overlay">1 unit = 1 px · player faces −Z</div>
        </ViewportHost>
      </div>

      <div className="tool-tabs">
        <Seg<Tab> value={tab} onChange={setTab} label="Editor panels" fill options={[
          { value: 'bones', label: 'Bones' }, { value: 'attach', label: 'Attach' }, { value: 'java', label: 'Java' }, { value: 'uv', label: 'UV' },
        ]} />
      </div>

      <aside className="side left">
        <section className={pane('bones')}>
          <header><h3>Cosmetic</h3></header>
          <div className="body col">
            <CosmeticSelect tool="editor" cid={d.id} filter={(s) => s.models > 0} />
            <select aria-label="Model variant" value={model.identifier} onChange={(e) => setModelId(e.target.value)} data-testid="variant-select">
              {d.models.map((m) => <option key={m.identifier} value={m.identifier}>{m.identifier.replace(/^geometry\./, '')} ({m.bodySize ?? '—'}/{m.armSize ?? '—'}){m.provenance === 'reconstructed' ? ' · reconstructed' : ''}</option>)}
            </select>
            {stats && <div className="mono dim">{stats.bones} bones · {stats.cubes} cubes · {stats.faces} faces · {stats.rotated} rotated</div>}
          </div>
        </section>
        <section className={pane('bones', 'grow')}>
          <header><h3>Bones &amp; cubes</h3><button type="button" className="small" onClick={() => setHidden(new Set())}>Show all</button></header>
          <div className="scroll">
            <BoneTree
              model={model} hidden={hidden} selectedCube={selected}
              onToggle={(id, vis) => setHidden((s) => { const n = new Set(s); if (vis) n.delete(id); else n.add(id); return n; })}
              onSelectCube={(id) => setSelected(id)}
            />
          </div>
        </section>
        {selCube && (
          <section className={pane('bones')}>
            <header><h3>Cube: {selCube.name || selCube.id}</h3></header>
            <div className="body mono" style={{ fontSize: 'var(--font-size-xs)' }} data-testid="cube-info">
              <div>from [{selCube.from.join(', ')}]</div><div>to [{selCube.to.join(', ')}]</div>
              <div>origin [{selCube.origin.join(', ')}]</div><div>rotation [{selCube.rotation.join(', ')}]</div>
              <div>inflate {selCube.inflate}</div>
            </div>
          </section>
        )}
      </aside>

      <aside className="side right">
        <section className={pane('attach')}>
          <header>
            <h3>Attachment {d.override ? <span className="badge accent">override</span> : <span className="badge">auto</span>}</h3>
          </header>
          <div className="body">
            <div className="fgrid">
              <span className="lbl">Offset px</span>
              {[0, 1, 2].map((i) => <Num key={i} value={offset[i]} step={0.5} onChange={setVec(setOffset, offset, i)} testId={`off-${'xyz'[i]}`} label={`Offset ${'XYZ'[i]}`} />)}
              <span className="lbl">Rotation °</span>
              {[0, 1, 2].map((i) => <Num key={i} value={rotation[i]} step={5} onChange={setVec(setRotation, rotation, i)} testId={`rot-${'xyz'[i]}`} label={`Rotation ${'XYZ'[i]}`} />)}
              <span className="lbl">Scale</span>
              <Num value={scale} step={0.05} min={0.01} onChange={setScale} testId="scale" label="Scale" />
            </div>
            <div className="row" style={{ marginTop: 14 }}>
              <button type="button" className="primary" onClick={() => void save()} disabled={saving} data-testid="save-attachment">Save</button>
              <button type="button" onClick={() => void reset()} disabled={saving} data-testid="reset-attachment">Reset</button>
              {dirty && <span className="warn-text">unsaved</span>}
            </div>
            {saveMsg && <div className="muted" style={{ marginTop: 8 }} data-testid="save-msg" role="status">{saveMsg}</div>}
            <div className="dim hint" style={{ marginTop: 10 }}>Bone <b>{d.attachment.bone}</b>; rotation/scale pivot (0, 24, 0). {d.attachment.reasons.join(' ')}</div>
          </div>
        </section>
        <section className={pane('java')}>
          <header>
            <h3>Java conversion</h3>
            <select aria-label="Minecraft version" value={mc} onChange={(e) => setMc(e.target.value)} data-testid="mc-select">{MC_VERSIONS.map((v) => <option key={v}>{v}</option>)}</select>
          </header>
          <div className="body">
            {java.error ? <ErrorBox error={java.error} /> : java.data ? <JavaView j={java.data} stale={java.loading} /> : <Loading />}
          </div>
        </section>
        <section className={pane('uv')}>
          <header><h3>UV inspector</h3></header>
          <div className="body">
            <UvInspector detail={d} model={model} frame={frame} selectedCube={selected} onSelectCube={setSelected} />
          </div>
        </section>
      </aside>
    </div>
  );
}
