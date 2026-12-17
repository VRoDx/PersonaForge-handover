import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api, errMsg } from '../api/client';
import type { Detail, Project, Summary } from '../api/types';
import { EmptyState, ErrorBox, Loading } from './ui';

export interface Async<T> { data?: T; error?: string; loading: boolean; reload: () => void; set: (v: T) => void }

/** Runs `fn` whenever `deps` change; ignores stale responses. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): Async<T> {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let alive = true;
    setState((s) => ({ data: s.data, loading: true }));
    fnRef.current().then(
      (data) => alive && setState({ data, loading: false }),
      (e) => alive && setState({ error: errMsg(e), loading: false }),
    );
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1), set: (data) => setState({ data, loading: false }) };
}

interface ProjectCtx { project: Project; reload: () => Promise<void>; byId: Map<string, Summary> }
const Ctx = createContext<ProjectCtx | null>(null);
export const useProject = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useProject outside provider');
  return c;
};

export function ProjectProvider({ children }: { children: ReactNode }) {
  const { pid = '' } = useParams();
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try { setProject(await api.project(pid)); setError(null); } catch (e) { setError(errMsg(e)); }
  }, [pid]);
  useEffect(() => { setProject(null); setError(null); void reload(); }, [reload]);
  if (error) return <div className="content"><div className="page"><ErrorBox error={error} /><p><a href="/">Back to dashboard</a></p></div></div>;
  if (!project) return <div className="content"><div className="page"><Loading label="Loading project…" /></div></div>;
  return <Ctx.Provider value={{ project, reload, byId: new Map(project.cosmetics.map((c) => [c.id, c])) }}>{children}</Ctx.Provider>;
}

const detailCache = new Map<string, Promise<Detail>>();
export const invalidateDetail = (pid: string, cid: string) => detailCache.delete(`${pid}/${cid}`);
export function loadDetail(pid: string, cid: string): Promise<Detail> {
  const key = `${pid}/${cid}`;
  let p = detailCache.get(key);
  if (!p) {
    p = api.cosmetic(pid, cid);
    p.catch(() => detailCache.delete(key));
    detailCache.set(key, p);
  }
  return p;
}
export function useDetail(pid: string, cid: string) {
  return useAsync(() => loadDetail(pid, cid), [pid, cid]);
}

const lastKey = (pid: string) => `ps.cosmetic.${pid}`;
export const rememberCosmetic = (pid: string, cid: string) => { try { localStorage.setItem(lastKey(pid), cid); } catch { /* storage unavailable */ } };

/** Wraps a per-cosmetic tool route: resolves :cid (redirecting to the last used / a suitable one) and loads its detail. */
export function CosmeticTool({ tool, prefer, children }: {
  tool: string;
  prefer?: (s: Summary) => boolean;
  children: (d: Detail, summary: Summary | undefined) => ReactNode;
}) {
  const { pid = '', cid } = useParams();
  const { project, byId } = useProject();
  if (!cid) {
    const remembered = (() => { try { return localStorage.getItem(lastKey(pid)); } catch { return null; } })();
    const rs = remembered ? byId.get(remembered) : undefined;
    const target = (rs && (!prefer || prefer(rs)) ? rs : project.cosmetics.find((c) => !prefer || prefer(c))) ?? project.cosmetics[0];
    if (!target) return <div className="page"><EmptyState icon="upload" title="No cosmetics yet" action={<Link className="btn primary" to={`/projects/${pid}/upload`}>Upload persona ZIPs</Link>}>Upload persona ZIPs to use this tool.</EmptyState></div>;
    return <Navigate to={`/projects/${pid}/${tool}/${target.id}`} replace />;
  }
  return <CosmeticLoader key={cid} pid={pid} cid={cid}>{(d) => children(d, byId.get(cid))}</CosmeticLoader>;
}

function CosmeticLoader({ pid, cid, children }: { pid: string; cid: string; children: (d: Detail) => ReactNode }) {
  const { data, error, loading } = useDetail(pid, cid);
  useEffect(() => { rememberCosmetic(pid, cid); }, [pid, cid]);
  if (error) return <div className="page"><ErrorBox error={error} /></div>;
  if (!data || loading) return <div className="page"><Loading label="Loading cosmetic…" /></div>;
  return <>{children(data)}</>;
}

/** Dropdown that swaps the :cid in the current tool route. */
export function CosmeticSelect({ tool, cid, filter }: { tool: string; cid: string; filter?: (s: Summary) => boolean }) {
  const { project } = useProject();
  const nav = useNavigate();
  const list = project.cosmetics.filter((c) => c.id === cid || !filter || filter(c));
  return (
    <select value={cid} onChange={(e) => nav(`/projects/${project.id}/${tool}/${e.target.value}`)} aria-label="Cosmetic" style={{ maxWidth: 240 }} data-testid="cosmetic-select">
      {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}
