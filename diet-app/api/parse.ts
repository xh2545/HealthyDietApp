import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

/**
 * POST /api/parse
 * Body: { text, now_local, foods: [{ id, name, aliases, default_grams, serving_label }] }
 * Header: Authorization: Bearer <Supabase access token>
 *
 * Turns one sentence into structured food items and exercises. The model only
 * understands the sentence and estimates grams and per-100 g values; every total
 * is computed by the app, never by the model.
 */

const ACTIVITY_KEYS = [
  'walking', 'brisk_walking', 'running', 'cycling', 'swimming', 'strength_training', 'hiit',
  'yoga', 'pilates', 'climbing', 'stairs', 'dance', 'stretching', 'other',
] as const;

const per100Schema = {
  type: 'object',
  properties: {
    kcal: { type: 'number' },
    protein: { type: 'number' },
    carbs: { type: 'number' },
    fat: { type: 'number' },
    fiber: { type: 'number' },
  },
  required: ['kcal', 'protein', 'carbs', 'fat', 'fiber'],
};

const TOOL = {
  name: 'record_log',
  description: '把用户的一句话拆成食物条目和运动条目。',
  input_schema: {
    type: 'object',
    properties: {
      meal: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: '食物名，用用户的说法，简洁' },
            quantity_text: { type: 'string', description: '原话里的份量，如「一碗」「半个」' },
            matched_food_id: { type: ['string', 'null'], description: '命中「我的食物库」时填它的 id，否则 null' },
            grams: { type: 'number', description: '估计的可食部分克数' },
            per100: per100Schema,
            confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
            assumption: { type: 'string', description: '一句话说明份量和做法的假设' },
          },
          required: ['name', 'quantity_text', 'matched_food_id', 'grams', 'per100', 'confidence', 'assumption'],
        },
      },
      exercises: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            activity: { type: 'string', description: '运动名称，用用户的说法' },
            activity_key: { type: 'string', enum: ACTIVITY_KEYS },
            minutes: { type: 'number' },
            intensity: { type: 'string', enum: ['low', 'moderate', 'high'] },
            watch_kcal: { type: ['number', 'null'], description: '用户明确说了手表/设备显示的活动消耗才填，否则 null' },
          },
          required: ['activity', 'activity_key', 'minutes', 'intensity', 'watch_kcal'],
        },
      },
    },
    required: ['meal', 'items', 'exercises'],
  },
};

const SYSTEM = `你是一个饮食记录助手，负责把用户的一句话（中文、英文或混写）拆成结构化记录。只通过 record_log 工具输出。

规则：
1. 先匹配「我的食物库」：说法和某个食物的名称或别名意思相同，就填它的 matched_food_id，per100 照抄库里的数值（库里没有给就按常识估），grams 用用户说的份量，没说份量就用 default_grams。
2. 没匹配上的食物：给出每 100 g 可食部分的热量、蛋白质、碳水、脂肪、膳食纤维，以及估计克数。不要给整份的总数，不要做任何加总。
3. 中文量词要换算成克：一碗米饭约 150 g；一大碗汤面连汤约 600 g；一个鸡蛋约 50 g；一勺蛋白粉约 30 g；半个、两口等按比例。外卖和餐馆菜按常见店里份量估，油和酱汁要算进去。
4. confidence：命中食物库或有明确克数为 high；常见单一食材为 medium；餐馆菜、复合菜、份量模糊为 low。assumption 用一句中文写清假设，例如「按一大碗约 600 g、含汤估算」。
5. 一个食物一项，配料能分开就分开（例如「米饭 + 清蒸鱼」是两项）；一道菜里的配料不用拆。
6. meal：原话提到早餐/午饭/晚饭/加餐就用它；没提就按当前时间推断：10:30 前早餐，10:30–14:30 午餐，17:00–21:30 晚餐，其余加餐。
7. 运动放进 exercises：识别运动类型（activity_key 选最接近的）、分钟数、强度。没提强度就用 moderate。只有用户明确说了手表或设备显示的消耗，才填 watch_kcal。
8. 句子里没有食物就 items 为空数组，没有运动就 exercises 为空数组。`;

function num(v: unknown, fallback = 0, max = 100000): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(n, max);
}

function str(v: unknown, max = 200): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function sanitize(input: any, foodIds: Set<string>) {
  const meal = oneOf(input?.meal, ['breakfast', 'lunch', 'dinner', 'snack'] as const, 'snack');
  const items = (Array.isArray(input?.items) ? input.items : []).slice(0, 20).map((it: any) => ({
    name: str(it?.name, 60) || '未命名食物',
    quantity_text: str(it?.quantity_text, 40),
    matched_food_id: typeof it?.matched_food_id === 'string' && foodIds.has(it.matched_food_id) ? it.matched_food_id : null,
    grams: num(it?.grams, 100, 5000),
    per100: {
      kcal: num(it?.per100?.kcal, 0, 900),
      protein: num(it?.per100?.protein, 0, 100),
      carbs: num(it?.per100?.carbs, 0, 100),
      fat: num(it?.per100?.fat, 0, 100),
      fiber: num(it?.per100?.fiber, 0, 100),
    },
    confidence: oneOf(it?.confidence, ['high', 'medium', 'low'] as const, 'medium'),
    assumption: str(it?.assumption, 160),
  }));
  const exercises = (Array.isArray(input?.exercises) ? input.exercises : []).slice(0, 10).map((ex: any) => ({
    activity: str(ex?.activity, 40) || '运动',
    activity_key: oneOf(ex?.activity_key, ACTIVITY_KEYS, 'other'),
    minutes: num(ex?.minutes, 30, 600),
    intensity: oneOf(ex?.intensity, ['low', 'moderate', 'high'] as const, 'moderate'),
    watch_kcal: ex?.watch_kcal === null || ex?.watch_kcal === undefined ? null : num(ex.watch_kcal, 0, 5000),
  }));
  return { meal, items, exercises };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: '只支持 POST' });
    return;
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseAnon = process.env.VITE_SUPABASE_ANON_KEY;
  if (!apiKey || !supabaseUrl || !supabaseAnon) {
    res.status(500).json({ error: '服务端环境变量没配好：需要 ANTHROPIC_API_KEY、VITE_SUPABASE_URL、VITE_SUPABASE_ANON_KEY' });
    return;
  }

  // Only a signed-in user may spend API credit.
  const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  if (!token) {
    res.status(401).json({ error: '没有登录' });
    return;
  }
  const supabase = createClient(supabaseUrl, supabaseAnon, { auth: { persistSession: false } });
  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData?.user) {
    res.status(401).json({ error: '登录已过期，请重新登录' });
    return;
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body ?? {};
  const text = str(body.text, 500).trim();
  if (!text) {
    res.status(400).json({ error: '内容是空的' });
    return;
  }
  const nowLocal = str(body.now_local, 40);
  const foods = (Array.isArray(body.foods) ? body.foods : []).slice(0, 300);
  const foodIds = new Set<string>(foods.map((f: { id: unknown }) => String(f.id)));
  const library = foods.length
    ? foods
        .map((f: any) => {
          const aliases = Array.isArray(f.aliases) && f.aliases.length ? `（别名：${f.aliases.join('、')}）` : '';
          const serving = f.default_grams ? `，默认 ${f.default_grams} g${f.serving_label ? `＝${f.serving_label}` : ''}` : '';
          const p = f.per100 ?? {};
          return `- id=${f.id}：${f.name}${aliases}${serving}，每100g ${p.kcal ?? '?'}kcal 蛋白${p.protein ?? '?'} 碳水${p.carbs ?? '?'} 脂肪${p.fat ?? '?'} 纤维${p.fiber ?? '?'}`;
        })
        .join('\n')
    : '（空）';

  const userMessage = `当前时间：${nowLocal || '未知'}

我的食物库：
${library}

要记录的话：
${text}`;

  let anthropicRes: Response;
  try {
    anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: process.env.CLAUDE_MODEL || 'claude-haiku-5-5',
        max_tokens: 2000,
        system: SYSTEM,
        tools: [TOOL],
        tool_choice: { type: 'tool', name: 'record_log' },
        messages: [{ role: 'user', content: userMessage }],
      }),
    });
  } catch {
    res.status(502).json({ error: '连不上 Claude API，稍后再试' });
    return;
  }

  if (!anthropicRes.ok) {
    const detail = await anthropicRes.text();
    const hint =
      anthropicRes.status === 401
        ? 'API key 无效，检查 Vercel 里的 ANTHROPIC_API_KEY'
        : anthropicRes.status === 400 && detail.includes('credit')
          ? 'Console 里的额度用完了，去充值'
          : anthropicRes.status === 404
            ? '模型名不对，检查 Vercel 里的 CLAUDE_MODEL'
            : `Claude API 返回 ${anthropicRes.status}`;
    res.status(502).json({ error: hint });
    return;
  }

  const data = (await anthropicRes.json()) as { content?: Array<{ type: string; input?: unknown }> };
  const toolUse = data.content?.find((c) => c.type === 'tool_use');
  if (!toolUse?.input) {
    res.status(502).json({ error: '没能解析这句话，换个说法试试' });
    return;
  }

  res.status(200).json(sanitize(toolUse.input, foodIds));
}
