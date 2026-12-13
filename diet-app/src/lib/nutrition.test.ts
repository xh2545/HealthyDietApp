import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './defaults';
import { addDays } from './dates';
import {
  adaptiveTdee,
  baselineTdee,
  bmr,
  checkPer100,
  dayTypeFor,
  entriesTotals,
  exerciseKcal,
  itemTotals,
  perServingToPer100,
  targetFor,
  trendWeight,
} from './nutrition';

describe('targets', () => {
  it('derives kcal from macros', () => {
    expect(targetFor({ carbs: 100, protein: 100, fat: 50 }).kcal).toBe(1250);
    expect(targetFor({ carbs: 150, protein: 100, fat: 45 }).kcal).toBe(1405);
    expect(targetFor({ carbs: 200, protein: 100, fat: 40 }).kcal).toBe(1560);
  });

  it('follows the weekly schedule and respects overrides', () => {
    // 2026-12-13 is a Sunday, 2026-12-14 a Monday, 2026-12-17 a Thursday
    expect(dayTypeFor(DEFAULT_SETTINGS, '2026-12-13')).toBe('high');
    expect(dayTypeFor(DEFAULT_SETTINGS, '2026-12-14')).toBe('low');
    expect(dayTypeFor(DEFAULT_SETTINGS, '2026-12-17')).toBe('mid');
    expect(dayTypeFor(DEFAULT_SETTINGS, '2026-12-14', 'high')).toBe('high');
  });
});

describe('food math', () => {
  const yogurt = { kcal: 76, protein: 10, carbs: 4, fat: 2, fiber: 0 };

  it('scales per-100g values by grams', () => {
    const t = itemTotals(yogurt, 170);
    expect(t.kcal).toBeCloseTo(129.2);
    expect(t.protein).toBeCloseTo(17);
  });

  it('sums entries', () => {
    const t = entriesTotals([
      { per100: yogurt, grams: 100 },
      { per100: yogurt, grams: 50 },
    ]);
    expect(t.kcal).toBeCloseTo(114);
  });

  it('keeps kcal that agrees with the macros', () => {
    const r = checkPer100(yogurt); // 4*10+4*4+9*2 = 74, within 15%
    expect(r.adjusted).toBe(false);
    expect(r.per100.kcal).toBe(76);
  });

  it('replaces kcal that disagrees with the macros by more than 15%', () => {
    const r = checkPer100({ kcal: 200, protein: 10, carbs: 10, fat: 2, fiber: 0 }); // macros say 98
    expect(r.adjusted).toBe(true);
    expect(r.per100.kcal).toBe(98);
  });

  it('converts per-serving label values', () => {
    const p = perServingToPer100({ kcal: 120, protein: 24, carbs: 3, fat: 1.5, fiber: 0 }, 30);
    expect(p.kcal).toBe(400);
    expect(p.protein).toBe(80);
  });
});

describe('energy', () => {
  it('computes Mifflin-St Jeor BMR', () => {
    // 10*60 + 6.25*165 - 5*30 - 161 = 1320.25
    expect(bmr(DEFAULT_SETTINGS.profile, 60)).toBe(1320);
    expect(baselineTdee(DEFAULT_SETTINGS.profile, 60)).toBe(Math.round(1320 * 1.3));
  });

  it('computes MET exercise calories', () => {
    expect(exerciseKcal('strength_training', 'moderate', 60, 60)).toBe(300);
    expect(exerciseKcal('unknown', 'moderate', 60, 30)).toBe(120);
  });

  it('averages weigh-ins over the trailing 7 days', () => {
    const w = [
      { date: '2026-12-01', weight_kg: 62 },
      { date: '2026-12-05', weight_kg: 61 },
      { date: '2026-12-09', weight_kg: 60 },
    ];
    expect(trendWeight(w, '2026-12-07')).toBe(61.5);
    expect(trendWeight(w, '2026-12-20')).toBeNull();
  });

  it('needs enough data before giving an adaptive TDEE', () => {
    const r = adaptiveTdee({ '2026-12-13': 1300 }, [], '2026-12-13');
    expect(r.tdee).toBeNull();
    expect(r.loggedDays).toBe(1);
  });

  it('recovers TDEE from intake and weight change', () => {
    const end = '2026-12-31';
    const intake: Record<string, number> = {};
    const weights = [];
    // 21 days at 1400 kcal while trend falls 0.05 kg/day → deficit 385 kcal/day → TDEE 1785
    for (let i = 0; i < 21; i++) {
      const d = addDays(end, -20 + i);
      intake[d] = 1400;
      weights.push({ date: d, weight_kg: 62 - 0.05 * i });
    }
    const r = adaptiveTdee(intake, weights, end);
    expect(r.tdee).not.toBeNull();
    expect(r.tdee!).toBeGreaterThan(1770);
    expect(r.tdee!).toBeLessThan(1800);
    expect(r.weeklyChangeKg!).toBeCloseTo(-0.35, 2);
  });
});
