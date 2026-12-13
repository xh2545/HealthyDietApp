import { addDays, dayRange, weekday } from './dates';
import type {
  DayType,
  FoodEntry,
  Intensity,
  Macros,
  Per100,
  Profile,
  Settings,
  Totals,
  WeightEntry,
} from './types';

export const KCAL_PER_KG = 7700;

const round1 = (n: number) => Math.round(n * 10) / 10;

export function macroKcal(m: { protein: number; carbs: number; fat: number }): number {
  return m.protein * 4 + m.carbs * 4 + m.fat * 9;
}

/** Target calories always come from the macros, never typed separately. */
export function targetFor(m: Macros): Totals {
  return { kcal: Math.round(macroKcal(m)), protein: m.protein, carbs: m.carbs, fat: m.fat, fiber: 0 };
}

/**
 * Self-check: if the model's kcal disagrees with 4P+4C+9F by more than 15%,
 * trust the macros and flag the item.
 */
export function checkPer100(p: Per100): { per100: Per100; adjusted: boolean } {
  const fromMacros = macroKcal(p);
  if (fromMacros <= 0) return { per100: p, adjusted: false };
  const off = Math.abs(p.kcal - fromMacros) / fromMacros;
  if (p.kcal <= 0 || off > 0.15) {
    return { per100: { ...p, kcal: round1(fromMacros) }, adjusted: true };
  }
  return { per100: p, adjusted: false };
}

export function itemTotals(per100: Per100, grams: number): Totals {
  const f = grams / 100;
  return {
    kcal: per100.kcal * f,
    protein: per100.protein * f,
    carbs: per100.carbs * f,
    fat: per100.fat * f,
    fiber: per100.fiber * f,
  };
}

export function sumTotals(list: Totals[]): Totals {
  return list.reduce(
    (a, t) => ({
      kcal: a.kcal + t.kcal,
      protein: a.protein + t.protein,
      carbs: a.carbs + t.carbs,
      fat: a.fat + t.fat,
      fiber: a.fiber + t.fiber,
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
  );
}

export function entriesTotals(entries: Pick<FoodEntry, 'per100' | 'grams'>[]): Totals {
  return sumTotals(entries.map((e) => itemTotals(e.per100, e.grams)));
}

/** Convert label values given per serving into per 100 g. */
export function perServingToPer100(perServing: Per100, servingGrams: number): Per100 {
  if (servingGrams <= 0) return perServing;
  const f = 100 / servingGrams;
  return {
    kcal: round1(perServing.kcal * f),
    protein: round1(perServing.protein * f),
    carbs: round1(perServing.carbs * f),
    fat: round1(perServing.fat * f),
    fiber: round1(perServing.fiber * f),
  };
}

// ---------- Exercise ----------

/** MET values at moderate intensity (Compendium of Physical Activities, rounded). */
export const MET_TABLE: Record<string, { label: string; met: number }> = {
  walking: { label: '步行', met: 3.5 },
  brisk_walking: { label: '快走', met: 4.3 },
  running: { label: '跑步', met: 8.3 },
  cycling: { label: '骑车', met: 7.0 },
  swimming: { label: '游泳', met: 6.0 },
  strength_training: { label: '力量训练', met: 5.0 },
  hiit: { label: 'HIIT', met: 8.0 },
  yoga: { label: '瑜伽', met: 2.5 },
  pilates: { label: '普拉提', met: 3.0 },
  climbing: { label: '攀岩', met: 7.5 },
  stairs: { label: '爬楼梯', met: 8.0 },
  dance: { label: '跳舞', met: 5.0 },
  stretching: { label: '拉伸', met: 2.3 },
  other: { label: '其他运动', met: 4.0 },
};

const INTENSITY_FACTOR: Record<Intensity, number> = { low: 0.8, moderate: 1, high: 1.2 };

export function exerciseKcal(activityKey: string, intensity: Intensity, weightKg: number, minutes: number): number {
  const met = (MET_TABLE[activityKey] ?? MET_TABLE.other).met * INTENSITY_FACTOR[intensity];
  return Math.round(met * weightKg * (minutes / 60));
}

// ---------- Energy expenditure ----------

/** Mifflin-St Jeor basal metabolic rate. */
export function bmr(p: Profile, weightKg: number): number {
  const base = 10 * weightKg + 6.25 * p.height_cm - 5 * p.age;
  return Math.round(base + (p.sex === 'female' ? -161 : 5));
}

/** Daily expenditure without logged exercise (BMR × daily-life factor). */
export function baselineTdee(p: Profile, weightKg: number): number {
  return Math.round(bmr(p, weightKg) * p.activity_factor);
}

/** 7-day trailing average of weigh-ins ending on `date`; null if none in that window. */
export function trendWeight(weights: WeightEntry[], date: string): number | null {
  const from = addDays(date, -6);
  const inWindow = weights.filter((w) => w.date >= from && w.date <= date);
  if (inWindow.length === 0) return null;
  return inWindow.reduce((a, w) => a + w.weight_kg, 0) / inWindow.length;
}

export interface AdaptiveResult {
  tdee: number | null;
  loggedDays: number;
  neededDays: number;
  avgIntake: number | null;
  weeklyChangeKg: number | null;
}

/**
 * Data-derived TDEE: average intake minus the energy in the trend-weight change.
 * Needs at least `minDays` logged days in the window and a trend weight at both ends.
 */
export function adaptiveTdee(
  intakeByDate: Record<string, number>,
  weights: WeightEntry[],
  endDate: string,
  windowDays = 21,
  minDays = 14,
): AdaptiveResult {
  const start = addDays(endDate, -(windowDays - 1));
  const days = dayRange(start, endDate);
  const logged = days.filter((d) => (intakeByDate[d] ?? 0) > 0);
  const avgIntake = logged.length ? logged.reduce((a, d) => a + intakeByDate[d], 0) / logged.length : null;

  const wStart = trendWeight(weights, addDays(start, 6));
  const wEnd = trendWeight(weights, endDate);
  // Each trend point averages 7 days, so their centres sit windowDays - 7 days apart.
  const span = windowDays - 7;
  const weeklyChangeKg = wStart !== null && wEnd !== null ? ((wEnd - wStart) / span) * 7 : null;

  if (logged.length < minDays || avgIntake === null || wStart === null || wEnd === null) {
    return { tdee: null, loggedDays: logged.length, neededDays: minDays, avgIntake, weeklyChangeKg };
  }
  const tdee = avgIntake - ((wEnd - wStart) * KCAL_PER_KG) / span;
  return { tdee: Math.round(tdee), loggedDays: logged.length, neededDays: minDays, avgIntake, weeklyChangeKg };
}

// ---------- Carb cycling ----------

export function dayTypeFor(settings: Settings, date: string, override?: DayType | null): DayType {
  return override ?? settings.carb_cycle.weekly[weekday(date)];
}

export function latestWeight(weights: WeightEntry[], fallback: number): number {
  if (!weights.length) return fallback;
  return [...weights].sort((a, b) => (a.date < b.date ? 1 : -1))[0].weight_kg;
}
