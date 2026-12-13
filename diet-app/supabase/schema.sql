-- 减脂 App 数据库结构。在 Supabase → SQL Editor 里整段粘贴运行一次即可。
-- 每张表都开启 RLS：只能读写自己 user_id 的数据。

create table if not exists public.foods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  aliases text[] not null default '{}',
  kcal_100g numeric not null default 0,
  protein_100g numeric not null default 0,
  carbs_100g numeric not null default 0,
  fat_100g numeric not null default 0,
  fiber_100g numeric not null default 0,
  default_grams numeric,
  serving_label text,
  source text not null default 'label' check (source in ('label','estimate','usda')),
  created_at timestamptz not null default now()
);

create table if not exists public.food_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  eaten_on date not null,
  meal text not null check (meal in ('breakfast','lunch','dinner','snack')),
  name text not null,
  grams numeric not null,
  kcal_100g numeric not null default 0,
  protein_100g numeric not null default 0,
  carbs_100g numeric not null default 0,
  fat_100g numeric not null default 0,
  fiber_100g numeric not null default 0,
  confidence text not null default 'medium' check (confidence in ('high','medium','low')),
  assumption text,
  food_id uuid references public.foods on delete set null,
  raw_text text,
  created_at timestamptz not null default now()
);
create index if not exists food_entries_user_day on public.food_entries (user_id, eaten_on);

create table if not exists public.exercise_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  done_on date not null,
  activity text not null,
  activity_key text not null default 'other',
  minutes numeric not null default 0,
  intensity text not null default 'moderate' check (intensity in ('low','moderate','high')),
  kcal numeric not null default 0,
  kcal_source text not null default 'met' check (kcal_source in ('met','watch')),
  raw_text text,
  created_at timestamptz not null default now()
);
create index if not exists exercise_entries_user_day on public.exercise_entries (user_id, done_on);

create table if not exists public.weight_entries (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  weight_kg numeric not null,
  primary key (user_id, date)
);

create table if not exists public.day_plans (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  day_type text not null check (day_type in ('low','mid','high')),
  primary key (user_id, date)
);

create table if not exists public.settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  profile jsonb not null,
  carb_cycle jsonb not null,
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['foods','food_entries','exercise_entries','weight_entries','day_plans','settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format(
      'create policy "own rows" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())',
      t
    );
  end loop;
end $$;
