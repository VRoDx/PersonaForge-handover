import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errMsg } from '../api/client';
import type { ExportRecord } from '../api/types';
import { useAsync } from '../components/hooks';
import { useToast } from '../components/toast';
import { EmptyState, ErrorBox, EvidenceBadge, fmtDate, Icon, Loading, Panel } from '../components/ui';

const STATUS_CLASS: Record<ExportRecord['status'], string> = { queued: 'info', running: 'info', done: 'ok', failed: 'err' };

export function Dashboard() {
  const nav = useNavigate();
  const toast = useToast();
  const projects = useAsync(() => api.projects(), []);
  const plugins = useAsync(() => api.plugins(), []);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const sorted = [...(projects.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  useEffect(() => { if (!selected && sorted.length) setSelected(sorted[0].id); }, [sorted, selected]);
  const detail = useAsync(() => (selected ? api.project(selected) : Promise.resolve(null)), [selected]);

  async function create() {
    setCreating(true);
    setError(null);
    try {
      const p = await api.createProject(name.trim() || 'Untitled project');
      toast.success(`Project “${p.name}” created`);
      nav(`/projects/${p.id}/upload`);
    } catch (e) { setError(errMsg(e)); toast.error(errMsg(e)); setCreating(false); }
  }

  async function remove(id: string, n: string) {
    if (!window.confirm(`Delete project "${n}" and all of its cosmetics and exports?`)) return;
    try { await api.deleteProject(id); if (selected === id) setSelected(null); projects.reload(); toast.success(`Deleted “${n}”`); } catch (e) { setError(errMsg(e)); toast.error(errMsg(e)); }
  }

  const proj = detail.data;
  const totalCosmetics = sorted.reduce((n, p) => n + p.cosmetics, 0);
  const totalExports = sorted.reduce((n, p) => n + p.exports, 0);
  return (
    <div className="page">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-aurora" aria-hidden="true"><i /><i /><i /></div>
        <div className="hero-grid" aria-hidden="true" />
        <div className="hero-inner">
          <span className="eyebrow"><span className="dot" />Bedrock persona → Java Edition</span>
          <h1 className="hero-title" id="hero-title">Turn persona cosmetics into <span className="grad">ready-to-install plugin packs</span></h1>
          <p>Upload persona ZIPs or Java packs (resource packs / ItemsAdder), check and adjust them in 3D, then export packages for ItemsAdder, Oraxen, Nexo, CraftEngine and HMCCosmetics.</p>
          <form className="hero-form" onSubmit={(e) => { e.preventDefault(); void create(); }}>
            <input type="text" placeholder="Name your project" aria-label="Project name" value={name} onChange={(e) => setName(e.target.value)} data-testid="project-name" autoComplete="off" />
            <button className="primary lg" type="submit" disabled={creating} data-testid="create-project"><Icon name="plus" />{creating ? 'Creating…' : 'Create project'}</button>
          </form>
          {!!sorted.length && (
            <div className="hero-stats" aria-label="Totals">
              <div><b>{sorted.length}</b><span>Projects</span></div>
              <div><b>{totalCosmetics}</b><span>Cosmetics</span></div>
              <div><b>{totalExports}</b><span>Exports</span></div>
            </div>
          )}
        </div>
      </section>
      {error && <ErrorBox error={error} />}

      <div className="steps" aria-label="How it works">
        {[
          ['Upload', 'Drop persona ZIPs, a whole bundle, or a Java pack (models + textures + .mcmeta animations).'],
          ['Inspect & adjust', 'Preview in 3D, tweak attachment, validate.'],
          ['Export', 'Download a pack for your server plugin.'],
        ].map(([t, d], i) => (
          <div className="step" style={{ ['--i' as string]: i }} key={t}><span className="num">{i + 1}</span><div className="txt"><b>{t}</b><span>{d}</span></div></div>
        ))}
      </div>

      <div className="section-title"><h2>Your projects</h2></div>
      {projects.loading && !projects.data ? <Loading /> : projects.error ? <ErrorBox error={projects.error} /> : !sorted.length ? (
        <div className="panel"><EmptyState icon="folder" title="No projects yet">Name a project above and press “Create project” to start uploading cosmetics.</EmptyState></div>
      ) : (
        <div className="proj-grid">
          {sorted.map((p, i) => (
            <article key={p.id} className={`proj-card lift ${p.id === selected ? 'sel' : ''}`} style={{ ['--i' as string]: Math.min(i, 10) }} onClick={() => setSelected(p.id)} data-testid="project-row">
              <div>
                <h2><Link to={`/projects/${p.id}/library`} onClick={(e) => e.stopPropagation()}>{p.name}</Link></h2>
                <span className="dim mono">{p.id}</span>
              </div>
              <div className="meta">
                <div><b>{p.cosmetics}</b><span>cosmetics</span></div>
                <div><b>{p.exports}</b><span>exports</span></div>
                <div><span>updated</span><span className="muted">{fmtDate(p.updatedAt)}</span></div>
              </div>
              <div className="acts">
                <Link className="btn primary small" to={`/projects/${p.id}/library`} onClick={(e) => e.stopPropagation()}>Open</Link>
                <Link className="btn small" to={`/projects/${p.id}/upload`} onClick={(e) => e.stopPropagation()}><Icon name="upload" />Upload</Link>
                <button className="small danger icon-btn" aria-label={`Delete project ${p.name}`} onClick={(e) => { e.stopPropagation(); void remove(p.id, p.name); }}><Icon name="trash" /></button>
              </div>
            </article>
          ))}
        </div>
      )}

      {!!sorted.length && (
        <Panel title={proj ? `Activity — ${proj.name}` : 'Activity'} flush>
          {!selected ? <div className="center-msg">Select a project to see its history.</div> : detail.loading && !proj ? <Loading /> : detail.error ? <ErrorBox error={detail.error} /> : proj && (
            <div className="grid cols-2" style={{ gap: 0 }}>
              <div>
                <div style={{ padding: '12px 16px 4px' }}><h3>Project history</h3></div>
                {[...proj.history].reverse().slice(0, 12).map((h, i) => (
                  <div className="diag" key={i}><span className="mono dim" style={{ width: 128, flex: 'none' }}>{fmtDate(h.at)}</span><span>{h.event}</span></div>
                ))}
              </div>
              <div>
                <div style={{ padding: '12px 16px 4px' }}><h3>Exports</h3></div>
                {!proj.exports.length && <div className="muted" style={{ padding: '8px 16px 16px' }}>No exports yet.</div>}
                {proj.exports.map((x) => (
                  <div className="diag" key={x.id} style={{ alignItems: 'center' }}>
                    <span className={`badge ${STATUS_CLASS[x.status]}`}>{x.status}</span>
                    <div style={{ flex: 1 }}>
                      <div>{x.plugin} {x.pluginVersion} · MC {x.mcVersion}</div>
                      <div className="dim mono">{fmtDate(x.createdAt)} · {x.cosmeticIds.length} cosmetics</div>
                    </div>
                    {x.status === 'done' && <a className="btn small" href={api.exportDownloadUrl(proj.id, x.id)}><Icon name="download" />ZIP</a>}
                  </div>
                ))}
                <div style={{ padding: 12 }}><Link className="btn small" to={`/projects/${proj.id}/export`}>Open Export Center</Link></div>
              </div>
            </div>
          )}
        </Panel>
      )}

      <Panel title="Plugin capability matrix" flush>
        {plugins.loading && !plugins.data ? <Loading /> : plugins.error ? <ErrorBox error={plugins.error} /> : (
          <table data-testid="plugin-matrix" className="stack">
            <thead><tr><th>Plugin</th><th>Verified versions</th><th>Min MC</th><th>Evidence</th><th>Notes</th></tr></thead>
            <tbody>
              {plugins.data!.map((p) => (
                <tr key={p.id}>
                  <td data-label="Plugin"><b>{p.name}</b> <span className="dim mono">{p.id}</span></td>
                  <td data-label="Versions" className="mono">{p.versions.join(', ') || '—'}</td>
                  <td data-label="Min MC" className="mono">{p.minMc}</td>
                  <td data-label="Evidence"><EvidenceBadge evidence={p.evidence} /></td>
                  <td data-label="Notes" className="muted">{p.evidenceNotes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <p className="dim hint">
        <b>JAR verified</b>: formats checked against a real plugin JAR. <b>Source verified</b>: checked against plugin source. <b>Docs only</b>: written from documentation — validate on a test server before use.
      </p>
    </div>
  );
}
