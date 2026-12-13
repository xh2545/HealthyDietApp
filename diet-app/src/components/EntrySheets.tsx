import { useMemo, useState } from 'react';
import { MEAL_LABEL, MEAL_ORDER } from '../lib/defaults';
import { itemTotals } from '../lib/nutrition';
import { store } from '../lib/store';
import type { ExerciseEntry, Food, FoodEntry, Meal } from '../lib/types';
import { Seg, Sheet, fmt } from './ui';

/** Edit grams / meal of a logged item, delete it, or keep it as a regular food. */
export function EditEntrySheet({ entry, onClose, onChanged }: { entry: FoodEntry; onClose: () => void; onChanged: () => void }) {
  const [grams, setGrams] = useState(entry.grams);
  const [meal, setMeal] = useState<Meal>(entry.meal);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = itemTotals(entry.per100, grams);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败');
      setBusy(false);
    }
  };

  return (
    <Sheet title={entry.name} onClose={onClose}>
      <Seg label="哪一餐" value={meal} onChange={setMeal} options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_LABEL[m] }))} />
      <div className="draft">
        <div className="draft-grams">
          <label htmlFor="edit-g">克数</label>
          <input id="edit-g" type="number" inputMode="decimal" min={0} value={grams} onChange={(e) => setGrams(Math.max(0, Number(e.target.value) || 0))} />
          <span className="muted">g</span>
          <span className="num" style={{ marginLeft: 'auto', fontWeight: 800, fontSize: 17 }}>
            {fmt(t.kcal)} kcal
          </span>
        </div>
        <div className="draft-macros">
          蛋白质 {fmt(t.protein)} g，碳水 {fmt(t.carbs)} g，脂肪 {fmt(t.fat)} g，纤维 {fmt(t.fiber)} g
        </div>
        {entry.assumption && <div className="draft-note">{entry.assumption}</div>}
        {entry.raw_text && <div className="draft-macros">原话：{entry.raw_text}</div>}
      </div>
      {error && <div className="error">{error}</div>}
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <button className="btn btn-ghost" disabled={busy} onClick={() => run(() => store.deleteFoodEntry(entry.id))}>
          删除
        </button>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {!entry.food_id && (
            <button
              className="btn btn-ghost"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const food = await store.saveFood({
                    name: entry.name,
                    aliases: [],
                    per100: entry.per100,
                    default_grams: grams,
                    serving_label: null,
                    source: 'estimate',
                  });
                  await store.updateFoodEntry(entry.id, { food_id: food.id, grams, meal });
                })
              }
            >
              存为常用
            </button>
          )}
          <button className="btn btn-yellow" disabled={busy} onClick={() => run(() => store.updateFoodEntry(entry.id, { grams, meal }))}>
            保存
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/** Log from "my foods" without the model: works offline and in demo mode. */
export function ManualAddSheet({
  foods,
  date,
  defaultMeal,
  onClose,
  onChanged,
}: {
  foods: Food[];
  date: string;
  defaultMeal: Meal;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Food | null>(null);
  const [grams, setGrams] = useState(100);
  const [meal, setMeal] = useState<Meal>(defaultMeal);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return foods;
    return foods.filter((f) => f.name.toLowerCase().includes(s) || f.aliases.some((a) => a.toLowerCase().includes(s)));
  }, [foods, q]);

  async function add() {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      await store.addFoodEntries([
        {
          eaten_on: date,
          meal,
          name: picked.name,
          grams,
          per100: picked.per100,
          confidence: 'high',
          assumption: null,
          food_id: picked.id,
          raw_text: null,
        },
      ]);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
      setBusy(false);
    }
  }

  return (
    <Sheet title="从食物库添加" onClose={onClose}>
      {!foods.length ? (
        <div className="empty">食物库还是空的。在「食物库」页按包装标签录入常吃的东西，或者在确认卡片上勾选「存进我的食物库」。</div>
      ) : picked ? (
        <>
          <Seg label="哪一餐" value={meal} onChange={setMeal} options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_LABEL[m] }))} />
          <div className="draft">
            <div className="draft-top">
              <span className="name">{picked.name}</span>
              <span className="num" style={{ marginLeft: 'auto', fontWeight: 800, fontSize: 17 }}>
                {fmt(itemTotals(picked.per100, grams).kcal)} kcal
              </span>
            </div>
            <div className="draft-grams">
              <label htmlFor="add-g">克数</label>
              <input id="add-g" type="number" inputMode="decimal" min={0} value={grams} onChange={(e) => setGrams(Math.max(0, Number(e.target.value) || 0))} />
              <span className="muted">g</span>
            </div>
          </div>
          {error && <div className="error">{error}</div>}
          <div className="actions">
            <button className="btn btn-ghost" onClick={() => setPicked(null)} disabled={busy}>
              换一个
            </button>
            <button className="btn btn-yellow" onClick={add} disabled={busy || grams <= 0}>
              记一笔
            </button>
          </div>
        </>
      ) : (
        <>
          <label className="sr-only" htmlFor="food-q">搜索食物</label>
          <input id="food-q" className="search" placeholder="搜索名称或别名" value={q} onChange={(e) => setQ(e.target.value)} />
          <div>
            {list.map((f) => (
              <button
                key={f.id}
                className="row"
                onClick={() => {
                  setPicked(f);
                  setGrams(f.default_grams ?? 100);
                }}
              >
                <span>{f.name}</span>
                <span className="grams">{f.default_grams ? `${f.default_grams} g` : ''}</span>
                <span className="kcal">{fmt(itemTotals(f.per100, f.default_grams ?? 100).kcal)}</span>
              </button>
            ))}
            {!list.length && <div className="empty">没有找到</div>}
          </div>
        </>
      )}
    </Sheet>
  );
}

export function WeightSheet({ date, current, onClose, onChanged }: { date: string; current: number | null; onClose: () => void; onChanged: () => void }) {
  const [value, setValue] = useState(current !== null ? String(current) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kg = Number(value);
  const valid = value !== '' && kg > 20 && kg < 300;

  const run = async (v: number | null) => {
    setBusy(true);
    setError(null);
    try {
      await store.setWeight(date, v);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
      setBusy(false);
    }
  };

  return (
    <Sheet title="记录体重" onClose={onClose}>
      <div className="draft">
        <div className="draft-grams">
          <label htmlFor="kg">体重</label>
          <input id="kg" type="number" inputMode="decimal" step="0.1" autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
          <span className="muted">kg</span>
        </div>
        <div className="draft-macros">早上起床、上完厕所、吃东西前称最稳定。单日波动 1–2 kg 很正常，看趋势线就好。</div>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="actions">
        {current !== null && (
          <button className="btn btn-ghost" disabled={busy} onClick={() => run(null)}>
            删除
          </button>
        )}
        <button className="btn btn-yellow" disabled={busy || !valid} onClick={() => run(Math.round(kg * 10) / 10)}>
          保存
        </button>
      </div>
    </Sheet>
  );
}

export function ExerciseSheet({ entry, onClose, onChanged }: { entry: ExerciseEntry; onClose: () => void; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet title={entry.activity} onClose={onClose}>
      <div className="draft">
        <div className="draft-top">
          <span className="name">
            {entry.minutes} 分钟，消耗 {fmt(entry.kcal)} kcal
          </span>
        </div>
        <div className="draft-macros">{entry.kcal_source === 'watch' ? '来自手表的活动消耗' : '按 MET 公式估算'}</div>
        {entry.raw_text && <div className="draft-macros">原话：{entry.raw_text}</div>}
      </div>
      {error && <div className="error">{error}</div>}
      <div className="actions">
        <button
          className="btn btn-ghost"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await store.deleteExercise(entry.id);
              onChanged();
            } catch (e) {
              setError(e instanceof Error ? e.message : '删除失败');
              setBusy(false);
            }
          }}
        >
          删除
        </button>
      </div>
    </Sheet>
  );
}
