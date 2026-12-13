import { useEffect, useState } from 'react';
import { addDays, dayRange, fromISODate, today } from '../lib/dates';
import { adaptiveTdee, baselineTdee, dayTypeFor, entriesTotals, latestWeight, targetFor, trendWeight } from '../lib/nutrition';
import { store } from '../lib/store';
import type { DayType, ExerciseEntry, FoodEntry, Settings, WeightEntry } from '../lib/types';
import { fmt } from './ui';

const DAYS = 28;

interface Data {
  entries: FoodEntry[];
  exercises: ExerciseEntry[];
  weights: WeightEntry[];
  plans: Record<string, DayType>;
}

const shortDate = (d: string) => {
  const x = fromISODate(d);
  return `${x.getMonth() + 1}/${x.getDate()}`;
};

export function Trends({ settings }: { settings: Settings }) {
  const end = today();
  const start = addDays(end, -(DAYS - 1));
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      store.foodEntries(start, end),
      store.exercises(start, end),
      store.weights(addDays(start, -7), end),
      store.dayPlans(start, end),
    ])
      .then(([entries, exercises, weights, plans]) => setData({ entries, exercises, weights, plans }))
      .catch((e) => setError(e instanceof Error ? e.message : '读取失败'));
  }, [start, end]);

  if (error) return <div className="error">{error}</div>;
  if (!data) return <div className="empty">加载中…</div>;

  const days = dayRange(start, end);
  const intake: Record<string, number> = {};
  for (const d of days) {
    const list = data.entries.filter((e) => e.eaten_on === d);
    if (list.length) intake[d] = entriesTotals(list).kcal;
  }
  const targets = days.map((d) => targetFor(settings.carb_cycle.dayTypes[dayTypeFor(settings, d, data.plans[d])]).kcal);

  // Exclude today from averages: it is usually still in progress.
  const lastFull = addDays(end, -1);
  const last7 = dayRange(addDays(lastFull, -6), lastFull).filter((d) => intake[d]);
  const avg7 = last7.length ? last7.reduce((a, d) => a + intake[d], 0) / last7.length : null;
  const ex7 = data.exercises.filter((x) => x.done_on >= addDays(lastFull, -6) && x.done_on <= lastFull).reduce((a, x) => a + x.kcal, 0) / 7;
  const weightNow = latestWeight(data.weights, settings.profile.weight_kg);
  const formula = baselineTdee(settings.profile, weightNow) + ex7;
  const adaptive = adaptiveTdee(intake, data.weights, lastFull);

  // ---- intake chart ----
  const W = 340;
  const H = 170;
  const padL = 34;
  const padB = 22;
  const maxK = Math.max(1800, ...Object.values(intake), ...targets) * 1.05;
  const bw = (W - padL) / DAYS;
  const y = (k: number) => (H - padB) - (k / maxK) * (H - padB - 8);
  const ticks = [0, 500, 1000, 1500, 2000].filter((t) => t <= maxK);

  // ---- weight chart ----
  const wPoints = data.weights.filter((w) => w.date >= start);
  const trend = days.map((d) => ({ d, v: trendWeight(data.weights, d) })).filter((p) => p.v !== null) as { d: string; v: number }[];
  const allW = [...wPoints.map((w) => w.weight_kg), ...trend.map((t) => t.v)];
  const wMin = allW.length ? Math.floor(Math.min(...allW) - 0.5) : 0;
  const wMax = allW.length ? Math.ceil(Math.max(...allW) + 0.5) : 1;
  const xOf = (d: string) => padL + (days.indexOf(d) + 0.5) * bw;
  const yW = (v: number) => (H - padB) - ((v - wMin) / (wMax - wMin)) * (H - padB - 8);
  const trendPath = trend.map((p, i) => `${i ? 'L' : 'M'}${xOf(p.d).toFixed(1)} ${yW(p.v).toFixed(1)}`).join(' ');

  return (
    <>
      <header className="topbar">
        <h1>
          趋势 <small>最近 {DAYS} 天</small>
        </h1>
      </header>

      <section className="card">
        <h2>消耗估算</h2>
        <div className="kv">
          <div className="stat">
            <span className="label">近 7 天平均摄入</span>
            <span className="value">
              {avg7 === null ? '—' : fmt(avg7)} <small>kcal</small>
            </span>
          </div>
          <div className="stat">
            <span className="label">每周体重变化（趋势）</span>
            <span className="value">
              {adaptive.weeklyChangeKg === null ? '—' : `${adaptive.weeklyChangeKg > 0 ? '+' : ''}${adaptive.weeklyChangeKg.toFixed(2)}`} <small>kg</small>
            </span>
          </div>
          <div className="stat">
            <span className="label">公式估算的每日消耗</span>
            <span className="value">
              {fmt(formula)} <small>kcal</small>
            </span>
          </div>
          <div className="stat">
            <span className="label">按数据反推的实际消耗</span>
            <span className="value">
              {adaptive.tdee === null ? (
                <small>
                  积累中 {adaptive.loggedDays}/{adaptive.neededDays} 天
                </small>
              ) : (
                <>
                  {adaptive.tdee} <small>kcal</small>
                </>
              )}
            </span>
          </div>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          实际消耗用最近 3 周的平均摄入和体重趋势反推，会自动抵消记录里习惯性的高估或低估。数据够了以后，以它为准。
        </p>
      </section>

      <section className="card">
        <h2>每天吃了多少</h2>
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="最近 28 天每日摄入与目标">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" />
              <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="var(--muted)">
                {t}
              </text>
            </g>
          ))}
          {days.map((d, i) => {
            const k = intake[d];
            const x = padL + i * bw;
            return (
              <g key={d}>
                {k !== undefined && (
                  <rect x={x + 1.5} y={y(k)} width={bw - 3} height={(H - padB) - y(k)} rx="2.5" fill={k > targets[i] ? 'var(--blue-deep)' : 'var(--blue)'} />
                )}
                <line x1={x + 1} x2={x + bw - 1} y1={y(targets[i])} y2={y(targets[i])} stroke="#c9ad12" strokeWidth="2" />
              </g>
            );
          })}
          {[0, 7, 14, 21, 27].map((i) => (
            <text key={i} x={i === 27 ? W - 2 : padL + (i + 0.5) * bw} y={H - 6} textAnchor={i === 27 ? 'end' : 'middle'} fontSize="10" fill="var(--muted)">
              {shortDate(days[i])}
            </text>
          ))}
        </svg>
        <div className="legend">
          <span><i style={{ background: 'var(--blue)' }} />在目标内</span>
          <span><i style={{ background: 'var(--blue-deep)' }} />超过目标</span>
          <span><i style={{ background: '#c9ad12', height: 3 }} />当天目标</span>
        </div>
      </section>

      <section className="card">
        <h2>体重</h2>
        {wPoints.length ? (
          <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="最近 28 天体重与 7 日趋势">
            {[wMin, (wMin + wMax) / 2, wMax].map((t) => (
              <g key={t}>
                <line x1={padL} x2={W} y1={yW(t)} y2={yW(t)} stroke="var(--line)" strokeWidth="1" />
                <text x={padL - 6} y={yW(t) + 4} textAnchor="end" fontSize="10" fill="var(--muted)">
                  {t.toFixed(1)}
                </text>
              </g>
            ))}
            {wPoints.map((w) => (
              <circle key={w.date} cx={xOf(w.date)} cy={yW(w.weight_kg)} r="3" fill="var(--blue-pale)" />
            ))}
            {trend.length > 1 && <path d={trendPath} fill="none" stroke="var(--blue-deep)" strokeWidth="2.5" strokeLinejoin="round" />}
            {[0, 7, 14, 21, 27].map((i) => (
              <text key={i} x={i === 27 ? W - 2 : padL + (i + 0.5) * bw} y={H - 6} textAnchor={i === 27 ? 'end' : 'middle'} fontSize="10" fill="var(--muted)">
                {shortDate(days[i])}
              </text>
            ))}
          </svg>
        ) : (
          <div className="empty">还没有体重记录。在「今天」页点黄色那块就能记。</div>
        )}
        <div className="legend">
          <span><i style={{ background: 'var(--blue-pale)', borderRadius: 999 }} />每次称重</span>
          <span><i style={{ background: 'var(--blue-deep)', height: 3 }} />7 天平均趋势</span>
        </div>
      </section>
    </>
  );
}
