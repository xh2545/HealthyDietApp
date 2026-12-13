import { supabase } from './supabase';
import type { Food, ParseResult } from './types';

function nowLocal(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Sends one sentence to /api/parse. Throws an Error whose message is safe to show. */
export async function parseSentence(text: string, foods: Food[]): Promise<ParseResult> {
  if (!supabase) {
    throw new Error('演示模式没有连接大模型。可以先用「从食物库添加」手动记录。');
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('登录已过期，请重新登录');

  let res: Response;
  try {
    res = await fetch('/api/parse', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        text,
        now_local: nowLocal(),
        foods: foods.map((f) => ({
          id: f.id,
          name: f.name,
          aliases: f.aliases,
          default_grams: f.default_grams,
          serving_label: f.serving_label,
          per100: f.per100,
        })),
      }),
    });
  } catch {
    throw new Error('网络不通，稍后再试。也可以先用「从食物库添加」手动记录。');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `解析失败（${res.status}）`);
  return body as ParseResult;
}
