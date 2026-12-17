import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, errMsg } from '../api/client';
import type { JavaPreview, Summary } from '../api/types';
import { useAsync, useProject } from '../components/hooks';
import { DiagList, EmptyState, ErrorBox, Icon, Loading, PageHead, Panel } from '../components/ui';
import { javaSuggestions, reportSuggestions } from '../lib/repair';
import { MC_VERSIONS } from './Editor';
import { STATUS_BADGE } from './Export';

const PAGE = 20;
type Entry = { j?: JavaPreview; error?: string; loading?: boolean };

export function ValidationPage() {
  const { pid = '' } = useParams();
  const { project } = useProject();
  const [mc, setMc] = useState(MC_VERSIONS[0]);
  const [page, setPage] = useState(0);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [cache, setCache] = useState<Record<string, Entry>>({});
  const inflight = useRef(new Set<string>());
  const key = (cid: string) => `${mc}/${cid}`;

  const load = (cid: string) => {
    const k = key(cid);
    if (inflight.current.has(k)) return Promise.resolve();
    inflight.current.add(k);
    setCache((c) => ({ ...c, [k]: { loading: true } }));
    return api.java(pid, cid, mc).then(
      (j) => setCache((c) => ({ ...c, [k]: { j } })),
      (e) => setCache((c) => ({ ...c, [k]: { error: errMsg(e) } })),
    ).finally(() => inflight.current.delete(k));
  };
  const loadMany = async (ids: string[]) => {
    const queue = ids.filter((id) => !cache[key(id)]?.j);
    await Promise.all(Array.from({ length: 4 }, async () => { for (let id = queue.shift(); id; id = queue.shift()) await load(id); }));
  };

  const rows: Summary[] = useMemo(() => {
    if (!onlyIssues) return project.cosmetics;
    return project.cosmetics.filter((c) => {
      const j = cache[`${mc}/${c.id}`]?.j;
      return !j || j.diagnostics.length > 0 || j.wearMode === 'not_wearable' || (j.wearable?.stats.approximatedRotations ?? 0) > 0 || j.unwornParts.length > 0;
    });
  }, [project.cosmetics, onlyIssues, cache, mc]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const visible = rows.slice(cur * PAGE, cur * PAGE + PAGE);
  const visibleKey = visible.map((v) => v.id).join(',');
  useEffect(() => { void loadMany(visible.map((v) => v.id)); }, [visibleKey, mc]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(0); }, [mc, onlyIssues]);

  const loadedCount = project.cosmetics.filter((c) => cache[key(c.id)]?.j).length;
  const latest = project.exports.find((e) => e.status === 'done');
  const exp = useAsync(() => (latest ? api.exportDetail(pid, latest.id) : Promise.resolve(null)), [pid, latest?.id]);

  return (
    <div className="page">
      <PageHead title="Validation Center" sub="Java conversion preview per cosmetic and the latest export’s structural validation.">
        <select aria-label="Minecraft version" value={mc} onChange={(e) => setMc(e.target.value)} data-testid="val-mc">{MC_VERSIONS.map((v) => <option key={v} value={v}>Minecraft {v}</option>)}</select>
        <label className="check"><input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />Issues only</label>
        <button type="button" className="primary" onClick={() => void loadMany(project.cosmetics.map((c) => c.id))} data-testid="validate-all"><Icon name="check" />Validate all ({loadedCount}/{project.cosmetics.length})</button>
      </PageHead>
      {!project.cosmetics.length && <div className="panel"><EmptyState icon="check" title="Nothing to validate yet" action={<Link className="btn primary" to={`/projects/${pid}/upload`}>Upload persona ZIPs</Link>}>Validation checks how each cosmetic converts to Java.</EmptyState></div>}

      <Panel title={`Java preview — Minecraft ${mc}`} flush>
        <table data-testid="val-table" className="val-stack">
          <thead><tr><th>Cosmetic</th><th>Wear mode</th><th className="num">Elem</th><th className="num">Exact</th><th className="num">Approx</th><th className="num">Max err</th><th className="num">Dropped</th><th>Unworn</th><th className="num">Diag</th><th /></tr></thead>
          <tbody>
            {visible.map((c) => {
              const e = cache[key(c.id)];
              const j = e?.j;
              const st = j?.wearable?.stats ?? j?.display?.stats;
              const diags = j ? [...j.diagnostics, ...(j.wearable?.diagnostics ?? []), ...(j.display?.diagnostics ?? [])] : [];
              const sug = j ? javaSuggestions(j) : [];
              const isOpen = open === c.id;
              return (
                <Fragment key={c.id}>
                  <tr style={{ cursor: 'pointer' }} tabIndex={0} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : c.id)} onKeyDown={(ev) => { if (ev.key === 'Enter' && ev.target === ev.currentTarget) setOpen(isOpen ? null : c.id); }} data-testid="val-row">
                    <td><div className="row" style={{ flexWrap: 'nowrap' }}><img className="checker pixel" src={c.iconUrl} width={28} height={28} alt="" loading="lazy" style={{ borderRadius: 6 }} /><Link to={`/projects/${pid}/inspector/${c.id}`} onClick={(ev) => ev.stopPropagation()}>{c.name}</Link></div></td>
                    <td data-label="Wear mode">{!e || e.loading ? <span className="spinner" /> : e.error ? <span className="err-text" title={e.error}>error</span> : <span className={`badge ${j!.wearMode === 'not_wearable' ? 'warn' : 'ok'}`}>{j!.wearMode}</span>}</td>
                    <td data-label="Elements" className="num">{st?.elements ?? '—'}</td>
                    <td data-label="Exact" className="num">{st?.exactRotations ?? '—'}</td>
                    <td data-label="Approx" className="num" style={{ color: st?.approximatedRotations ? 'var(--color-warning)' : undefined }}>{st?.approximatedRotations ?? '—'}</td>
                    <td data-label="Max err" className="num">{st ? st.maxRotationErrorPx : '—'}</td>
                    <td data-label="Dropped" className="num" style={{ color: st?.droppedFaces ? 'var(--color-warning)' : undefined }}>{st?.droppedFaces ?? '—'}</td>
                    <td data-label="Unworn">{j?.unwornParts.map((p) => <span key={p} className="badge warn" style={{ marginRight: 3 }}>{p}</span>)}</td>
                    <td data-label="Diagnostics" className="num">{j ? diags.length : '—'}</td>
                    <td className="dim chev" aria-hidden="true">{isOpen ? '▾' : '▸'}</td>
                  </tr>
                  {isOpen && (
                    <tr className="detail-row"><td colSpan={10} style={{ background: 'var(--color-bg-raised)' }}>
                      {e?.error && <ErrorBox error={e.error} />}
                      {j && <>
                        <DiagList items={diags} empty="No diagnostics for this version." />
                        {sug.length > 0 && <div style={{ padding: '12px 16px' }}><h3 style={{ marginBottom: 4 }}>Suggested repairs</h3><ul style={{ margin: 0, paddingLeft: 18 }}>{sug.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
                        {!sug.length && !diags.length && <div className="muted" style={{ padding: '12px 16px' }}>Nothing to repair.</div>}
                      </>}
                    </td></tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        <div className="row" style={{ padding: 12, justifyContent: 'space-between' }}>
          <span className="muted">{rows.length} cosmetics · page {cur + 1}/{pages}</span>
          <span className="row"><button type="button" disabled={cur === 0} onClick={() => setPage(cur - 1)}>← Prev</button><button type="button" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} data-testid="val-next">Next →</button></span>
        </div>
      </Panel>

      <div>
        <Panel title={latest ? `Latest export validation — ${latest.plugin} ${latest.pluginVersion} · MC ${latest.mcVersion}` : 'Latest export validation'} actions={latest && <Link className="btn small" to={`/projects/${pid}/export`}>Export Center</Link>} flush>
          {!latest ? <div className="center-msg">No completed export yet. <Link to={`/projects/${pid}/export`}>Run an export</Link> to see structural validation.</div>
            : exp.loading && !exp.data ? <Loading /> : exp.error ? <ErrorBox error={exp.error} /> : exp.data?.report && (
              <div>
                <div className="row" style={{ padding: 12 }} data-testid="export-validation">
                  <span className={`badge ${exp.data.report.validation.ok ? 'ok' : 'err'}`}>{exp.data.report.validation.ok ? 'passed' : 'failed'}</span>
                  <span>{exp.data.report.validation.summary}</span>
                </div>
                {exp.data.report.validation.issues.length > 0 && (
                  <table className="stack">
                    <thead><tr><th>Level</th><th>Cosmetic</th><th>File</th><th>Message</th></tr></thead>
                    <tbody>{exp.data.report.validation.issues.map((i, n) => (
                      <tr key={n}><td data-label="Level"><span className={`badge ${i.level === 'error' ? 'err' : 'warn'}`}>{i.level}</span></td><td data-label="Cosmetic" className="mono">{i.cosmetic ?? '—'}</td><td data-label="File" className="mono dim">{i.file ?? '—'}</td><td data-label="Message">{i.message}</td></tr>
                    ))}</tbody>
                  </table>
                )}
                <div style={{ padding: '16px 16px 8px' }}><h3>Per-cosmetic status &amp; repair suggestions</h3></div>
                <table data-testid="export-status-table" className="stack">
                  <thead><tr><th>Cosmetic</th><th>Status</th><th>Wear mode</th><th>Suggestions</th></tr></thead>
                  <tbody>{exp.data.report.reports.map((r) => {
                    const s = reportSuggestions(r);
                    return (
                      <tr key={r.id}>
                        <td data-label="Cosmetic"><Link to={`/projects/${pid}/inspector/${r.id}`}>{r.name}</Link></td>
                        <td data-label="Status"><span className={`badge ${STATUS_BADGE[r.status]}`}>{r.status.replace(/_/g, ' ')}</span></td>
                        <td data-label="Wear mode" className="mono">{r.wearMode}</td>
                        <td data-label="Suggest">{s.length ? <ul style={{ margin: 0, paddingLeft: 16 }}>{s.map((x, i) => <li key={i}>{x}</li>)}</ul> : <span className="dim">—</span>}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            )}
        </Panel>
      </div>
    </div>
  );
}
