import { useEffect, type ReactNode } from 'react';

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="iconbtn" onClick={onClose} aria-label="关闭">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Ring({ eaten, target }: { eaten: number; target: number }) {
  const r = 58;
  const c = 2 * Math.PI * r;
  const pct = target > 0 ? Math.min(eaten / target, 1) : 0;
  const left = Math.round(target - eaten);
  const over = left < 0;
  return (
    <svg width="148" height="148" viewBox="0 0 148 148" role="img" aria-label={over ? `超出 ${-left} kcal` : `还能吃 ${left} kcal`}>
      <circle cx="74" cy="74" r={r} fill="none" stroke="var(--ring-track)" strokeWidth="15" />
      <circle
        cx="74"
        cy="74"
        r={r}
        fill="none"
        stroke={over ? 'var(--blue-deep)' : 'var(--blue)'}
        strokeWidth="15"
        strokeLinecap="round"
        strokeDasharray={`${pct * c} ${c}`}
        transform="rotate(-90 74 74)"
        style={{ transition: 'stroke-dasharray 0.4s ease' }}
      />
      <text x="74" y="62" textAnchor="middle" fontSize="12" fill="var(--muted)">
        {over ? '已超出' : '还能吃'}
      </text>
      <text x="74" y="94" textAnchor="middle" fontFamily="var(--num)" fontSize="38" fontWeight="800" fill="var(--ink)">
        {Math.abs(left)}
      </text>
    </svg>
  );
}

export function Jar({ name, value, target, color }: { name: string; value: number; target: number; color: string }) {
  const pct = target > 0 ? Math.min(value / target, 1) : 0;
  const over = value > target;
  return (
    <div className="jar">
      <div className="jar-glass" aria-hidden="true">
        {over && <span className="jar-over">满了</span>}
        <div className="jar-fill" style={{ height: `${pct * 100}%`, background: color }} />
      </div>
      <div>
        <div className="name">{name}</div>
        <div className="amount">
          {Math.round(value)}
          <small> / {target} g</small>
        </div>
      </div>
    </div>
  );
}

export function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const fmt = (n: number) => String(Math.round(n));
