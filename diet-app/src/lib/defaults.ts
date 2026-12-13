import type { DayType, Meal, Settings } from './types';

/**
 * Generic starting values, used until the user saves their own in Settings.
 * Personal numbers live in the database, never in this file.
 */
export const DEFAULT_SETTINGS: Settings = {
  profile: {
    sex: 'female',
    age: 30,
    height_cm: 165,
    weight_kg: 60,
    activity_factor: 1.3,
  },
  carb_cycle: {
    dayTypes: {
      low: { carbs: 100, protein: 100, fat: 50 },
      mid: { carbs: 150, protein: 100, fat: 45 },
      high: { carbs: 200, protein: 100, fat: 40 },
    },
    //        Sun     Mon    Tue     Wed    Thu    Fri     Sat
    weekly: ['high', 'low', 'high', 'low', 'mid', 'high', 'low'],
  },
};

export const DAY_TYPE_LABEL: Record<DayType, string> = {
  low: '低碳日',
  mid: '中碳日',
  high: '高碳日',
};

export const MEAL_LABEL: Record<Meal, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '加餐',
};

export const MEAL_ORDER: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export const WEEKDAY_LABEL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
