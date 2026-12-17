import { useEffect, useId, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api/client';
import type { Detail, IconParams } from '../api/types';
import { CosmeticSelect, CosmeticTool } from '../components/hooks';
import { Icon, PageHead, Panel, Switch, useDebounced } from '../components/ui';

export function IconStudioPage() {
  return <CosmeticTool tool="icons">{(d) => <Studio d={d} />}</CosmeticTool>;
}

const DEFAULTS: IconParams = { size: 256, yaw: 25, pitch: 20, padding: 0.08, ambient: 0.45, diffuse: 0.65, lx: -0.4, ly: -0.8, lz: 0.45, frame: 0, player: false, slim: false };

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="frow">
      <label className="lab" htmlFor={id}>{label}</label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} data-testid={`icon-${label.toLowerCase().replace(/\s+/g, '-')}`} />
      <span className="val">{value}</span>
    </div>
  );
}

function Studio({ d }: { d: Detail }) {
  const { pid = '' } = useParams();
  const [p, setP] = useState<IconParams>(DEFAULTS);
  const set = <K extends keyof IconParams>(k: K, v: IconParams[K]) => setP((s) => ({ ...s, [k]: v }));
  const debounced = useDebounced(p, 250);
  const url = api.iconUrl(pid, d.id, debounced);
  const frames = Math.max(1, ...d.textures.map((t) => t.frameCount));
  const hasModel = d.models.length > 0;
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  useEffect(() => { setState('loading'); }, [url]);

  return (
    <div className="page">
      <PageHead title="Icon Studio" sub={d.metadata.displayName}>
        <CosmeticSelect tool="icons" cid={d.id} />
        <button type="button" onClick={() => setP(DEFAULTS)}>Reset</button>
        <a className="btn primary" href={url} download={`${d.id}.png`} data-testid="icon-download"><Icon name="download" />Download PNG</a>
      </PageHead>
      <div className="icon-layout">
        <Panel title="Render settings" className="icon-settings">
          <div className="col" style={{ gap: 6 }}>
            <Switch checked={p.player} disabled={!hasModel} onChange={(v) => set('player', v)} testId="icon-player" title="On player" hint="Render the cosmetic worn on a player model." />
            {p.player && <Switch checked={p.slim} onChange={(v) => set('slim', v)} title="Alex (slim arms)" />}
            <Slider label="Yaw" value={p.yaw} min={-180} max={180} step={1} onChange={(v) => set('yaw', v)} />
            <Slider label="Pitch" value={p.pitch} min={-89} max={89} step={1} onChange={(v) => set('pitch', v)} />
            <div className="frow">
              <label className="lab" htmlFor="icon-size">Size</label>
              <select id="icon-size" value={p.size} onChange={(e) => set('size', +e.target.value)} data-testid="icon-size">{[64, 128, 256, 384, 512].map((s) => <option key={s} value={s}>{s}px</option>)}</select>
              <span />
            </div>
            <Slider label="Padding" value={p.padding} min={0} max={0.4} step={0.01} onChange={(v) => set('padding', v)} />
            <Slider label="Ambient" value={p.ambient} min={0} max={1.5} step={0.05} onChange={(v) => set('ambient', v)} />
            <Slider label="Diffuse" value={p.diffuse} min={0} max={1.5} step={0.05} onChange={(v) => set('diffuse', v)} />
            <h3 style={{ margin: '10px 0 2px' }}>Light direction</h3>
            <Slider label="Light X" value={p.lx} min={-1} max={1} step={0.05} onChange={(v) => set('lx', v)} />
            <Slider label="Light Y" value={p.ly} min={-1} max={1} step={0.05} onChange={(v) => set('ly', v)} />
            <Slider label="Light Z" value={p.lz} min={-1} max={1} step={0.05} onChange={(v) => set('lz', v)} />
            {frames > 1 && <>
              <h3 style={{ margin: '10px 0 2px' }}>Texture frame</h3>
              <Slider label="Frame" value={p.frame} min={0} max={frames - 1} step={1} onChange={(v) => set('frame', v)} />
            </>}
          </div>
        </Panel>
        <div className="icon-preview-wrap">
          <div className="icon-preview checker" data-testid="icon-preview">
            <img key={url} src={url} alt="Icon preview" onLoad={() => setState('ok')} onError={() => setState('error')} style={{ width: Math.min(debounced.size, 512), height: Math.min(debounced.size, 512), opacity: state === 'loading' ? 0.5 : 1 }} data-testid="icon-img" />
            {state === 'loading' && <span className="vp-msg">rendering…</span>}
            {state === 'error' && <span className="vp-msg err-text">render failed</span>}
          </div>
          <div className="mono dim icon-url">{url}</div>
        </div>
      </div>
    </div>
  );
}
