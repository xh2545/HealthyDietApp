import { useMemo, useState } from 'react';
import { itemTotals, macroKcal, perServingToPer100 } from '../lib/nutrition';
import { store } from '../lib/store';
import type { Food, Per100 } from '../lib/types';
import { Seg, Sheet, fmt } from './ui';

type Mode = 'per100' | 'serving';

interface FormState {
  id?: string;
  name: string;
  aliases: string;
  mode: Mode;
  servingGrams: string;
  servingLabel: string;
  values: Record<keyof Per100, string>;
  source: Food['source'];
}

const EMPTY: FormState = {
  name: '',
  aliases: '',
  mode: 'serving',
  servingGrams: '',
  servingLabel: '',
  values: { kcal: '', protein: '', carbs: '', fat: '', fiber: '' },
  source: 'label',
};

const FIELDS: { key: keyof Per100; label: string; unit: string }[] = [
  { key: 'kcal', label: '热量', unit: 'kcal' },
  { key: 'protein', label: '蛋白质', unit: 'g' },
  { key: 'carbs', label: '碳水', unit: 'g' },
  { key: 'fat', label: '脂肪', unit: 'g' },
  { key: 'fiber', label: '膳食纤维', unit: 'g' },
];

function toForm(f: Food): FormState {
  return {
    id: f.id,
    name: f.name,
    aliases: f.aliases.join('、'),
    mode: 'per100',
    servingGrams: f.default_grams ? String(f.default_grams) : '',
    servingLabel: f.serving_label ?? '',
    values: {
      kcal: String(f.per100.kcal),
      protein: String(f.per100.protein),
      carbs: String(f.per100.carbs),
      fat: String(f.per100.fat),
      fiber: String(f.per100.fiber),
    },
    source: f.source,
  };
}

function FoodForm({ initial, onClose, onSaved }: { initial: FormState; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<FormState>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const raw: Per100 = {
    kcal: Number(f.values.kcal) || 0,
    protein: Number(f.values.protein) || 0,
    carbs: Number(f.values.carbs) || 0,
    fat: Number(f.values.fat) || 0,
    fiber: Number(f.values.fiber) || 0,
  };
  const serving = Number(f.servingGrams) || 0;
  const per100 = f.mode === 'serving' ? perServingToPer100(raw, serving) : raw;
  const fromMacros = macroKcal(per100);
  const mismatch = per100.kcal > 0 && fromMacros > 0 && Math.abs(per100.kcal - fromMacros) / fromMacros > 0.15;
  const valid = f.name.trim() && (f.mode === 'per100' || serving > 0) && (per100.kcal > 0 || fromMacros > 0);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await store.saveFood({
        id: f.id,
        name: f.name.trim(),
        aliases: f.aliases.split(/[、,，]/).map((s) => s.trim()).filter(Boolean),
        per100: { ...per100, kcal: per100.kcal > 0 ? per100.kcal : Math.round(fromMacros) },
        default_grams: serving > 0 ? serving : null,
        serving_label: f.servingLabel.trim() || null,
        // Numbers typed by hand (from a label) count as exact; untouched estimates stay estimates.
        source: f.mode === 'serving' || JSON.stringify(f.values) !== JSON.stringify(initial.values) ? 'label' : f.source,
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
      setBusy(false);
    }
  }

  async function remove() {
    if (!f.id) return;
    setBusy(true);
    try {
      await store.deleteFood(f.id);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败');
      setBusy(false);
    }
  }

  const set = (patch: Partial<FormState>) => setF((s) => ({ ...s, ...patch }));

  return (
    <Sheet title={f.id ? '编辑食物' : '添加食物'} onClose={onClose}>
      <label className="field">
        名称
        <input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="例：希腊酸奶" />
      </label>
      <label className="field">
        别名（用顿号或逗号分开，说这些词也能命中）
        <input value={f.aliases} onChange={(e) => set({ aliases: e.target.value })} placeholder="例：酸奶、Fage" />
      </label>
      <div className="grid2">
        <label className="field">
          一份多少克
          <input type="number" inputMode="decimal" value={f.servingGrams} onChange={(e) => set({ servingGrams: e.target.value })} />
        </label>
        <label className="field">
          一份怎么叫
          <input value={f.servingLabel} onChange={(e) => set({ servingLabel: e.target.value })} placeholder="例：一勺、一盒" />
        </label>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span className="muted" style={{ fontSize: 13 }}>
          下面的数字是
        </span>
        <Seg
          label="数值口径"
          value={f.mode}
          onChange={(mode) => set({ mode })}
          options={[
            { value: 'serving', label: '每份（标签上的）' },
            { value: 'per100', label: '每 100 g' },
          ]}
        />
      </div>
      <div className="grid3">
        {FIELDS.map((fd) => (
          <label className="field" key={fd.key}>
            {fd.label}（{fd.unit}）
            <input
              type="number"
              inputMode="decimal"
              value={f.values[fd.key]}
              onChange={(e) => set({ values: { ...f.values, [fd.key]: e.target.value } })}
            />
          </label>
        ))}
      </div>
      {f.mode === 'serving' && serving > 0 && (
        <div className="draft-macros">
          换算成每 100 g：{fmt(per100.kcal)} kcal，蛋白质 {per100.protein} g，碳水 {per100.carbs} g，脂肪 {per100.fat} g
        </div>
      )}
      {mismatch && (
        <div className="draft-note">
          热量和三大营养素算出来的 {fmt(fromMacros)} kcal 差得比较多，检查一下有没有填错。代糖、酒精、高纤维食物会有这种差异，属正常。
        </div>
      )}
      {error && <div className="error">{error}</div>}
      <div className="actions" style={{ justifyContent: f.id ? 'space-between' : 'flex-end' }}>
        {f.id && (
          <button className="btn btn-ghost" onClick={remove} disabled={busy}>
            删除
          </button>
        )}
        <button className="btn btn-yellow" onClick={save} disabled={busy || !valid}>
          保存
        </button>
      </div>
    </Sheet>
  );
}

export function FoodLibrary({ foods, onChanged }: { foods: Food[]; onChanged: () => void }) {
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<FormState | null>(null);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return foods;
    return foods.filter((f) => f.name.toLowerCase().includes(s) || f.aliases.some((a) => a.toLowerCase().includes(s)));
  }, [foods, q]);

  return (
    <>
      <header className="topbar">
        <h1>食物库</h1>
        <button className="chip" onClick={() => setEditing(EMPTY)}>
          + 添加
        </button>
      </header>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>
        常吃的东西按包装标签录一次，以后说到它就直接用这里的数值，最准。
      </p>
      <label className="sr-only" htmlFor="lib-q">搜索食物</label>
      <input id="lib-q" className="search" placeholder="搜索名称或别名" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="card" style={{ gap: 0, padding: '6px 18px' }}>
        {list.map((f) => {
          const g = f.default_grams ?? 100;
          return (
            <button key={f.id} className="row" onClick={() => setEditing(toForm(f))}>
              <span>
                {f.name}
                {f.aliases.length > 0 && <span className="muted" style={{ fontSize: 12 }}>　{f.aliases.join('、')}</span>}
              </span>
              {f.source === 'estimate' && <span className="tag tag-warn">估算</span>}
              <span className="grams">
                {f.serving_label ? `${f.serving_label} ` : ''}
                {g} g
              </span>
              <span className="kcal">{fmt(itemTotals(f.per100, g).kcal)}</span>
            </button>
          );
        })}
        {!list.length && <div className="empty" style={{ padding: '12px 0' }}>{foods.length ? '没有找到' : '还没有食物，先把最常吃的几样录进来。'}</div>}
      </div>
      {editing && (
        <FoodForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
    </>
  );
}
