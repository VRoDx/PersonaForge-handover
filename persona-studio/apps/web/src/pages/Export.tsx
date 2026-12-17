import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, errMsg } from '../api/client';
import type { ExportDetail, ExportRecord, PluginId, ReportStatus } from '../api/types';
import { Markdown } from '../components/Markdown';
import { useAsync, useProject } from '../components/hooks';
import { useToast } from '../components/toast';
import { EmptyState, ErrorBox, EvidenceBadge, fmtDate, Icon, Loading, PageHead, Panel, Switch } from '../components/ui';
import { MC_VERSIONS } from './Editor';

export const STATUS_BADGE: Record<ReportStatus, string> = {
  wearable: 'ok', wearable_with_dependency: 'info', display_only: 'warn', emote: 'accent', unsupported: 'err', failed: 'err',
};
const REC_BADGE: Record<ExportRecord['status'], string> = { queued: 'info', running: 'info', done: 'ok', failed: 'err' };

export function ExportPage() {
  const { pid = '' } = useParams();
  const { project, reload } = useProject();
  const toast = useToast();
  const plugins = useAsync(() => api.plugins(), []);
  const [plugin, setPlugin] = useState<PluginId>('itemsadder');
  const [pluginVersion, setPluginVersion] = useState('');
  const [mc, setMc] = useState(MC_VERSIONS[0]);
  const [namespace, setNamespace] = useState('persona');
  const [frameTime, setFrameTime] = useState<number | ''>('');
  const [flatIcon, setFlatIcon] = useState(true);
  const [unverified, setUnverified] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set(project.cosmetics.map((c) => c.id)));
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [needsUnverified, setNeedsUnverified] = useState(false);
  const [starting, setStarting] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(project.exports[0]?.id ?? null);
  const autoDownload = useRef<string | null>(null);

  const profile = plugins.data?.find((p) => p.id === plugin);
  useEffect(() => { if (profile) setPluginVersion(profile.versions[0] ?? ''); }, [profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = project.cosmetics.filter((c) => !filter || c.name.toLowerCase().includes(filter.toLowerCase()) || c.id.includes(filter.toLowerCase()));
  const allSelected = project.cosmetics.length > 0 && selected.size === project.cosmetics.length;

  async function start(ids?: string[], auto = false) {
    setError(null);
    setNeedsUnverified(false);
    setStarting(true);
    try {
      const rec = await api.startExport(pid, {
        plugin, pluginVersion: pluginVersion || undefined, mcVersion: mc, namespace: namespace || 'persona', frameTime: frameTime === '' ? undefined : frameTime, flatIcon,
        cosmeticIds: ids ?? (allSelected ? undefined : [...selected]), allowUnverifiedVersion: unverified,
      });
      autoDownload.current = auto ? rec.id : null;
      setActiveId(rec.id);
      toast.info('Export started');
      await reload();
    } catch (e) {
      const m = errMsg(e);
      setError(m);
      toast.error(m);
      if (/not been verified|not supported|unverified/i.test(m) || (e as { status?: number }).status === 422) setNeedsUnverified(true);
    }
    setStarting(false);
  }

  if (!project.cosmetics.length) {
    return (
      <div className="page">
        <PageHead title="Export Center" sub="Build an installable package for a target plugin." />
        <div className="panel"><EmptyState icon="export" title="Nothing to export yet" action={<Link className="btn primary lg" to={`/projects/${pid}/upload`}><Icon name="upload" />Upload persona ZIPs</Link>}>Upload cosmetics first, then come back to build a package for your server plugin.</EmptyState></div>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHead title="Export Center" sub="Build an installable package for a target plugin." />
      <div className="export-grid">
        <div className="export-left">
          <Panel title="Target" className="o1">
            {plugins.loading && !plugins.data ? <Loading /> : (
              <div className="col">
                <label className="field"><span className="lab">Plugin</span>
                  <select value={plugin} onChange={(e) => setPlugin(e.target.value as PluginId)} data-testid="plugin-select">
                    {plugins.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                {profile && <div className="row"><EvidenceBadge evidence={profile.evidence} /><span className="dim">min MC {profile.minMc}</span></div>}
                {profile?.evidence === 'docs_only' && <div className="notice warn"><Icon name="alert" /><div>Formats written from documentation only — test on a staging server.</div></div>}
                <label className="field"><span className="lab">Plugin version</span>
                  <input type="text" list="pv" value={pluginVersion} onChange={(e) => setPluginVersion(e.target.value)} data-testid="plugin-version" autoComplete="off" />
                  <datalist id="pv">{profile?.versions.map((v) => <option key={v} value={v} />)}</datalist>
                </label>
                <label className="field"><span className="lab">Minecraft version</span>
                  <input type="text" list="mcv" value={mc} onChange={(e) => setMc(e.target.value)} data-testid="mc-version" autoComplete="off" />
                  <datalist id="mcv">{MC_VERSIONS.map((v) => <option key={v} value={v} />)}</datalist>
                </label>
                <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                  <label className="field" style={{ flex: 1 }}><span className="lab">Namespace</span><input type="text" value={namespace} onChange={(e) => setNamespace(e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ''))} data-testid="namespace" autoComplete="off" autoCapitalize="none" /></label>
                  <label className="field" style={{ width: 120 }}><span className="lab">Frame ticks</span><input type="number" inputMode="numeric" min={1} placeholder="auto" value={frameTime} onChange={(e) => setFrameTime(e.target.value === '' ? '' : Math.max(1, +e.target.value || 1))} /></label>
                </div>
                <Switch checked={flatIcon} onChange={setFlatIcon} testId="flat-icon" title="3D-rendered picture as inventory icon"
                  hint="The item shows a rendered PNG of the model in inventories and keeps the 3D model when worn. Turn off to show the 3D model itself as the icon." />
                <Switch checked={unverified} onChange={setUnverified} testId="allow-unverified" title="Allow unverified version" hint="Export anyway, even if this plugin version has not been verified." />
                {error && (
                  <ErrorBox error={error}>
                    {needsUnverified && !unverified && <div style={{ marginTop: 8 }}><button type="button" className="small" onClick={() => setUnverified(true)}>Enable “export anyway (unverified)”</button></div>}
                  </ErrorBox>
                )}
                <button type="button" className="primary lg block export-cta" disabled={starting || !selected.size} onClick={() => void start()} data-testid="start-export">
                  <Icon name="export" />{starting ? 'Starting…' : `Export ${allSelected ? 'all' : selected.size} cosmetic${selected.size === 1 ? '' : 's'}`}
                </button>
              </div>
            )}
          </Panel>

          <Panel title={`Cosmetics (${selected.size}/${project.cosmetics.length})`} className="o3" flush actions={
            <div className="row"><button type="button" className="small" onClick={() => setSelected(new Set(project.cosmetics.map((c) => c.id)))} data-testid="select-all">All</button><button type="button" className="small" onClick={() => setSelected(new Set())}>None</button></div>
          }>
            <div style={{ padding: '12px 12px 8px' }}><input type="search" placeholder="Filter…" aria-label="Filter cosmetics" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: '100%' }} /></div>
            <div className="cos-list" data-testid="export-cosmetic-list">
              {shown.map((c) => (
                <div key={c.id} className="cos-row">
                  <label className="nm">
                    <input type="checkbox" checked={selected.has(c.id)} onChange={() => setSelected((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })} />
                    <img className="checker pixel" src={c.iconUrl} width={28} height={28} alt="" loading="lazy" style={{ borderRadius: 6 }} />
                    <span>{c.name}</span>
                  </label>
                  <div className="acts">
                    <button type="button" className="small" title="Export only this cosmetic and download" disabled={starting} onClick={() => void start([c.id], true)}>ZIP</button>
                    {c.models > 0 && <a className="btn small" href={api.bbmodelUrl(pid, c.id)} download title="Download BBModel">BB</a>}
                    <a className="btn small" href={api.sourceUrl(pid, c.id)} download title="Download original persona ZIP">SRC</a>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <div className="export-right">
          <div className="o2 stack-gap">
            {activeId && <ExportResult key={activeId} pid={pid} eid={activeId} auto={autoDownload.current === activeId} onSettled={() => void reload()} />}
          </div>
          <div className="o4 stack-gap">
            <Panel title="Export history" flush>
              {!project.exports.length ? <EmptyState icon="export" title="No exports yet">Your finished packages will appear here.</EmptyState> : (
                <table data-testid="export-history" className="stack">
                  <thead><tr><th>Created</th><th>Target</th><th className="num">Cosmetics</th><th>Status</th><th>Result</th><th /></tr></thead>
                  <tbody>{project.exports.map((x) => (
                    <tr key={x.id} className={x.id === activeId ? 'active-row' : ''}>
                      <td data-label="Created" className="muted">{fmtDate(x.createdAt)}</td>
                      <td data-label="Target">{x.plugin} <span className="mono">{x.pluginVersion}</span> · MC <span className="mono">{x.mcVersion}</span></td>
                      <td data-label="Cosmetics" className="num">{x.cosmeticIds.length}</td>
                      <td data-label="Status"><span className={`badge ${REC_BADGE[x.status]}`}>{x.status}</span></td>
                      <td data-label="Result" className="muted">{x.summary ? Object.entries(x.summary.counts).map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`).join(', ') : x.error ?? ''}</td>
                      <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                        <div className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                          <button type="button" className="small" onClick={() => setActiveId(x.id)}>View</button>
                          {x.status === 'done' && <a className="btn small primary" href={api.exportDownloadUrl(pid, x.id)} data-testid="history-download"><Icon name="download" />Download</a>}
                        </div>
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </Panel>
            <p className="dim hint">Structural validation does not replace in-game testing. See the <Link to={`/projects/${pid}/validation`}>Validation Center</Link> for repair suggestions.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function ExportResult({ pid, eid, auto, onSettled }: { pid: string; eid: string; auto: boolean; onSettled: () => void }) {
  const toast = useToast();
  const [detail, setDetail] = useState<ExportDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const settled = useRef(false);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const d = await api.exportDetail(pid, eid);
        if (!alive) return;
        setDetail(d);
        if (d.status === 'done' || d.status === 'failed') {
          if (!settled.current) {
            settled.current = true;
            onSettled();
            if (d.status === 'done') toast.success('Export ready to download');
            else toast.error(d.error ?? 'Export failed');
            if (auto && d.status === 'done') window.location.assign(api.exportDownloadUrl(pid, eid));
          }
          return;
        }
      } catch (e) { if (alive) setError(errMsg(e)); }
      timer = setTimeout(tick, 1000);
    };
    void tick();
    return () => { alive = false; clearTimeout(timer); };
  }, [pid, eid]); // eslint-disable-line react-hooks/exhaustive-deps

  const report = detail?.report;
  const counts = useMemo(() => detail?.summary?.counts ?? {}, [detail]);
  if (error && !detail) return <ErrorBox error={error} />;
  if (!detail) return <Panel title="Export"><Loading /></Panel>;
  const running = detail.status === 'queued' || detail.status === 'running';

  return (
    <Panel title={`Export ${detail.id} — ${detail.plugin} ${detail.pluginVersion} · MC ${detail.mcVersion}`} actions={
      <div className="row"><span className={`badge ${REC_BADGE[detail.status]}`} data-testid="export-status">{detail.status}</span>
        {detail.status === 'done' && <a className="btn small primary" href={api.exportDownloadUrl(pid, detail.id)} data-testid="export-download"><Icon name="download" />Download ZIP</a>}</div>
    } flush>
      <div style={{ padding: 16 }}>
        <div className={`progress ${detail.status === 'failed' ? 'err' : ''} ${running ? 'live' : ''}`}><div style={{ width: `${Math.round((detail.status === 'done' ? 1 : detail.progress) * 100)}%` }} data-testid="export-progress" /></div>
        <div className="mono dim" style={{ marginTop: 6 }}>{running ? `${Math.round(detail.progress * 100)}% — ${detail.status}…` : `namespace ${detail.namespace} · ${detail.cosmeticIds.length} cosmetics`}</div>
        {detail.error && <div className="errbox" style={{ marginTop: 8 }}><Icon name="alert" /><div>{detail.error}</div></div>}
        {detail.summary && (
          <div className="result-summary" data-testid="export-summary">
            {Object.entries(counts).map(([k, v]) => <span key={k} className={`badge ${STATUS_BADGE[k as ReportStatus] ?? ''}`}>{v} {k.replace(/_/g, ' ')}</span>)}
            <span className={`badge ${detail.summary.validation.ok ? 'ok' : 'err'}`}>validation {detail.summary.validation.ok ? 'ok' : 'failed'}</span>
            <span className="muted">{detail.summary.validation.summary}</span>
          </div>
        )}
        {detail.status === 'done' && (
          <div className="export-done" style={{ marginTop: 14 }}>
            <span className="check-burst"><Icon name="success" size={26} /></span>
            <a className="btn primary lg" href={api.exportDownloadUrl(pid, detail.id)}><Icon name="download" />Download ZIP</a>
          </div>
        )}
      </div>
      {report && (
        <>
          <table data-testid="report-table" className="stack">
            <thead><tr><th>Cosmetic</th><th>Category</th><th>Status</th><th>Wear</th><th className="num">Files</th><th>Notes</th></tr></thead>
            <tbody>{report.reports.map((r) => (
              <tr key={r.id}>
                <td data-label="Cosmetic"><Link to={`/projects/${pid}/inspector/${r.id}`}>{r.name}</Link></td>
                <td data-label="Category">{r.category}</td>
                <td data-label="Status"><span className={`badge ${STATUS_BADGE[r.status]}`}>{r.status.replace(/_/g, ' ')}</span></td>
                <td data-label="Wear" className="mono nowrap">{r.wearMode}</td>
                <td data-label="Files" className="num" title={r.files.join('\n')}>{r.files.length}</td>
                <td data-label="Notes" className="muted">{r.dependencies.length > 0 && <span>needs {r.dependencies.join(', ')}. </span>}{r.diagnostics.map((d) => d.message).join(' ')}</td>
              </tr>
            ))}</tbody>
          </table>
          <div style={{ padding: 16, borderTop: '1px solid var(--color-divider)' }} data-testid="instructions">
            <h3 style={{ marginBottom: 6 }}>Installation instructions</h3>
            <Markdown source={report.instructions} />
          </div>
        </>
      )}
    </Panel>
  );
}
