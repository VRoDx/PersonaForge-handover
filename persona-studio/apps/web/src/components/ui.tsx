import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { Content, Diagnostic, Evidence, Summary } from '../api/types';

export function Icon({ name, size }: { name: string; size?: number }) {
  const p: Record<string, ReactNode> = {
    dash: <><rect x="3" y="3" width="7" height="9" rx="2" /><rect x="14" y="3" width="7" height="5" rx="2" /><rect x="14" y="12" width="7" height="9" rx="2" /><rect x="3" y="16" width="7" height="5" rx="2" /></>,
    upload: <><path d="M12 16V4" /><path d="M7 9l5-5 5 5" /><path d="M4 20h16" /></>,
    library: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>,
    inspect: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>,
    cube: <><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" /></>,
    anim: <><circle cx="12" cy="5" r="2" /><path d="M12 8v6M7 11l5-1 5 1M9 21l3-7 3 7" /></>,
    icon: <><rect x="3" y="3" width="18" height="18" rx="4" /><circle cx="9" cy="9" r="1.5" /><path d="M21 16l-5-5-8 8" /></>,
    check: <><path d="M20 6L9 17l-5-5" /></>,
    export: <><path d="M12 4v12" /><path d="M7 11l5 5 5-5" /><path d="M4 20h16" /></>,
    more: <><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></>,
    back: <><path d="M15 18l-6-6 6-6" /></>,
    chevrons: <><path d="M13 17l-5-5 5-5" /><path d="M19 17l-5-5 5-5" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    trash: <><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 13h10l1-13" /></>,
    close: <><path d="M6 6l12 12M18 6L6 18" /></>,
    search: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>,
    download: <><path d="M12 4v12" /><path d="M7 11l5 5 5-5" /><path d="M5 20h14" /></>,
    play: <><path d="M7 4l13 8-13 8z" /></>,
    pause: <><path d="M8 5v14M16 5v14" /></>,
    rewind: <><path d="M6 5v14" /><path d="M20 5L9 12l11 7z" /></>,
    alert: <><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18.5v.01" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" /></>,
    success: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l3 3 5-6" /></>,
    sparkle: <><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M19 17v4M17 19h4" /></>,
    eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
    eyeoff: <><path d="M3 3l18 18" /><path d="M10.6 6.1A9.7 9.7 0 0112 6c6 0 10 6 10 6a17 17 0 01-3.2 3.9M6.6 7.6A17 17 0 002 12s4 7 10 7a9.6 9.6 0 004.3-1" /></>,
    layers: <><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /></>,
    folder: <><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" /></>,
  };
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={size ? { width: size, height: size } : undefined}>{p[name]}</svg>;
}

export function BrandMark({ size = 36 }: { size?: number }) {
  const id = useId();
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--color-violet-400)" /><stop offset="1" stopColor="var(--color-cyan-400)" /></linearGradient></defs>
      <rect width="32" height="32" rx="9" fill="var(--color-ink-850)" stroke="var(--color-border-strong)" />
      <path d="M16 5.5l8.5 4.9v10.2L16 25.5l-8.5-4.9V10.4z" fill={`url(#${id})`} />
      <path d="M16 15.5l8.5-5M16 15.5v10M16 15.5l-8.5-5" stroke="var(--color-ink-950)" strokeWidth="1.4" fill="none" />
    </svg>
  );
}

export function Spinner({ label }: { label?: string }) {
  return <span className="row" style={{ gap: 8 }}><span className="spinner" />{label && <span className="muted">{label}</span>}</span>;
}
export const Loading = ({ label = 'Loading…' }: { label?: string }) => (
  <div className="loading" role="status" aria-live="polite">
    <div className="skeleton sk-line w1" /><div className="skeleton sk-line w2" /><div className="skeleton sk-block" /><div className="skeleton sk-line w3" />
    <span className="sr-only">{label}</span>
  </div>
);
export const ErrorBox = ({ error, children }: { error: unknown; children?: ReactNode }) => (
  <div className="errbox" role="alert"><Icon name="alert" /><div>{error instanceof Error ? error.message : String(error)}{children}</div></div>
);

export function EmptyState({ icon = 'sparkle', title, children, action }: { icon?: string; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="center-msg empty">
      <div className="empty-icon"><Icon name={icon} /></div>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function PageHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div className="titles"><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

export function Panel({ title, actions, children, flush, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={`panel ${flush ? 'flush' : ''} ${className ?? ''}`}>
      {title !== undefined && <header><h3>{title}</h3>{actions}</header>}
      <div className="body">{children}</div>
    </section>
  );
}

export const CATEGORY_LABEL: Record<string, string> = {
  head: 'Head', face: 'Face', back: 'Back', body: 'Body', legs: 'Legs', feet: 'Feet', arms: 'Arms', full_body: 'Full body', held: 'Held', emote: 'Emote',
};
export const CategoryBadge = ({ category }: { category: string }) => (
  <span className={`badge cat cat-${category}`}>{CATEGORY_LABEL[category] ?? category}</span>
);

export function ContentBadges({ s }: { s: Pick<Summary, 'content' | 'reconstructed' | 'animated'> }) {
  const label: Partial<Record<Content, string>> = { texture_only: 'texture-only', animation_only: 'animation-only', empty: 'empty' };
  return (
    <>
      {label[s.content] && <span className={`badge ${s.content === 'empty' ? 'err' : 'warn'}`}>{label[s.content]}</span>}
      {s.reconstructed && <span className="badge info" title="Geometry synthesised from textures/metadata">reconstructed</span>}
      {s.animated && <span className="badge accent" title="Animated texture">animated</span>}
    </>
  );
}

export const EVIDENCE_LABEL: Record<Evidence, string> = { jar_verified: 'JAR verified', source_verified: 'Source verified', docs_only: 'Docs only' };
export const EVIDENCE_CLASS: Record<Evidence, string> = { jar_verified: 'ok', source_verified: 'info', docs_only: 'warn' };
export const EvidenceBadge = ({ evidence }: { evidence: Evidence }) => (
  <span className={`badge ${EVIDENCE_CLASS[evidence]}`}>{EVIDENCE_LABEL[evidence]}</span>
);

export function DiagList({ items, empty = 'No diagnostics.' }: { items: Diagnostic[]; empty?: string }) {
  if (!items.length) return <div className="muted" style={{ padding: '12px 16px' }}>{empty}</div>;
  const order = { error: 0, warning: 1, info: 2 } as const;
  const sorted = [...items].sort((a, b) => order[a.level] - order[b.level]);
  return (
    <div>
      {sorted.map((d, i) => (
        <div className="diag" key={i}>
          <span className={`lvl ${d.level}`}>{d.level}</span>
          <div><div>{d.message}</div><code>{d.code}</code></div>
        </div>
      ))}
    </div>
  );
}

export function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
export const fmtDate = (s: string) => new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Number input that commits only valid finite numbers. */
export function Num({ value, onChange, step = 1, min, max, testId, label }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; testId?: string; label?: string }) {
  const [text, setText] = useState(String(value));
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setText(String(value)); } }, [value]);
  return (
    <input
      type="number" inputMode="decimal" value={text} step={step} min={min} max={max} data-testid={testId} aria-label={label}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v)) { last.current = v; onChange(v); }
      }}
    />
  );
}

export function Seg<T extends string | number>({ value, options, onChange, label, scroll, fill }: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; label?: string; scroll?: boolean; fill?: boolean }) {
  return (
    <div className={`seg ${scroll ? 'scroll' : ''} ${fill ? 'fill' : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={String(o.value)} className={o.value === value ? 'on' : ''} aria-pressed={o.value === value} title={o.title} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, title, hint, testId, disabled }: { checked: boolean; onChange: (v: boolean) => void; title: ReactNode; hint?: ReactNode; testId?: string; disabled?: boolean }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
      <span className="track" aria-hidden="true" />
      <span className="txt"><b>{title}</b>{hint && <span>{hint}</span>}</span>
    </label>
  );
}

/** Debounced value. */
export function useDebounced<T>(v: T, ms: number): T {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

/** Bottom sheet with backdrop; stays mounted so it can animate in and out. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>('a,button')?.focus(), 60);
    return () => { document.removeEventListener('keydown', onKey); clearTimeout(t); prev?.focus?.(); };
  }, [open, onClose]);
  return (
    <div className="sheet-root" data-open={open} aria-hidden={!open}>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <div className="grab" aria-hidden="true" />
        <header><h2 id={titleId}>{title}</h2><button type="button" className="icon-btn ghost" onClick={onClose} aria-label="Close"><Icon name="close" /></button></header>
        {children}
      </div>
    </div>
  );
}
