import { useMemo, useState } from 'react';
import { MEAL_LABEL, MEAL_ORDER } from '../lib/defaults';
import { MET_TABLE, checkPer100, exerciseKcal, itemTotals, sumTotals } from '../lib/nutrition';
import { store } from '../lib/store';
import type { Food, Meal, ParseResult, ParsedExercise, ParsedFoodItem } from '../lib/types';
import { Seg, Sheet, fmt } from './ui';

interface DraftItem extends ParsedFoodItem {
  include: boolean;
  saveToLib: boolean;
  adjusted: boolean;
}
interface DraftExercise extends ParsedExercise {
  include: boolean;
}

const CONF_LABEL = { high: '准确', medium: '估算', low: '估算 · 低可信' } as const;

export function ConfirmSheet({
  result,
  rawText,
  date,
  foods,
  weightKg,
  onClose,
  onSaved,
}: {
  result: ParseResult;
  rawText: string;
  date: string;
  foods: Food[];
  weightKg: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const byId = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const [meal, setMeal] = useState<Meal>(result.meal);
  const [items, setItems] = useState<DraftItem[]>(() =>
    result.items.map((it) => {
      const lib = it.matched_food_id ? byId.get(it.matched_food_id) : undefined;
      if (lib) {
        return { ...it, name: lib.name, per100: lib.per100, confidence: 'high', include: true, saveToLib: false, adjusted: false };
      }
      const checked = checkPer100(it.per100);
      return { ...it, per100: checked.per100, include: true, saveToLib: false, adjusted: checked.adjusted };
    }),
  );
  const [exercises, setExercises] = useState<DraftExercise[]>(() => result.exercises.map((e) => ({ ...e, include: true })));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const kcalOf = (e: DraftExercise) => e.watch_kcal ?? exerciseKcal(e.activity_key, e.intensity, weightKg, e.minutes);
  const totals = sumTotals(items.filter((i) => i.include).map((i) => itemTotals(i.per100, i.grams)));
  const nothing = !items.some((i) => i.include) && !exercises.some((e) => e.include);

  const patchItem = (idx: number, patch: Partial<DraftItem>) =>
    setItems((list) => list.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  const patchEx = (idx: number, patch: Partial<DraftExercise>) =>
    setExercises((list) => list.map((ex, i) => (i === idx ? { ...ex, ...patch } : ex)));

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const chosen = items.filter((i) => i.include && i.grams > 0);
      const entries = [];
      for (const it of chosen) {
        let foodId = it.matched_food_id;
        if (it.saveToLib && !foodId) {
          const saved = await store.saveFood({
            name: it.name,
            aliases: [],
            per100: it.per100,
            default_grams: it.grams,
            serving_label: it.quantity_text || null,
            source: 'estimate',
          });
          foodId = saved.id;
        }
        const notes = [it.assumption, it.adjusted ? '热量已按三大营养素重算' : ''].filter(Boolean).join('；');
        entries.push({
          eaten_on: date,
          meal,
          name: it.name,
          grams: it.grams,
          per100: it.per100,
          confidence: it.confidence,
          assumption: notes || null,
          food_id: foodId,
          raw_text: rawText,
        });
      }
      await store.addFoodEntries(entries);
      await store.addExercises(
        exercises
          .filter((e) => e.include && e.minutes > 0)
          .map((e) => ({
            done_on: date,
            activity: e.activity,
            activity_key: e.activity_key,
            minutes: e.minutes,
            intensity: e.intensity,
            kcal: kcalOf(e),
            kcal_source: e.watch_kcal !== null ? ('watch' as const) : ('met' as const),
            raw_text: rawText,
          })),
      );
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
      setSaving(false);
    }
  }

  return (
    <Sheet title="确认一下" onClose={onClose}>
      <div className="muted" style={{ fontSize: 13 }}>「{rawText}」</div>

      {items.length > 0 && (
        <Seg
          label="哪一餐"
          value={meal}
          onChange={setMeal}
          options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_LABEL[m] }))}
        />
      )}

      {items.map((it, idx) => {
        const t = itemTotals(it.per100, it.grams);
        return (
          <div key={idx} className={`draft${it.include ? '' : ' off'}`}>
            <div className="draft-top">
              <label className="check" style={{ minHeight: 0 }}>
                <input type="checkbox" checked={it.include} onChange={(e) => patchItem(idx, { include: e.target.checked })} />
                <span className="name">{it.name}</span>
              </label>
              {it.matched_food_id ? (
                <span className="tag">常用</span>
              ) : (
                <span className={`tag${it.confidence === 'low' ? ' tag-warn' : ''}`}>{CONF_LABEL[it.confidence]}</span>
              )}
              <span className="num" style={{ marginLeft: 'auto', fontWeight: 800, fontSize: 17 }}>
                {fmt(t.kcal)}
              </span>
            </div>
            <div className="draft-grams">
              <label htmlFor={`g-${idx}`}>克数</label>
              <input
                id={`g-${idx}`}
                type="number"
                inputMode="decimal"
                min={0}
                value={it.grams}
                onChange={(e) => patchItem(idx, { grams: Math.max(0, Number(e.target.value) || 0) })}
              />
              <span className="muted">g {it.quantity_text && `（${it.quantity_text}）`}</span>
            </div>
            <div className="draft-macros">
              蛋白质 {fmt(t.protein)} g，碳水 {fmt(t.carbs)} g，脂肪 {fmt(t.fat)} g
            </div>
            {(it.confidence === 'low' || it.adjusted) && (
              <div className="draft-note">
                {[it.assumption, it.adjusted ? '模型给的热量和营养素对不上，已按营养素重算' : ''].filter(Boolean).join('。')}
              </div>
            )}
            {!it.matched_food_id && it.include && (
              <label className="check">
                <input type="checkbox" checked={it.saveToLib} onChange={(e) => patchItem(idx, { saveToLib: e.target.checked })} />
                存进我的食物库，下次直接用
              </label>
            )}
          </div>
        );
      })}

      {exercises.map((ex, idx) => (
        <div key={`ex-${idx}`} className={`draft${ex.include ? '' : ' off'}`}>
          <div className="draft-top">
            <label className="check" style={{ minHeight: 0 }}>
              <input type="checkbox" checked={ex.include} onChange={(e) => patchEx(idx, { include: e.target.checked })} />
              <span className="name">{ex.activity}</span>
            </label>
            {(MET_TABLE[ex.activity_key] ?? MET_TABLE.other).label !== ex.activity && (
              <span className="tag">{(MET_TABLE[ex.activity_key] ?? MET_TABLE.other).label}</span>
            )}
            <span className="num" style={{ marginLeft: 'auto', fontWeight: 800, fontSize: 17 }}>
              −{fmt(kcalOf(ex))}
            </span>
          </div>
          <div className="draft-grams">
            <label htmlFor={`m-${idx}`}>分钟</label>
            <input
              id={`m-${idx}`}
              type="number"
              inputMode="numeric"
              min={0}
              value={ex.minutes}
              onChange={(e) => patchEx(idx, { minutes: Math.max(0, Number(e.target.value) || 0) })}
            />
            <Seg
              label="强度"
              value={ex.intensity}
              onChange={(v) => patchEx(idx, { intensity: v })}
              options={[
                { value: 'low', label: '轻' },
                { value: 'moderate', label: '中' },
                { value: 'high', label: '高' },
              ]}
            />
          </div>
          <div className="draft-grams">
            <label htmlFor={`w-${idx}`}>手表活动消耗</label>
            <input
              id={`w-${idx}`}
              type="number"
              inputMode="numeric"
              min={0}
              placeholder="选填"
              value={ex.watch_kcal ?? ''}
              onChange={(e) => patchEx(idx, { watch_kcal: e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0) })}
            />
          </div>
          <div className="draft-macros">
            {ex.watch_kcal !== null ? '用手表数字（只填活动消耗 Active，不要填总消耗）' : '按 MET 公式估算'}
            {ex.activity_key === 'strength_training' && ex.watch_kcal === null ? '，力量训练的公式估算误差较大' : ''}
          </div>
        </div>
      ))}

      {!items.length && !exercises.length && <div className="empty">这句话里没找到食物或运动，换个说法试试。</div>}

      {items.length > 0 && (
        <div className="sum-line">
          <span>这一餐合计</span>
          <span className="num" style={{ fontWeight: 800 }}>
            {fmt(totals.kcal)} kcal，蛋白质 {fmt(totals.protein)} g
          </span>
        </div>
      )}

      {error && <div className="error">{error}</div>}

      <div className="actions">
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>
          取消
        </button>
        <button className="btn btn-yellow" onClick={save} disabled={saving || nothing}>
          {saving ? '保存中…' : '保存'}
        </button>
      </div>
    </Sheet>
  );
}
