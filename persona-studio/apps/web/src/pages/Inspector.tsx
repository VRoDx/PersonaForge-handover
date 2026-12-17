import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import type { Detail, TextureInfo } from '../api/types';
import { BoneTree, modelStats } from '../components/BoneTree';
import { CosmeticSelect, CosmeticTool } from '../components/hooks';
import { CategoryBadge, DiagList, fmtBytes, Icon, PageHead, Panel, Seg } from '../components/ui';
import { missingInfo } from '../lib/missing';

export function InspectorPage() {
  return <CosmeticTool tool="inspector">{(d) => <Inspector d={d} />}</CosmeticTool>;
}

function FrameStrip({ t }: { t: TextureInfo }) {
  const max = Math.min(t.frameCount, 24);
  const cols = Math.max(1, t.layout.columns || 1);
  const scale = Math.min(96 / t.frameWidth, 96 / t.frameHeight, 4);
  const w = Math.round(t.frameWidth * scale);
  const h = Math.round(t.frameHeight * scale);
  return (
    <div className="frame-strip" data-testid="frame-strip">
      {Array.from({ length: max }, (_, f) => (
        <div key={f} title={`Frame ${f}`} style={{ flex: 'none', textAlign: 'center' }}>
          <div className="checker pixel" style={{
            width: w, height: h, border: '1px solid var(--color-border-strong)',
            backgroundImage: `url(${t.url})`, backgroundRepeat: 'no-repeat',
            backgroundSize: `${t.width * scale}px ${t.height * scale}px`,
            backgroundPosition: `-${(f % cols) * t.frameWidth * scale}px -${Math.floor(f / cols) * t.frameHeight * scale}px`,
          }} />
          <span className="mono dim" style={{ fontSize: 10 }}>{f}</span>
        </div>
      ))}
      {t.frameCount > max && <span className="dim">+{t.frameCount - max} more</span>}
    </div>
  );
}

function Inspector({ d }: { d: Detail }) {
  const { pid = '' } = useParams();
  const [modelId, setModelId] = useState(d.primaryModelId ?? d.models[0]?.identifier);
  const model = d.models.find((m) => m.identifier === modelId) ?? d.models[0];
  const grouped = (['error', 'warning', 'info'] as const).map((l) => ({ level: l, items: d.diagnostics.filter((x) => x.level === l) }));
  const missing = missingInfo(d);
  const zones = [...new Set(d.metadata.geometrySources.flatMap((g) => g.zone ?? []))];

  return (
    <div className="page">
      <PageHead title={d.metadata.displayName} sub={<span className="row"><CategoryBadge category={d.classification.category} /><span className="badge">{d.content.replace('_', '-')}</span></span>}>
        <CosmeticSelect tool="inspector" cid={d.id} />
        {d.models.length > 0 && <Link className="btn primary" to={`/projects/${pid}/editor/${d.id}`}><Icon name="cube" />3D Editor</Link>}
        {d.animations.length > 0 && <Link className="btn" to={`/projects/${pid}/animation/${d.id}`}><Icon name="anim" />Animation</Link>}
        <Link className="btn" to={`/projects/${pid}/icons/${d.id}`}><Icon name="icon" />Icon</Link>
        {d.models.length > 0 && <a className="btn" href={api.bbmodelUrl(pid, d.id)} download><Icon name="download" />BBModel</a>}
        <a className="btn" href={api.sourceUrl(pid, d.id)} download><Icon name="download" />Source ZIP</a>
      </PageHead>

      {missing.length > 0 && (
        <div className="notice warn" data-testid="missing-info">
          <Icon name="alert" />
          <div><b>Missing source information</b>
          <ul className="kv-list">{missing.map((m, i) => <li key={i}>{m}</li>)}</ul></div>
        </div>
      )}

      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <div className="stack-gap">
          <Panel title="Metadata" flush>
            <table className="kv">
              <tbody>
                <tr><td>Piece id</td><td className="mono">{d.metadata.pieceId}</td></tr>
                <tr><td>Piece name</td><td className="mono">{d.metadata.pieceName}</td></tr>
                <tr><td>Piece type</td><td className="mono">{d.metadata.pieceType}</td></tr>
                <tr><td>Display name</td><td>{d.metadata.displayName}</td></tr>
                <tr><td>Official title</td><td>{d.metadata.officialTitle ?? <span className="dim">—</span>}</td></tr>
                <tr><td>Zones</td><td>{zones.length ? zones.map((z) => <span key={z} className="badge" style={{ marginRight: 4 }}>{z}</span>) : <span className="dim">—</span>}</td></tr>
                <tr><td>Source ZIP</td><td className="mono">{d.sourceZip}</td></tr>
                <tr><td>SHA-256</td><td className="mono" style={{ wordBreak: 'break-all' }}>{d.sourceSha256}</td></tr>
              </tbody>
            </table>
          </Panel>

          <Panel title="Body-size variants (geometry sources)" flush>
            {d.metadata.geometrySources.length ? (
              <table>
                <thead><tr><th>Geometry</th><th>Body</th><th>Arms</th><th>Texture</th><th className="num">Frames</th></tr></thead>
                <tbody>
                  {d.metadata.geometrySources.map((g, i) => (
                    <tr key={i}><td className="mono">{g.geometry}</td><td>{g.bodySize ?? '—'}</td><td>{g.armSize ?? '—'}</td><td className="mono">{g.texture ?? '—'}</td><td className="num">{g.animated ? g.frames ?? '?' : 1}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : <div className="muted" style={{ padding: 16 }}>No geometry sources declared.</div>}
          </Panel>

          <Panel title={`Files (${d.files.length})`} flush>
            <table>
              <thead><tr><th>Path</th><th>Kind</th><th className="num">Size</th></tr></thead>
              <tbody>{d.files.map((f) => <tr key={f.path}><td className="mono">{f.path}</td><td><span className="badge">{f.kind}</span></td><td className="num">{fmtBytes(f.size)}</td></tr>)}</tbody>
            </table>
          </Panel>

          <Panel title="Classification">
            <div className="row" style={{ marginBottom: 8 }}>
              <CategoryBadge category={d.classification.category} />
              <div className="progress" style={{ width: 140 }}><div style={{ width: `${d.classification.confidence * 100}%` }} /></div>
              <span className="mono">{(d.classification.confidence * 100).toFixed(0)}%</span>
            </div>
            <div className="muted" style={{ marginBottom: 4 }}>Skeleton bones: {d.classification.skeletonBones.length ? d.classification.skeletonBones.map((b) => <span key={b} className="badge" style={{ marginRight: 4 }}>{b}</span>) : '—'}</div>
            <ul className="kv-list">{d.classification.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
            <h3 style={{ margin: '12px 0 4px' }}>Attachment ({d.attachment.source})</h3>
            <div className="mono muted">bone {d.attachment.bone} · offset [{d.attachment.offset.join(', ')}] · rot [{d.attachment.rotation.join(', ')}] · scale {d.attachment.scale}</div>
            <ul className="kv-list">{d.attachment.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
          </Panel>
        </div>

        <div className="stack-gap">
          <Panel title={`Textures (${d.textures.length})`}>
            {!d.textures.length && <div className="muted">No textures in this package.</div>}
            {d.textures.map((t) => (
              <div key={t.id} className="tex-card" data-testid="texture-card">
                <div className="row" style={{ marginBottom: 6 }}>
                  <b className="mono">{t.id}</b>
                  <span className="mono dim">{t.width}×{t.height} · frame {t.frameWidth}×{t.frameHeight} × {t.frameCount}</span>
                  <span className="badge">{t.role}</span>
                  {t.hasTransparency && <span className="badge info">transparency</span>}
                  {t.hasTranslucency && <span className="badge warn">translucent</span>}
                </div>
                <FrameStrip t={t} />
                <div className="muted" style={{ marginTop: 4 }}>
                  Layout <b>{t.layout.kind}</b> ({t.layout.columns}×{t.layout.rows}), frames from <i>{t.layout.source}</i>
                  {t.layout.declaredFrames !== undefined && <> · declared {t.layout.declaredFrames}</>}
                </div>
                {t.layout.notes.map((n, i) => <div key={i} className="dim">{n}</div>)}
                <a href={t.url} target="_blank" rel="noreferrer" className="small">Open full sheet</a>
              </div>
            ))}
          </Panel>

          <Panel title="Geometry per variant" flush>
            {d.models.length ? (
              <table data-testid="geometry-stats">
                <thead><tr><th>Variant</th><th>Body</th><th>Arms</th><th className="num">Bones</th><th className="num">Cubes</th><th className="num">Faces</th><th className="num">Rotated</th><th>Source</th></tr></thead>
                <tbody>
                  {d.models.map((m) => {
                    const s = modelStats(m);
                    return (
                      <tr key={m.identifier} style={{ cursor: 'pointer', background: m.identifier === model?.identifier ? 'var(--color-primary-soft)' : undefined }} onClick={() => setModelId(m.identifier)}>
                        <td className="mono">{m.identifier.replace(/^geometry\./, '')}{m.identifier === d.primaryModelId && <span className="badge accent" style={{ marginLeft: 4 }}>primary</span>}{m.identifier === d.slimModelId && <span className="badge" style={{ marginLeft: 4 }}>slim</span>}</td>
                        <td>{m.bodySize ?? '—'}</td><td>{m.armSize ?? '—'}</td>
                        <td className="num">{s.bones}</td><td className="num">{s.cubes}</td><td className="num">{s.faces}</td><td className="num">{s.rotated}</td>
                        <td><span className={`badge ${m.provenance === 'reconstructed' ? 'info' : ''}`}>{m.provenance}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : <div className="muted" style={{ padding: 16 }}>No geometry.</div>}
          </Panel>

          {model && (
            <Panel title={`Bone hierarchy — ${model.identifier.replace(/^geometry\./, '')}`} actions={d.models.length > 1 ? <Seg value={model.identifier} onChange={setModelId} options={d.models.map((m) => ({ value: m.identifier, label: m.bodySize ?? m.armSize ?? '?' }))} /> : undefined} flush>
              <div className="tree-scroll"><BoneTree model={model} showCubes={false} /></div>
            </Panel>
          )}

          <Panel title={`Animations (${d.animations.length})`} flush>
            {d.animations.length ? (
              <table>
                <thead><tr><th>Name</th><th className="num">Length</th><th>Loop</th><th className="num">Tracks</th><th>Warnings</th></tr></thead>
                <tbody>{d.animations.map((a) => (
                  <tr key={a.name}><td className="mono"><Link to={`/projects/${pid}/animation/${d.id}`}>{a.name}</Link></td><td className="num">{a.length}s</td><td>{String(a.loop)}</td><td className="num">{a.tracks.length}</td><td>{a.warnings.length ? <span className="warn-text">{a.warnings.length}</span> : <span className="dim">0</span>}</td></tr>
                ))}</tbody>
              </table>
            ) : <div className="muted" style={{ padding: 16 }}>No animations.</div>}
          </Panel>

          <Panel title="Diagnostics" flush>
            {!d.diagnostics.length && <div className="muted" style={{ padding: 16 }}>No diagnostics — the package imported cleanly.</div>}
            {grouped.filter((g) => g.items.length).map((g) => (
              <div key={g.level} data-testid={`diag-${g.level}`}>
                <div style={{ padding: '8px 16px', background: 'var(--color-surface-2)' }}><h3>{g.level} ({g.items.length})</h3></div>
                <DiagList items={g.items} />
              </div>
            ))}
          </Panel>
        </div>
      </div>
    </div>
  );
}
