import { useState } from 'react';
import { DAY_TYPE_LABEL, MEAL_LABEL, WEEKDAY_LABEL } from '../lib/defaults';
import { addDays, today } from '../lib/dates';
import { baselineTdee, bmr, itemTotals, targetFor } from '../lib/nutrition';
import { store } from '../lib/store';
import { isDemo, supabase } from '../lib/supabase';
import type { DayType, Macros, Settings } from '../lib/types';
import { fmt } from './ui';

const TYPES: DayType[] = ['low', 'mid', 'high'];
// Show the week starting Monday.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function exportCsv() {
  const from = addDays(today(), -3650);
  const to = today();
  const [entries, exercises, weights] = await Promise.all([store.foodEntries(from, to), store.exercises(from, to), store.weights(from, to)]);
  const lines = [['类型', '日期', '餐次', '名称', '克数/分钟', 'kcal', '蛋白质g', '碳水g', '脂肪g', '原话'].join(',')];
  for (const e of entries) {
    const t = itemTotals(e.per100, e.grams);
    lines.push(['饮食', e.eaten_on, MEAL_LABEL[e.meal], e.name, e.grams, fmt(t.kcal), fmt(t.protein), fmt(t.carbs), fmt(t.fat), e.raw_text].map(csvCell).join(','));
  }
  for (const x of exercises) lines.push(['运动', x.done_on, '', x.activity, x.minutes, -x.kcal, '', '', '', x.raw_text].map(csvCell).join(','));
  for (const w of weights) lines.push(['体重', w.date, '', `${w.weight_kg} kg`, '', '', '', '', '', ''].map(csvCell).join(','));
  const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `diet-export-${to}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function SettingsPage({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const [s, setS] = useState<Settings>(settings);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const setProfile = (patch: Partial<Settings['profile']>) => setS((x) => ({ ...x, profile: { ...x.profile, ...patch } }));
  const setMacro = (t: DayType, key: keyof Macros, v: number) =>
    setS((x) => ({
      ...x,
      carb_cycle: { ...x.carb_cycle, dayTypes: { ...x.carb_cycle.dayTypes, [t]: { ...x.carb_cycle.dayTypes[t], [key]: v } } },
    }));
  const setWeekday = (i: number, t: DayType) =>
    setS((x) => {
      const weekly = [...x.carb_cycle.weekly];
      weekly[i] = t;
      return { ...x, carb_cycle: { ...x.carb_cycle, weekly } };
    });

  const weekKcal = s.carb_cycle.weekly.reduce((a, t) => a + targetFor(s.carb_cycle.dayTypes[t]).kcal, 0) / 7;
  const base = baselineTdee(s.profile, s.profile.weight_kg);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await store.saveSettings(s);
      onSaved(s);
      setMsg({ ok: true, text: '已保存' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : '保存失败' });
    } finally {
      setBusy(false);
    }
  }

  const numInput = (value: number, onChange: (n: number) => void, step = '1') => (
    <input type="number" inputMode="decimal" step={step} value={value} onChange={(e) => onChange(Number(e.target.value) || 0)} />
  );

  return (
    <>
      <header className="topbar">
        <h1>设置</h1>
        <button className="chip" onClick={save} disabled={busy}>
          {busy ? '保存中…' : '保存'}
        </button>
      </header>
      {msg && <div className={msg.ok ? 'info' : 'error'}>{msg.text}</div>}

      <section className="card">
        <h2>碳循环</h2>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          只填三大营养素，热量自动算出来。
        </p>
        {TYPES.map((t) => {
          const m = s.carb_cycle.dayTypes[t];
          return (
            <div key={t} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                <span>{DAY_TYPE_LABEL[t]}</span>
                <span className="num">{targetFor(m).kcal} kcal</span>
              </div>
              <div className="grid3">
                <label className="field">
                  碳水 g{numInput(m.carbs, (v) => setMacro(t, 'carbs', v))}
                </label>
                <label className="field">
                  蛋白质 g{numInput(m.protein, (v) => setMacro(t, 'protein', v))}
                </label>
                <label className="field">
                  脂肪 g{numInput(m.fat, (v) => setMacro(t, 'fat', v))}
                </label>
              </div>
            </div>
          );
        })}
        <div style={{ fontWeight: 700, marginTop: 4 }}>每周安排</div>
        <div className="grid4">
          {WEEK_ORDER.map((i) => (
            <label className="field" key={i}>
              {WEEKDAY_LABEL[i]}
              <select value={s.carb_cycle.weekly[i]} onChange={(e) => setWeekday(i, e.target.value as DayType)}>
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {DAY_TYPE_LABEL[t].replace('日', '')}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="sum-line">
          <span>周平均目标</span>
          <span className="num" style={{ fontWeight: 800 }}>
            {fmt(weekKcal)} kcal / 天
          </span>
        </div>
      </section>

      <section className="card">
        <h2>身体数据</h2>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          用来算公式消耗，还没有足够记录时用它起步。体重以最近一次称重为准，这里只是备用值。
        </p>
        <div className="grid2">
          <label className="field">
            年龄{numInput(s.profile.age, (v) => setProfile({ age: v }))}
          </label>
          <label className="field">
            身高 cm{numInput(s.profile.height_cm, (v) => setProfile({ height_cm: v }))}
          </label>
          <label className="field">
            备用体重 kg{numInput(s.profile.weight_kg, (v) => setProfile({ weight_kg: v }), '0.1')}
          </label>
          <label className="field">
            日常活动系数
            <select value={s.profile.activity_factor} onChange={(e) => setProfile({ activity_factor: Number(e.target.value) })}>
              <option value={1.2}>1.2 久坐</option>
              <option value={1.3}>1.3 通勤走动</option>
              <option value={1.4}>1.4 走很多路</option>
            </select>
          </label>
          <label className="field">
            性别
            <select value={s.profile.sex} onChange={(e) => setProfile({ sex: e.target.value as 'female' | 'male' })}>
              <option value="female">女</option>
              <option value="male">男</option>
            </select>
          </label>
        </div>
        <div className="sum-line">
          <span>基础代谢 / 不含运动的日常消耗</span>
          <span className="num" style={{ fontWeight: 800 }}>
            {bmr(s.profile, s.profile.weight_kg)} / {base} kcal
          </span>
        </div>
      </section>

      <section className="card">
        <h2>数据</h2>
        <div className="actions" style={{ justifyContent: 'flex-start' }}>
          <button className="btn btn-ghost" onClick={() => exportCsv().catch((e) => setMsg({ ok: false, text: String(e) }))}>
            导出 CSV
          </button>
          {!isDemo && (
            <button className="btn btn-ghost" onClick={() => supabase?.auth.signOut()}>
              退出登录
            </button>
          )}
        </div>
      </section>
    </>
  );
}
