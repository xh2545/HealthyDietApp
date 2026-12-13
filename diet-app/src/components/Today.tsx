import { useCallback, useEffect, useState } from 'react';
import { DAY_TYPE_LABEL, MEAL_LABEL, MEAL_ORDER } from '../lib/defaults';
import { addDays, formatCnDate, today, weekday } from '../lib/dates';
import { WEEKDAY_LABEL } from '../lib/defaults';
import { dayTypeFor, entriesTotals, itemTotals, latestWeight, targetFor } from '../lib/nutrition';
import { parseSentence } from '../lib/parseClient';
import { store } from '../lib/store';
import { isDemo } from '../lib/supabase';
import type { DayType, ExerciseEntry, Food, FoodEntry, Meal, ParseResult, Settings, WeightEntry } from '../lib/types';
import { ConfirmSheet } from './ConfirmSheet';
import { EditEntrySheet, ExerciseSheet, ManualAddSheet, WeightSheet } from './EntrySheets';
import { Jar, Ring, fmt } from './ui';

const NEXT_TYPE: Record<DayType, DayType> = { low: 'mid', mid: 'high', high: 'low' };

function guessMeal(): Meal {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  if (h < 10.5) return 'breakfast';
  if (h < 14.5) return 'lunch';
  if (h >= 17 && h < 21.5) return 'dinner';
  return 'snack';
}

type Open =
  | { kind: 'confirm'; result: ParseResult; text: string }
  | { kind: 'edit'; entry: FoodEntry }
  | { kind: 'exercise'; entry: ExerciseEntry }
  | { kind: 'manual' }
  | { kind: 'weight' }
  | null;

export function Today({ settings, foods, onFoodsChanged }: { settings: Settings; foods: Food[]; onFoodsChanged: () => void }) {
  const [date, setDate] = useState(today());
  const [entries, setEntries] = useState<FoodEntry[]>([]);
  const [exercises, setExercises] = useState<ExerciseEntry[]>([]);
  const [weights, setWeights] = useState<WeightEntry[]>([]);
  const [override, setOverride] = useState<DayType | null>(null);
  const [text, setText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);

  const load = useCallback(async () => {
    try {
      const [e, x, w, plans] = await Promise.all([
        store.foodEntries(date, date),
        store.exercises(date, date),
        store.weights(addDays(date, -60), date),
        store.dayPlans(date, date),
      ]);
      setEntries(e);
      setExercises(x);
      setWeights(w);
      setOverride(plans[date] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取数据失败');
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  const dayType = dayTypeFor(settings, date, override);
  const target = targetFor(settings.carb_cycle.dayTypes[dayType]);
  const eaten = entriesTotals(entries);
  const burned = exercises.reduce((a, x) => a + x.kcal, 0);
  const todayWeight = weights.find((w) => w.date === date)?.weight_kg ?? null;
  const weightKg = latestWeight(weights, settings.profile.weight_kg);
  const isToday = date === today();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || parsing) return;
    setParsing(true);
    setError(null);
    try {
      const result = await parseSentence(t, foods);
      setOpen({ kind: 'confirm', result, text: t });
    } catch (err) {
      setError(err instanceof Error ? err.message : '解析失败');
    } finally {
      setParsing(false);
    }
  }

  async function cycleDayType() {
    const next = NEXT_TYPE[dayType];
    const scheduled = settings.carb_cycle.weekly[weekday(date)];
    const value = next === scheduled ? null : next;
    setOverride(value);
    try {
      await store.setDayPlan(date, value);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    }
  }

  const close = () => setOpen(null);
  const changed = () => {
    setOpen(null);
    load();
  };

  return (
    <>
      <header className="topbar">
        <h1>
          {isToday ? '今天' : formatCnDate(date)}
          <small>
            {isToday ? formatCnDate(date) : ''} {WEEKDAY_LABEL[weekday(date)]}
          </small>
        </h1>
        <div className="datenav">
          <button className="iconbtn" aria-label="前一天" onClick={() => setDate(addDays(date, -1))}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M9 2L4 7l5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
          <button className="iconbtn" aria-label="后一天" disabled={isToday} onClick={() => setDate(addDays(date, 1))}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
          <button className="chip" onClick={cycleDayType} title="点一下临时换日型">
            {DAY_TYPE_LABEL[dayType]}
            {override ? '（临时）' : ''}
          </button>
        </div>
      </header>

      {isDemo && <div className="banner">演示模式：没有连接 Supabase，数据只存在这个浏览器里，也不能用一句话解析。</div>}

      <section className="hero" aria-label="今日概览">
        <div className="hero-row">
          <Ring eaten={eaten.kcal} target={target.kcal} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="stat">
              <span className="label">已吃</span>
              <span className="value">
                {fmt(eaten.kcal)} <small>/ {target.kcal} kcal</small>
              </span>
            </div>
            <div className="stat">
              <span className="label">运动消耗</span>
              <span className="value">
                {fmt(burned)} <small>kcal</small>
              </span>
            </div>
          </div>
        </div>
        <div className="jars">
          <Jar name="蛋白质" value={eaten.protein} target={target.protein} color="var(--blue)" />
          <Jar name="碳水" value={eaten.carbs} target={target.carbs} color="var(--yellow)" />
          <Jar name="脂肪" value={eaten.fat} target={target.fat} color="var(--blue-pale)" />
        </div>
      </section>

      <form className="logbar" onSubmit={submit}>
        <label htmlFor="log" className="sr-only">
          记录饮食或运动
        </label>
        <input
          id="log"
          placeholder="吃了什么？比如：半碗米饭加清蒸鱼"
          value={text}
          onChange={(e) => setText(e.target.value)}
          enterKeyHint="send"
          autoComplete="off"
        />
        <button className="btn btn-yellow" type="submit" disabled={parsing || !text.trim()}>
          {parsing ? '解析中…' : '记一笔'}
        </button>
      </form>
      <div className="subactions">
        <span className="muted" style={{ fontSize: 12 }}>
          运动也能写，比如「游泳 45 分钟」
        </span>
        <button className="linkbtn" onClick={() => setOpen({ kind: 'manual' })}>
          从食物库添加
        </button>
      </div>
      {error && <div className="error">{error}</div>}

      <div className="section">
        {MEAL_ORDER.map((meal) => {
          const list = entries.filter((e) => e.meal === meal);
          if (!list.length) return null;
          const sum = entriesTotals(list);
          return (
            <div className="meal" key={meal}>
              <div className="meal-head">
                <h2>{MEAL_LABEL[meal]}</h2>
                <span className="num">{fmt(sum.kcal)}</span>
              </div>
              {list.map((e) => {
                const kcal = fmt(itemTotals(e.per100, e.grams).kcal);
                const low = e.confidence === 'low';
                return (
                  <button key={e.id} className={`row${low ? ' row-warn' : ''}`} onClick={() => setOpen({ kind: 'edit', entry: e })}>
                    <span>{e.name}</span>
                    {e.food_id && <span className="tag">常用</span>}
                    <span className="grams">{fmt(e.grams)} g</span>
                    <span className="kcal">{kcal}</span>
                    {low && <span className="note">估算的，可能有偏差{e.assumption ? `：${e.assumption}` : ''}。点开可改克数。</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
        {!entries.length && <div className="empty">{isToday ? '今天还没记录。吃了什么，在上面说一句就行。' : '这天没有饮食记录。'}</div>}

        <div className="tiles">
          {exercises.length ? (
            <button className="tile tile-blue" onClick={() => setOpen({ kind: 'exercise', entry: exercises[0] })}>
              <span className="t-label">
                {exercises.map((x) => `${x.activity} ${x.minutes} 分钟`).join('，')}
              </span>
              <span className="t-value">−{fmt(burned)}</span>
              <span className="t-sub">kcal 消耗{exercises.length > 1 ? '，点开逐条查看' : ''}</span>
            </button>
          ) : (
            <div className="tile tile-blue">
              <span className="t-label">还没有运动记录</span>
              <span className="t-value">0</span>
              <span className="t-sub">在上面写一句就能记</span>
            </div>
          )}
          <button className="tile tile-yellow" onClick={() => setOpen({ kind: 'weight' })}>
            <span className="t-label">{todayWeight !== null ? '体重' : isToday ? '今天还没称体重' : '这天没称体重'}</span>
            <span className="t-value">{todayWeight !== null ? todayWeight.toFixed(1) : '+ kg'}</span>
            <span className="t-sub">{todayWeight !== null ? 'kg，点开可修改' : '点这里记录'}</span>
          </button>
        </div>
        {exercises.length > 1 && (
          <div>
            {exercises.map((x) => (
              <button key={x.id} className="row" onClick={() => setOpen({ kind: 'exercise', entry: x })}>
                <span>{x.activity}</span>
                <span className="grams">{x.minutes} 分钟</span>
                <span className="kcal">−{fmt(x.kcal)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {open?.kind === 'confirm' && (
        <ConfirmSheet
          result={open.result}
          rawText={open.text}
          date={date}
          foods={foods}
          weightKg={weightKg}
          onClose={close}
          onSaved={() => {
            setText('');
            onFoodsChanged();
            changed();
          }}
        />
      )}
      {open?.kind === 'edit' && (
        <EditEntrySheet
          entry={open.entry}
          onClose={close}
          onChanged={() => {
            onFoodsChanged();
            changed();
          }}
        />
      )}
      {open?.kind === 'exercise' && <ExerciseSheet entry={open.entry} onClose={close} onChanged={changed} />}
      {open?.kind === 'manual' && <ManualAddSheet foods={foods} date={date} defaultMeal={guessMeal()} onClose={close} onChanged={changed} />}
      {open?.kind === 'weight' && <WeightSheet date={date} current={todayWeight} onClose={close} onChanged={changed} />}
    </>
  );
}
