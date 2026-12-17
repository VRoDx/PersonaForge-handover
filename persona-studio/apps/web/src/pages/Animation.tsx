import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api/client';
import type { Detail, IrAnimation, IrKeyframe } from '../api/types';
import { CosmeticSelect, CosmeticTool, useAsync } from '../components/hooks';
import { ViewportHost } from '../components/ViewportHost';
import { EmptyState, ErrorBox, Icon, PageHead, Seg } from '../components/ui';
import { samplePose } from '../three/pose';
import type { CameraPreset, Viewport } from '../three/viewport';

export function AnimationPage() {
  return <CosmeticTool tool="animation" prefer={(s) => s.animations > 0}>{(d) => <Studio d={d} />}</CosmeticTool>;
}

const LANE_LABEL = 110;
type Tab = 'timeline' | 'keys' | 'info';
const f3 = (v: number[]) => v.map((x) => +x.toFixed(3)).join(', ');

function KeyframeTable({ title, kfs, time, cls }: { title: string; kfs: IrKeyframe[]; time: number; cls: string }) {
  if (!kfs.length) return null;
  return (
    <div style={{ marginBottom: 14, overflowX: 'auto' }}>
      <h3 style={{ margin: '4px 0 6px' }}><span className={`badge ${cls}`}>{title}</span> <span className="dim">{kfs.length} keyframes</span></h3>
      <table data-testid={`kf-${title}`}>
        <thead><tr><th className="num">t (s)</th><th>pre</th><th>post</th><th>interp</th></tr></thead>
        <tbody>
          {kfs.map((k, i) => {
            const active = Math.abs(k.time - time) < 0.026;
            const continuous = k.pre.every((v, j) => v === k.post[j]);
            return (
              <tr key={i} style={{ background: active ? 'var(--color-primary-soft)' : undefined }}>
                <td className="num">{k.time}</td>
                <td className="mono">{f3(k.pre)}</td>
                <td className="mono" style={{ color: continuous ? 'var(--color-text-faint)' : 'var(--color-warning)' }}>{continuous ? '=' : f3(k.post)}</td>
                <td>{k.interpolation}{k.expressions?.length ? <span className="badge warn" title={k.expressions.join('\n')} style={{ marginLeft: 4 }}>expr</span> : null}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Studio({ d }: { d: Detail }) {
  const { pid = '' } = useParams();
  const [vp, setVp] = useState<Viewport | null>(null);
  const [animName, setAnimName] = useState(d.animations[0]?.name ?? '');
  const anim: IrAnimation | undefined = d.animations.find((a) => a.name === animName) ?? d.animations[0];
  const pose = useAsync(() => (anim ? api.pose(pid, d.id, anim.name, 20) : Promise.resolve(null)), [pid, d.id, anim?.name]);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(anim?.loop === true);
  const [speed, setSpeed] = useState(1);
  const [slim, setSlim] = useState(false);
  const [bone, setBone] = useState<string | null>(anim?.tracks[0]?.bone ?? null);
  const [pps, setPps] = useState(90);
  const [tab, setTab] = useState<Tab>('timeline');
  const laneRef = useRef<HTMLDivElement>(null);
  const model = d.models.find((m) => m.identifier === d.primaryModelId) ?? d.models[0] ?? null;
  const length = anim?.length ?? 0;

  useEffect(() => { setTime(0); setPlaying(false); setLoop(anim?.loop === true); setBone(anim?.tracks[0]?.bone ?? null); }, [anim?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (vp) { vp.preset('third'); vp.setCosmetic(d, model); vp.setMannequin(true, slim); vp.frameCosmetic(); } }, [vp, d, model]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { vp?.setMannequin(true, slim); }, [vp, slim]);
  useEffect(() => { if (vp && pose.data) vp.setPose(samplePose(pose.data, time)); }, [vp, pose.data, time]);

  // playback clock
  const timeRef = useRef(time);
  timeRef.current = time;
  useEffect(() => {
    if (!playing || !length) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = ((now - last) / 1000) * speed;
      last = now;
      let t = timeRef.current + dt;
      if (t >= length) {
        if (loop) t %= length; else { t = length; setPlaying(false); }
      }
      timeRef.current = t;
      setTime(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, loop, speed, length]);

  const ticks = useMemo(() => {
    const step = pps >= 60 ? 0.5 : 1;
    return Array.from({ length: Math.floor(length / step) + 1 }, (_, i) => i * step);
  }, [length, pps]);

  const scrub = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPlaying(false);
    setTime(Math.min(length, Math.max(0, (e.clientX - r.left) / pps)));
  };

  if (!anim) {
    return <div className="page"><PageHead title={d.metadata.displayName}><CosmeticSelect tool="animation" cid={d.id} filter={(s) => s.animations > 0} /></PageHead><div className="panel"><EmptyState icon="anim" title="No animations">This cosmetic has no animations.</EmptyState></div></div>;
  }
  const selTrack = anim.tracks.find((t) => t.bone === bone);
  const laneW = Math.max(length * pps + 20, 200);
  const itemsAdder = d.classification.category === 'emote' || d.animations.length > 0;
  const pane = (id: Tab, extra = '') => `${extra} pane ${tab === id ? 'is-active' : ''}`;

  return (
    <div className="tool anim">
      <div className="vp-wrap">
        <div className="vp-toolbar">
          <CosmeticSelect tool="animation" cid={d.id} filter={(s) => s.animations > 0} />
          {d.animations.length > 1 && (
            <select aria-label="Animation" value={anim.name} onChange={(e) => setAnimName(e.target.value)} data-testid="anim-select">{d.animations.map((a) => <option key={a.name}>{a.name}</option>)}</select>
          )}
          <Seg<CameraPreset | ''> value="" label="Camera" onChange={(p) => { if (p) { vp?.preset(p); vp?.frameCosmetic(); } }} options={[
            { value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }, { value: 'third', label: '3rd person' },
          ]} />
          <Seg value={slim ? 'alex' : 'steve'} label="Mannequin model" onChange={(v) => setSlim(v === 'alex')} options={[{ value: 'steve', label: 'Steve' }, { value: 'alex', label: 'Alex' }]} />
          {pose.error && <span className="err-text">{pose.error}</span>}
          {pose.loading && !pose.data && <span className="muted">sampling pose…</span>}
        </div>
        <ViewportHost onReady={setVp}>
          <div className="vp-msg mono" data-testid="time-label">{anim.name} · t = {time.toFixed(2)}s / {length}s</div>
        </ViewportHost>
      </div>

      <div className="tool-tabs">
        <Seg<Tab> value={tab} onChange={setTab} label="Animation panels" fill options={[
          { value: 'timeline', label: 'Timeline' }, { value: 'keys', label: 'Keyframes' }, { value: 'info', label: 'Info' },
        ]} />
      </div>

      <aside className="side right">
        <section className={pane('info', 'panel')}>
          <header><h3>Target support</h3></header>
          <div className="body" data-testid="target-support">
            <p style={{ margin: '0 0 10px' }}><span className="badge ok">ItemsAdder</span> exported as a <code>.player_animations</code> emote (baked at 20&nbsp;fps; Molang expressions are evaluated statically and reported as warnings).</p>
            <p style={{ margin: 0 }}><span className="badge warn">Oraxen · Nexo · CraftEngine · HMCCosmetics</span> <b>unsupported natively</b> — these plugins have no player-animation format; emote cosmetics are skipped and flagged “unsupported” in the export report.</p>
            {!itemsAdder && null}
          </div>
        </section>
        <section className={pane('info', 'panel')}>
          <header><h3>Animation</h3></header>
          <div className="body">
            <table className="kv"><tbody>
              <tr><td>Name</td><td className="mono" style={{ wordBreak: 'break-all' }}>{anim.name}</td></tr>
              <tr><td>Length</td><td className="mono">{anim.length}s</td></tr>
              <tr><td>Loop</td><td className="mono">{String(anim.loop)}</td></tr>
              <tr><td>Override previous</td><td>{String(anim.overridePrevious)}</td></tr>
              <tr><td>Convention</td><td>{anim.convention}</td></tr>
              <tr><td>Tracks</td><td className="mono">{anim.tracks.length}</td></tr>
            </tbody></table>
            {anim.warnings.map((w, i) => <div key={i} className="warn-text" style={{ marginTop: 6 }}>⚠ {w}</div>)}
          </div>
        </section>
        <section className={pane('keys', 'panel')} style={{ flex: 1 }}>
          <header><h3>Keyframe inspector</h3>
            <select aria-label="Bone track" value={bone ?? ''} onChange={(e) => setBone(e.target.value)} data-testid="bone-select">{anim.tracks.map((t) => <option key={t.bone}>{t.bone}</option>)}</select>
          </header>
          <div className="body">
            {!selTrack ? <div className="muted">Select a bone track.</div> : (
              <>
                <KeyframeTable title="rotation" kfs={selTrack.rotation} time={time} cls="info" />
                <KeyframeTable title="position" kfs={selTrack.position} time={time} cls="warn" />
                <KeyframeTable title="scale" kfs={selTrack.scale} time={time} cls="ok" />
                {!selTrack.rotation.length && !selTrack.position.length && !selTrack.scale.length && <div className="muted">No keyframes.</div>}
              </>
            )}
          </div>
        </section>
      </aside>

      <div className={`timeline ${pane('timeline')}`}>
        <div className="tl-controls">
          <button type="button" className="icon-btn" onClick={() => { setPlaying(false); setTime(0); }} title="Stop / rewind" aria-label="Stop and rewind"><Icon name="rewind" /></button>
          <button type="button" className="primary" onClick={() => { if (!playing && time >= length) setTime(0); setPlaying(!playing); }} data-testid="play-pause"><Icon name={playing ? 'pause' : 'play'} />{playing ? 'Pause' : 'Play'}</button>
          <button type="button" className={`toggle ${loop ? 'on' : ''}`} aria-pressed={loop} onClick={() => setLoop(!loop)} data-testid="loop-toggle">Loop</button>
          <Seg value={speed} label="Speed" onChange={setSpeed} options={[0.25, 0.5, 1, 2].map((s) => ({ value: s, label: `${s}×` }))} />
          <input className="scrub" type="range" aria-label="Time" min={0} max={length} step={0.01} value={time} onChange={(e) => { setPlaying(false); setTime(+e.target.value); }} data-testid="scrubber" />
          <span className="time">{time.toFixed(2)} / {length}s</span>
          <label className="zoom"><span className="dim">zoom</span>
            <input type="range" aria-label="Timeline zoom" min={30} max={240} value={pps} onChange={(e) => setPps(+e.target.value)} /></label>
        </div>
        <div className="tl-scroll">
          <div style={{ width: LANE_LABEL + laneW, position: 'relative' }}>
            <div className="tl-ruler">
              <div className="nm"><span className="dim">bone</span></div>
              <div className="lane" onPointerDown={scrub} ref={laneRef}>
                {ticks.map((t) => <span key={t} className="tick" style={{ left: t * pps }}>{t}s</span>)}
              </div>
            </div>
            {anim.tracks.map((tr) => (
              <div className={`tl-row ${tr.bone === bone ? 'sel' : ''}`} key={tr.bone} data-testid="tl-row">
                <div className="nm" onClick={() => setBone(tr.bone)} title={tr.bone}>{tr.bone}</div>
                <div className="lane" onPointerDown={scrub}>
                  {tr.rotation.map((k, i) => <i key={`r${i}`} style={{ left: k.time * pps }} title={`rotation @ ${k.time}s`} />)}
                  {tr.position.map((k, i) => <i key={`p${i}`} className="p" style={{ left: k.time * pps, top: 17 }} title={`position @ ${k.time}s`} />)}
                  {tr.scale.map((k, i) => <i key={`s${i}`} className="s" style={{ left: k.time * pps, top: 3 }} title={`scale @ ${k.time}s`} />)}
                </div>
              </div>
            ))}
            <div className="playhead" style={{ left: LANE_LABEL + time * pps }} data-testid="playhead" />
          </div>
        </div>
      </div>
      {pose.error && <div style={{ position: 'absolute', left: 12, bottom: 260 }}><ErrorBox error={pose.error} /></div>}
    </div>
  );
}
