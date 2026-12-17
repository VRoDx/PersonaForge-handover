import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, errMsg } from '../api/client';
import { useProject } from '../components/hooks';
import { useToast } from '../components/toast';
import { CATEGORY_LABEL, CategoryBadge, ContentBadges, EmptyState, ErrorBox, Icon, PageHead } from '../components/ui';

export function LibraryPage() {
  const { pid = '' } = useParams();
  const { project, reload } = useProject();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [content, setContent] = useState('all');
  const [issues, setIssues] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const categories = useMemo(() => [...new Set(project.cosmetics.map((c) => c.category))].sort(), [project.cosmetics]);
  const list = project.cosmetics.filter((c) => {
    if (q && !`${c.name} ${c.officialTitle ?? ''} ${c.id} ${c.sourceZip}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (cat !== 'all' && c.category !== cat) return false;
    if (content === 'reconstructed' ? !c.reconstructed : content === 'animated' ? !c.animated : content !== 'all' && c.content !== content) return false;
    if (issues && !(c.warnings || c.errors)) return false;
    return true;
  });

  async function del(id: string, name: string) {
    if (!window.confirm(`Remove "${name}" from the project?`)) return;
    try { await api.deleteCosmetic(pid, id); await reload(); toast.success(`Removed “${name}”`); } catch (e) { setErr(errMsg(e)); toast.error(errMsg(e)); }
  }

  return (
    <div className="page">
      <PageHead title="Library" sub={<span data-testid="library-count">{list.length} of {project.cosmetics.length} cosmetics</span>}>
        {project.cosmetics.length > 0 && <Link className="btn primary" to={`/projects/${pid}/export`}><Icon name="export" />Export</Link>}
        <Link className="btn" to={`/projects/${pid}/upload`}><Icon name="upload" />Upload</Link>
      </PageHead>
      {project.cosmetics.length > 0 && (
        <div className="filters" role="search">
          <div className="search">
            <Icon name="search" />
            <input type="search" placeholder="Search name, id, zip…" aria-label="Search cosmetics" value={q} onChange={(e) => setQ(e.target.value)} data-testid="library-search" />
          </div>
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category" data-testid="library-category">
            <option value="all">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c] ?? c}</option>)}
          </select>
          <select value={content} onChange={(e) => setContent(e.target.value)} aria-label="Content type" data-testid="library-content">
            <option value="all">All content</option>
            <option value="geometry">Geometry</option>
            <option value="texture_only">Texture-only</option>
            <option value="animation_only">Animation-only</option>
            <option value="reconstructed">Reconstructed</option>
            <option value="animated">Animated texture</option>
          </select>
          <label className="check"><input type="checkbox" checked={issues} onChange={(e) => setIssues(e.target.checked)} />With issues</label>
        </div>
      )}
      {err && <ErrorBox error={err} />}
      {!project.cosmetics.length ? (
        <div className="panel"><EmptyState icon="upload" title="Your library is empty" action={<Link className="btn primary lg" to={`/projects/${pid}/upload`}><Icon name="upload" />Upload cosmetics</Link>}>Add persona ZIPs, a bundle, or a Java pack to see every cosmetic here with its 3D, animation and export status.</EmptyState></div>
      ) : !list.length ? (
        <div className="panel"><EmptyState icon="search" title="No matches" action={<button type="button" onClick={() => { setQ(''); setCat('all'); setContent('all'); setIssues(false); }}>Clear filters</button>}>No cosmetics match the current filters.</EmptyState></div>
      ) : (
        <div className="cards">
          {list.map((c, i) => (
            <div className="card lift" key={c.id} data-testid="cosmetic-card" style={{ ['--i' as string]: Math.min(i, 14) }}>
              <button type="button" className="small danger icon-btn del" aria-label={`Remove ${c.name}`} title="Remove" onClick={() => void del(c.id, c.name)}><Icon name="trash" /></button>
              <Link to={`/projects/${pid}/inspector/${c.id}`} className="thumb checker" aria-label={`Inspect ${c.name}`}>
                <img src={c.iconUrl} alt={c.name} loading="lazy" />
              </Link>
              <div className="meta">
                <span className="name" title={c.name}>{c.name}</span>
                <div className="tags">
                  <CategoryBadge category={c.category} />
                  <ContentBadges s={c} />
                </div>
                <div className="stats">
                  <span className={c.warnings ? 'warn-text' : 'dim'}>⚠ {c.warnings}</span>
                  <span className={c.errors ? 'err-text' : 'dim'}>✕ {c.errors}</span>
                  <span className="dim">{c.models}m · {c.textures}t{c.animations ? ` · ${c.animations}a` : ''}</span>
                </div>
              </div>
              <div className="actions">
                <Link className="btn small" to={`/projects/${pid}/inspector/${c.id}`}>Inspect</Link>
                {c.models > 0 && <Link className="btn small" to={`/projects/${pid}/editor/${c.id}`}>3D</Link>}
                {c.animations > 0 && <Link className="btn small" to={`/projects/${pid}/animation/${c.id}`}>Anim</Link>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
