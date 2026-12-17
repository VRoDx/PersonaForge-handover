import { useMemo, useState } from 'react';
import type { IrBone, IrModel } from '../api/types';

interface Props {
  model: IrModel;
  hidden?: Set<string>;
  onToggle?: (boneId: string, visible: boolean) => void;
  selectedCube?: string | null;
  onSelectCube?: (cubeId: string | null, boneId?: string) => void;
  showCubes?: boolean;
}

export function BoneTree({ model, hidden, onToggle, selectedCube, onSelectCube, showCubes = true }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const { roots, kids } = useMemo(() => {
    const byKey = new Map<string, IrBone>();
    for (const b of model.bones) { byKey.set(b.id, b); if (!byKey.has(b.name)) byKey.set(b.name, b); }
    const kids = new Map<string, IrBone[]>();
    const roots: IrBone[] = [];
    for (const b of model.bones) {
      const p = b.parent ? byKey.get(b.parent) : undefined;
      if (p && p !== b) { const l = kids.get(p.id) ?? []; l.push(b); kids.set(p.id, l); } else roots.push(b);
    }
    return { roots, kids };
  }, [model]);

  const toggle = (id: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const renderBone = (b: IrBone, depth: number): JSX.Element => {
    const children = kids.get(b.id) ?? [];
    const open = !collapsed.has(b.id);
    const hasKids = children.length > 0 || (showCubes && b.cubes.length > 0);
    const isHidden = hidden?.has(b.id);
    return (
      <div key={b.id}>
        <div className="node" style={{ paddingLeft: 8 + depth * 14 }} data-testid="bone-node">
          <button type="button" className="tbtn" aria-label={open ? `Collapse ${b.name}` : `Expand ${b.name}`} aria-expanded={hasKids ? open : undefined} disabled={!hasKids} onClick={() => toggle(b.id)}>{hasKids ? (open ? '▾' : '▸') : ''}</button>
          {onToggle && (
            <button type="button" className={`tbtn ${isHidden ? 'off' : ''}`} title={isHidden ? 'Show bone' : 'Hide bone'} aria-label={isHidden ? `Show ${b.name}` : `Hide ${b.name}`} aria-pressed={!isHidden} data-testid="bone-eye" onClick={() => onToggle(b.id, !!isHidden)}>
              {isHidden ? '◌' : '◉'}
            </button>
          )}
          <span className="label" onClick={() => toggle(b.id)} title={`pivot ${b.pivot.join(', ')}`}>{b.name}</span>
          {b.skeletonParent && <span className="badge" title="Persona skeleton bone this bone follows">{b.skeletonParent}</span>}
          {b.provenance === 'reconstructed' && <span className="badge info" title="Synthesised from textures/metadata">reconstructed</span>}
          <span className="count">{b.cubes.length}</span>
        </div>
        {open && showCubes && b.cubes.map((c) => (
          <div
            key={c.id} className={`node ${selectedCube === c.id ? 'sel' : ''}`} style={{ paddingLeft: 34 + depth * 14 }}
            onClick={() => onSelectCube?.(selectedCube === c.id ? null : c.id, b.id)} data-testid="cube-node"
          >
            <span className="dim">▪</span>
            <span className="label" style={{ color: isHidden ? 'var(--dim)' : undefined }}>{c.name || c.id}</span>
            <span className="count">{c.to.map((v, i) => +(v - c.from[i]).toFixed(2)).join('×')}</span>
          </div>
        ))}
        {open && children.map((c) => renderBone(c, depth + 1))}
      </div>
    );
  };

  return <div className="tree">{roots.map((b) => renderBone(b, 0))}</div>;
}

export function modelStats(m: IrModel) {
  const cubes = m.bones.reduce((n, b) => n + b.cubes.length, 0);
  const rotated = m.bones.reduce((n, b) => n + b.cubes.filter((c) => c.rotation.some((v) => v !== 0)).length, 0);
  const faces = m.bones.reduce((n, b) => n + b.cubes.reduce((k, c) => k + Object.keys(c.faces).length, 0), 0);
  const reconstructed = m.bones.filter((b) => b.provenance === 'reconstructed').length;
  return { bones: m.bones.length, cubes, rotated, faces, reconstructed };
}
