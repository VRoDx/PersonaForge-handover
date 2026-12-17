import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useMatch } from 'react-router-dom';
import { ProjectProvider, useProject } from './components/hooks';
import { ToastProvider } from './components/toast';
import { BrandMark, EmptyState, Icon, Sheet } from './components/ui';
import { Dashboard } from './pages/Dashboard';
import { UploadPage } from './pages/Upload';
import { LibraryPage } from './pages/Library';
import { InspectorPage } from './pages/Inspector';
import { EditorPage } from './pages/Editor';
import { AnimationPage } from './pages/Animation';
import { IconStudioPage } from './pages/IconStudio';
import { ValidationPage } from './pages/Validation';
import { ExportPage } from './pages/Export';

interface Tool { to: string; label: string; icon: string; hint: string }
const PRIMARY: Tool[] = [
  { to: 'upload', label: 'Upload', icon: 'upload', hint: 'Add persona ZIPs' },
  { to: 'library', label: 'Library', icon: 'library', hint: 'Browse cosmetics' },
  { to: 'export', label: 'Export', icon: 'export', hint: 'Build a plugin package' },
];
const MORE: Tool[] = [
  { to: 'inspector', label: 'Inspector', icon: 'inspect', hint: 'Metadata, textures, files' },
  { to: 'editor', label: '3D Editor', icon: 'cube', hint: 'Orbit, attach, convert' },
  { to: 'animation', label: 'Animation', icon: 'anim', hint: 'Timeline & keyframes' },
  { to: 'icons', label: 'Icons', icon: 'icon', hint: 'Render item icons' },
  { to: 'validation', label: 'Validate', icon: 'check', hint: 'Java conversion checks' },
];
const SECTION_LABEL = Object.fromEntries([...PRIMARY, ...MORE].map((t) => [t.to, t.label]));

function usePid() {
  return useMatch('/projects/:pid/*')?.params.pid;
}

function Sidebar({ collapsed, toggle }: { collapsed: boolean; toggle: () => void }) {
  const pid = usePid();
  const link = (t: Tool, base: string) => (
    <NavLink key={t.to} to={`${base}/${t.to}`} className="nav-link" title={t.label}><Icon name={t.icon} /><span>{t.label}</span></NavLink>
  );
  return (
    <nav className="sidebar" aria-label="Primary">
      <Link to="/" className="brand" aria-label="Persona Studio home"><BrandMark /><span>Persona Studio<small>Bedrock → Java</small></span></Link>
      <NavLink to="/" end className="nav-link" title="Dashboard"><Icon name="dash" /><span>Dashboard</span></NavLink>
      {pid && <div className="nav-label">Project</div>}
      {pid && PRIMARY.map((t) => link(t, `/projects/${pid}`))}
      {pid && <div className="nav-label">Tools</div>}
      {pid && MORE.map((t) => link(t, `/projects/${pid}`))}
      <div className="grow" />
      <button type="button" className="collapse-btn" onClick={toggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}><Icon name="chevrons" /><span>Collapse</span></button>
    </nav>
  );
}

function TabBar() {
  const pid = usePid();
  const loc = useLocation();
  const [more, setMore] = useState(false);
  const close = useCallback(() => setMore(false), []);
  useEffect(() => { setMore(false); }, [loc.pathname]);
  if (!pid) return null;
  const section = loc.pathname.split('/')[3];
  const moreActive = MORE.some((t) => t.to === section);
  return (
    <>
      <nav className="tabbar" aria-label="Primary">
        <NavLink to="/" end><span className="ico"><Icon name="dash" /></span>Dashboard</NavLink>
        {PRIMARY.map((t) => <NavLink key={t.to} to={`/projects/${pid}/${t.to}`}><span className="ico"><Icon name={t.icon} /></span>{t.label}</NavLink>)}
        <button type="button" className={moreActive || more ? 'active' : ''} onClick={() => setMore(true)} aria-haspopup="dialog" aria-expanded={more} data-testid="tab-more"><span className="ico"><Icon name="more" /></span>More</button>
      </nav>
      <Sheet open={more} onClose={close} title="Tools">
        <div className="sheet-grid" data-testid="more-sheet">
          {MORE.map((t) => (
            <NavLink key={t.to} to={`/projects/${pid}/${t.to}`} className="sheet-link" onClick={close}>
              <span className="ico"><Icon name={t.icon} /></span>
              <span className="txt"><b>{t.label}</b><small>{t.hint}</small></span>
            </NavLink>
          ))}
        </div>
      </Sheet>
    </>
  );
}

function ProjectShell() {
  return (
    <ProjectProvider>
      <ProjectBar />
      <div className="content" id="main"><Outlet /></div>
    </ProjectProvider>
  );
}

function ProjectBar() {
  const { project } = useProject();
  const loc = useLocation();
  const section = SECTION_LABEL[loc.pathname.split('/')[3]] ?? 'Project';
  return (
    <header className="appbar">
      <Link to="/" className="icon-btn ghost btn back" aria-label="Back to projects"><Icon name="back" /></Link>
      <div className="titles"><b>{project.name}</b><span>{section} · {project.cosmetics.length} cosmetics</span></div>
      <div className="chips">
        <span className="badge">{project.cosmetics.length} cosmetics</span>
        <span className="badge">{project.exports.length} exports</span>
        <span className="badge mono">{project.id}</span>
      </div>
    </header>
  );
}

function HomeShell() {
  return (
    <>
      <header className="appbar">
        <div className="appbar-brand"><BrandMark size={30} /></div>
        <div className="titles"><b>Persona Studio</b><span>Bedrock persona → Java plugin packages</span></div>
      </header>
      <div className="content" id="main"><Dashboard /></div>
    </>
  );
}

export function App() {
  const [collapsed, setCollapsed] = useState(() => {
    try { const v = localStorage.getItem('ps.sidebar'); if (v) return v === '1'; } catch { /* storage unavailable */ }
    return window.innerWidth < 1200;
  });
  const toggle = () => setCollapsed((c) => { try { localStorage.setItem('ps.sidebar', c ? '0' : '1'); } catch { /* ignore */ } return !c; });
  return (
    <ToastProvider>
      <a className="skip-link" href="#main">Skip to content</a>
      <div className={`shell ${collapsed ? 'is-collapsed' : ''}`}>
        <Sidebar collapsed={collapsed} toggle={toggle} />
        <div className="main">
          <Routes>
            <Route path="/" element={<HomeShell />} />
            <Route path="/projects/:pid" element={<ProjectShell />}>
              <Route index element={<Navigate to="library" replace />} />
              <Route path="upload" element={<UploadPage />} />
              <Route path="library" element={<LibraryPage />} />
              <Route path="inspector/:cid?" element={<InspectorPage />} />
              <Route path="editor/:cid?" element={<EditorPage />} />
              <Route path="animation/:cid?" element={<AnimationPage />} />
              <Route path="icons/:cid?" element={<IconStudioPage />} />
              <Route path="validation" element={<ValidationPage />} />
              <Route path="export" element={<ExportPage />} />
            </Route>
            <Route path="*" element={<div className="content"><div className="page"><EmptyState icon="alert" title="Page not found" action={<Link className="btn primary" to="/">Back to dashboard</Link>}>That page does not exist.</EmptyState></div></div>} />
          </Routes>
          <TabBar />
        </div>
      </div>
    </ToastProvider>
  );
}
