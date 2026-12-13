import { DEFAULT_SETTINGS } from './defaults';
import { supabase } from './supabase';
import type { DayType, ExerciseEntry, Food, FoodEntry, Per100, Settings, WeightEntry } from './types';

/**
 * Data access. Two implementations behind one interface:
 * Supabase (real, synced) and localStorage (demo mode, this browser only).
 */
export interface Store {
  foodEntries(from: string, to: string): Promise<FoodEntry[]>;
  addFoodEntries(list: Omit<FoodEntry, 'id'>[]): Promise<FoodEntry[]>;
  updateFoodEntry(id: string, patch: Partial<Omit<FoodEntry, 'id'>>): Promise<void>;
  deleteFoodEntry(id: string): Promise<void>;

  foods(): Promise<Food[]>;
  saveFood(food: Omit<Food, 'id'> & { id?: string }): Promise<Food>;
  deleteFood(id: string): Promise<void>;

  exercises(from: string, to: string): Promise<ExerciseEntry[]>;
  addExercises(list: Omit<ExerciseEntry, 'id'>[]): Promise<ExerciseEntry[]>;
  deleteExercise(id: string): Promise<void>;

  weights(from: string, to: string): Promise<WeightEntry[]>;
  setWeight(date: string, kg: number | null): Promise<void>;

  dayPlans(from: string, to: string): Promise<Record<string, DayType>>;
  setDayPlan(date: string, type: DayType | null): Promise<void>;

  settings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
}

// ---------- row mapping ----------

type Per100Row = { kcal_100g: number; protein_100g: number; carbs_100g: number; fat_100g: number; fiber_100g: number };

const toPer100 = (r: Per100Row): Per100 => ({
  kcal: Number(r.kcal_100g),
  protein: Number(r.protein_100g),
  carbs: Number(r.carbs_100g),
  fat: Number(r.fat_100g),
  fiber: Number(r.fiber_100g),
});

const fromPer100 = (p: Per100): Per100Row => ({
  kcal_100g: p.kcal,
  protein_100g: p.protein,
  carbs_100g: p.carbs,
  fat_100g: p.fat,
  fiber_100g: p.fiber,
});

/* eslint-disable @typescript-eslint/no-explicit-any */
const rowToEntry = (r: any): FoodEntry => ({
  id: r.id,
  eaten_on: r.eaten_on,
  meal: r.meal,
  name: r.name,
  grams: Number(r.grams),
  per100: toPer100(r),
  confidence: r.confidence,
  assumption: r.assumption,
  food_id: r.food_id,
  raw_text: r.raw_text,
  created_at: r.created_at,
});

const entryToRow = (e: Partial<Omit<FoodEntry, 'id'>>) => {
  const { per100, created_at: _c, ...rest } = e;
  void _c;
  return per100 ? { ...rest, ...fromPer100(per100) } : rest;
};

const rowToFood = (r: any): Food => ({
  id: r.id,
  name: r.name,
  aliases: r.aliases ?? [],
  per100: toPer100(r),
  default_grams: r.default_grams === null ? null : Number(r.default_grams),
  serving_label: r.serving_label,
  source: r.source,
});

const rowToExercise = (r: any): ExerciseEntry => ({
  id: r.id,
  done_on: r.done_on,
  activity: r.activity,
  activity_key: r.activity_key,
  minutes: Number(r.minutes),
  intensity: r.intensity,
  kcal: Number(r.kcal),
  kcal_source: r.kcal_source,
  raw_text: r.raw_text,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

// ---------- Supabase ----------

function supabaseStore(): Store {
  const db = supabase!;
  return {
    async foodEntries(from, to) {
      const rows = check(
        await db.from('food_entries').select('*').gte('eaten_on', from).lte('eaten_on', to).order('created_at'),
      );
      return rows.map(rowToEntry);
    },
    async addFoodEntries(list) {
      if (!list.length) return [];
      const rows = check(await db.from('food_entries').insert(list.map(entryToRow)).select('*'));
      return rows.map(rowToEntry);
    },
    async updateFoodEntry(id, patch) {
      check(await db.from('food_entries').update(entryToRow(patch)).eq('id', id));
    },
    async deleteFoodEntry(id) {
      check(await db.from('food_entries').delete().eq('id', id));
    },

    async foods() {
      return check(await db.from('foods').select('*').order('name')).map(rowToFood);
    },
    async saveFood(food) {
      const { id, per100, ...rest } = food;
      const row = { ...rest, ...fromPer100(per100) };
      const res = id
        ? await db.from('foods').update(row).eq('id', id).select('*').single()
        : await db.from('foods').insert(row).select('*').single();
      return rowToFood(check(res));
    },
    async deleteFood(id) {
      check(await db.from('foods').delete().eq('id', id));
    },

    async exercises(from, to) {
      const rows = check(
        await db.from('exercise_entries').select('*').gte('done_on', from).lte('done_on', to).order('created_at'),
      );
      return rows.map(rowToExercise);
    },
    async addExercises(list) {
      if (!list.length) return [];
      return check(await db.from('exercise_entries').insert(list).select('*')).map(rowToExercise);
    },
    async deleteExercise(id) {
      check(await db.from('exercise_entries').delete().eq('id', id));
    },

    async weights(from, to) {
      const rows = check(
        await db.from('weight_entries').select('date, weight_kg').gte('date', from).lte('date', to).order('date'),
      );
      return rows.map((r: { date: string; weight_kg: number }) => ({ date: r.date, weight_kg: Number(r.weight_kg) }));
    },
    async setWeight(date, kg) {
      if (kg === null) check(await db.from('weight_entries').delete().eq('date', date));
      else check(await db.from('weight_entries').upsert({ date, weight_kg: kg }, { onConflict: 'user_id,date' }));
    },

    async dayPlans(from, to) {
      const rows = check(await db.from('day_plans').select('date, day_type').gte('date', from).lte('date', to));
      return Object.fromEntries(rows.map((r: { date: string; day_type: DayType }) => [r.date, r.day_type]));
    },
    async setDayPlan(date, type) {
      if (type === null) check(await db.from('day_plans').delete().eq('date', date));
      else check(await db.from('day_plans').upsert({ date, day_type: type }, { onConflict: 'user_id,date' }));
    },

    async settings() {
      const row = check(await db.from('settings').select('profile, carb_cycle').maybeSingle()) as
        | { profile: Settings['profile']; carb_cycle: Settings['carb_cycle'] }
        | null;
      return row ? { profile: row.profile, carb_cycle: row.carb_cycle } : DEFAULT_SETTINGS;
    },
    async saveSettings(s) {
      check(
        await db
          .from('settings')
          .upsert({ profile: s.profile, carb_cycle: s.carb_cycle, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }),
      );
    },
  };
}

// ---------- localStorage (demo) ----------

interface LocalDB {
  foodEntries: FoodEntry[];
  foods: Food[];
  exercises: ExerciseEntry[];
  weights: WeightEntry[];
  dayPlans: Record<string, DayType>;
  settings: Settings;
}

const LS_KEY = 'diet-app-demo-v1';

function loadLocal(): LocalDB {
  const empty: LocalDB = { foodEntries: [], foods: [], exercises: [], weights: [], dayPlans: {}, settings: DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalDB>;
      return { ...empty, ...parsed, settings: parsed.settings ?? DEFAULT_SETTINGS };
    }
  } catch {
    /* storage unavailable or corrupt: start empty */
  }
  return empty;
}

function localStore(): Store {
  let db = loadLocal();
  const save = () => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(db));
    } catch {
      /* ignore */
    }
  };
  const id = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
  const inRange = (d: string, from: string, to: string) => d >= from && d <= to;

  return {
    async foodEntries(from, to) {
      return db.foodEntries.filter((e) => inRange(e.eaten_on, from, to));
    },
    async addFoodEntries(list) {
      const added = list.map((e) => ({ ...e, id: id(), created_at: new Date().toISOString() }));
      db = { ...db, foodEntries: [...db.foodEntries, ...added] };
      save();
      return added;
    },
    async updateFoodEntry(entryId, patch) {
      db = { ...db, foodEntries: db.foodEntries.map((e) => (e.id === entryId ? { ...e, ...patch } : e)) };
      save();
    },
    async deleteFoodEntry(entryId) {
      db = { ...db, foodEntries: db.foodEntries.filter((e) => e.id !== entryId) };
      save();
    },

    async foods() {
      return [...db.foods].sort((a, b) => a.name.localeCompare(b.name, 'zh'));
    },
    async saveFood(food) {
      const saved: Food = { ...food, id: food.id ?? id() };
      db = { ...db, foods: [...db.foods.filter((f) => f.id !== saved.id), saved] };
      save();
      return saved;
    },
    async deleteFood(foodId) {
      db = { ...db, foods: db.foods.filter((f) => f.id !== foodId) };
      save();
    },

    async exercises(from, to) {
      return db.exercises.filter((e) => inRange(e.done_on, from, to));
    },
    async addExercises(list) {
      const added = list.map((e) => ({ ...e, id: id() }));
      db = { ...db, exercises: [...db.exercises, ...added] };
      save();
      return added;
    },
    async deleteExercise(exId) {
      db = { ...db, exercises: db.exercises.filter((e) => e.id !== exId) };
      save();
    },

    async weights(from, to) {
      return db.weights.filter((w) => inRange(w.date, from, to)).sort((a, b) => (a.date < b.date ? -1 : 1));
    },
    async setWeight(date, kg) {
      const rest = db.weights.filter((w) => w.date !== date);
      db = { ...db, weights: kg === null ? rest : [...rest, { date, weight_kg: kg }] };
      save();
    },

    async dayPlans(from, to) {
      return Object.fromEntries(Object.entries(db.dayPlans).filter(([d]) => inRange(d, from, to)));
    },
    async setDayPlan(date, type) {
      const next = { ...db.dayPlans };
      if (type === null) delete next[date];
      else next[date] = type;
      db = { ...db, dayPlans: next };
      save();
    },

    async settings() {
      return db.settings;
    },
    async saveSettings(s) {
      db = { ...db, settings: s };
      save();
    },
  };
}

export const store: Store = supabase ? supabaseStore() : localStore();
