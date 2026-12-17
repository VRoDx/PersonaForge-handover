import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errMsg, uploadFile } from '../api/client';
import type { Summary } from '../api/types';
import { useProject } from '../components/hooks';
import { useToast } from '../components/toast';
import { CategoryBadge, ContentBadges, Icon, PageHead, Panel } from '../components/ui';

interface Item {
  key: number; file: File; progress: number; state: 'queued' | 'uploading' | 'done' | 'failed';
  added: Summary[]; errors: { file: string; error: string }[]; failure?: string;
}
let counter = 0;

export function UploadPage() {
  const { pid = '' } = useParams();
  const { reload } = useProject();
  const toast = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const patch = (key: number, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));

  async function run(files: File[]) {
    const fresh: Item[] = files.map((file) => ({ key: ++counter, file, progress: 0, state: 'queued', added: [], errors: [] }));
    setItems((xs) => [...fresh, ...xs]);
    for (const it of fresh) {
      patch(it.key, { state: 'uploading' });
      try {
        const res = await uploadFile(pid, it.file, (f) => patch(it.key, { progress: f }));
        patch(it.key, { state: 'done', progress: 1, added: res.added, errors: res.errors });
        if (res.added.length) toast.success(`${res.added.length} cosmetic${res.added.length === 1 ? '' : 's'} imported from ${it.file.name}`);
        else toast.error(`No cosmetics found in ${it.file.name}`);
      } catch (e) {
        patch(it.key, { state: 'failed', failure: errMsg(e) });
        toast.error(`Upload failed: ${errMsg(e)}`);
      }
    }
    await reload();
  }

  const total = items.reduce((n, i) => n + i.added.length, 0);
  return (
    <div className="page">
      <PageHead title="Upload" sub="Persona ZIPs (one cosmetic each), a bundle ZIP with many of them, or a Java resource pack / ItemsAdder pack." />
      <div
        className={`dropzone ${over ? 'over' : ''}`} data-testid="dropzone"
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const fs = [...e.dataTransfer.files]; if (fs.length) void run(fs); }}
      >
        <div className="dz-icon"><Icon name="upload" /></div>
        <h2><span className="hint-mouse">Drag &amp; drop ZIP files here</span><span className="hint-touch">Add your persona ZIPs</span></h2>
        <p className="muted">.zip, .mcpack, a bundle of several personas — or a Java pack (models + textures + .mcmeta animations)</p>
        <button type="button" className="primary lg" onClick={() => input.current?.click()}><Icon name="folder" />Choose files…</button>
        <input ref={input} type="file" multiple accept=".zip,.mcpack,.zip.persona,application/zip" hidden data-testid="file-input"
          onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void run(fs); }} />
      </div>

      {items.length > 0 && (
        <div className="stack-gap">
          <div className="row"><h2>Uploads</h2><span className="badge ok">{total} cosmetics added</span><span className="spacer" /><Link className="btn primary" to={`/projects/${pid}/library`}>Open library →</Link></div>
          {items.map((it) => (
            <Panel key={it.key} className="upload-item" title={<span className="name">{it.file.name} <span className="dim mono">{(it.file.size / 1024 / 1024).toFixed(2)} MB</span></span>}
              actions={<span className={`badge ${it.state === 'done' ? 'ok' : it.state === 'failed' ? 'err' : 'info'}`}>{it.state}</span>}>
              <div className={`progress ${it.state === 'failed' ? 'err' : ''} ${it.state === 'uploading' ? 'live' : ''}`}><div style={{ width: `${Math.round(it.progress * 100)}%` }} /></div>
              <div className="mono dim" style={{ margin: '6px 0 8px' }}>{Math.round(it.progress * 100)}%{it.state === 'uploading' && it.progress >= 1 ? ' — processing…' : ''}</div>
              {it.failure && <div className="errbox"><Icon name="alert" /><div>{it.failure}</div></div>}
              {it.errors.map((e, i) => <div key={i} className="errbox" style={{ marginBottom: 4 }}><Icon name="alert" /><div><b>{e.file}</b>: {e.error}</div></div>)}
              {it.added.length > 0 && (
                <div data-testid="added-list" style={{ margin: '0 -16px -16px' }}>
                  <div style={{ padding: '4px 16px' }}><h3>Added ({it.added.length})</h3></div>
                  <table className="added">
                    <tbody>
                      {it.added.map((c) => (
                        <tr key={c.id}>
                          <td style={{ width: 52 }}><img className="checker pixel" src={c.iconUrl} width={36} height={36} alt="" loading="lazy" style={{ borderRadius: 8 }} /></td>
                          <td><Link to={`/projects/${pid}/inspector/${c.id}`}>{c.name}</Link></td>
                          <td><CategoryBadge category={c.category} /></td>
                          <td><div className="row" style={{ gap: 4 }}><ContentBadges s={c} /></div></td>
                          <td className="num">{c.warnings > 0 && <span className="warn-text">{c.warnings} warn</span>} {c.errors > 0 && <span className="err-text">{c.errors} err</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
