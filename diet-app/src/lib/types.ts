export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type DayType = 'low' | 'mid' | 'high';
export type Confidence = 'high' | 'medium' | 'low';
export type Intensity = 'low' | 'moderate' | 'high';

/** Nutrition per 100 g. */
export interface Per100 {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface FoodEntry {
  id: string;
  eaten_on: string; // YYYY-MM-DD, local date
  meal: Meal;
  name: string;
  grams: number;
  per100: Per100;
  confidence: Confidence;
  assumption: string | null;
  food_id: string | null;
  raw_text: string | null;
  created_at?: string;
}

export interface Food {
  id: string;
  name: string;
  aliases: string[];
  per100: Per100;
  default_grams: number | null;
  serving_label: string | null;
  source: 'label' | 'estimate' | 'usda';
}

export interface ExerciseEntry {
  id: string;
  done_on: string;
  activity: string;
  activity_key: string;
  minutes: number;
  intensity: Intensity;
  kcal: number;
  kcal_source: 'met' | 'watch';
  raw_text: string | null;
}

export interface WeightEntry {
  date: string;
  weight_kg: number;
}

export interface Macros {
  carbs: number;
  protein: number;
  fat: number;
}

export interface Profile {
  sex: 'female' | 'male';
  age: number;
  height_cm: number;
  weight_kg: number; // fallback when no weigh-in yet
  activity_factor: number; // daily life, excluding logged exercise
}

export interface CarbCycle {
  dayTypes: Record<DayType, Macros>;
  /** index 0 = Sunday … 6 = Saturday (JS getDay order) */
  weekly: DayType[];
}

export interface Settings {
  profile: Profile;
  carb_cycle: CarbCycle;
}

export interface Totals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

/** What /api/parse returns for one sentence. */
export interface ParsedFoodItem {
  name: string;
  quantity_text: string;
  matched_food_id: string | null;
  grams: number;
  per100: Per100;
  confidence: Confidence;
  assumption: string;
}

export interface ParsedExercise {
  activity: string;
  activity_key: string;
  minutes: number;
  intensity: Intensity;
  watch_kcal: number | null;
}

export interface ParseResult {
  meal: Meal;
  items: ParsedFoodItem[];
  exercises: ParsedExercise[];
}
