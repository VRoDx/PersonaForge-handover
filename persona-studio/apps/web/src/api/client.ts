import type {
  Detail, ExportDetail, ExportRecord, ExportRequest, IconParams, JavaPreview, Override, PluginProfile, PoseData,
  Project, ProjectListItem, Summary,
} from './types';

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function parse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* non-JSON body */ }
    throw new ApiError(msg, res.status);
  }
  return (await res.json()) as T;
}
const get = <T,>(url: string) => fetch(url).then((r) => parse<T>(r));
const send = <T,>(method: string, url: string, body?: unknown) =>
  fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((r) => parse<T>(r));

const P = (pid: string) => `/api/projects/${pid}`;
const C = (pid: string, cid: string) => `${P(pid)}/cosmetics/${cid}`;

export const api = {
  plugins: () => get<PluginProfile[]>('/api/plugins'),
  projects: () => get<ProjectListItem[]>('/api/projects'),
  createProject: (name: string) => send<ProjectListItem>('POST', '/api/projects', { name }),
  project: (pid: string) => get<Project>(P(pid)),
  deleteProject: (pid: string) => send<{ ok: boolean }>('DELETE', P(pid)),
  cosmetic: (pid: string, cid: string) => get<Detail>(C(pid, cid)),
  deleteCosmetic: (pid: string, cid: string) => send<{ ok: boolean }>('DELETE', C(pid, cid)),
  saveAttachment: (pid: string, cid: string, body: Override | null) =>
    send<{ override: Override | null }>('PUT', `${C(pid, cid)}/attachment`, body),
  java: (pid: string, cid: string, mc: string, namespace = 'persona') =>
    get<JavaPreview>(`${C(pid, cid)}/java?mc=${encodeURIComponent(mc)}&namespace=${encodeURIComponent(namespace)}`),
  pose: (pid: string, cid: string, anim: string, fps = 20) =>
    get<PoseData>(`${C(pid, cid)}/animations/${encodeURIComponent(anim)}/pose?fps=${fps}`),
  startExport: (pid: string, body: ExportRequest) => send<ExportRecord>('POST', `${P(pid)}/exports`, body),
  exportDetail: (pid: string, eid: string) => get<ExportDetail>(`${P(pid)}/exports/${eid}`),
  exportDownloadUrl: (pid: string, eid: string) => `${P(pid)}/exports/${eid}/download`,
  bbmodelUrl: (pid: string, cid: string) => `${C(pid, cid)}/bbmodel`,
  sourceUrl: (pid: string, cid: string) => `${C(pid, cid)}/source.zip`,
  iconUrl: (pid: string, cid: string, p: Partial<IconParams>) => {
    const q = new URLSearchParams();
    const set = (k: string, v: number | undefined) => { if (v !== undefined) q.set(k, String(v)); };
    set('size', p.size); set('yaw', p.yaw); set('pitch', p.pitch); set('padding', p.padding);
    set('ambient', p.ambient); set('diffuse', p.diffuse); set('lx', p.lx); set('ly', p.ly); set('lz', p.lz); set('frame', p.frame);
    if (p.player) q.set('view', 'player');
    if (p.slim) q.set('slim', '1');
    return `${C(pid, cid)}/icon.png?${q.toString()}`;
  },
};

/** Uploads one file with XHR so progress events are available. */
export function uploadFile(
  pid: string, file: File, onProgress: (frac: number) => void,
): Promise<{ added: Summary[]; errors: { file: string; error: string }[] }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${P(pid)}/uploads`);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      try {
        const j = JSON.parse(xhr.responseText);
        if (xhr.status >= 400) reject(new ApiError(j.error ?? `HTTP ${xhr.status}`, xhr.status));
        else { onProgress(1); resolve(j); }
      } catch { reject(new ApiError(`HTTP ${xhr.status}`, xhr.status)); }
    };
    xhr.onerror = () => reject(new ApiError('Network error', 0));
    const fd = new FormData();
    fd.append('file', file, file.name);
    xhr.send(fd);
  });
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
