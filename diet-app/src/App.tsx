import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { FoodLibrary } from './components/FoodLibrary';
import { Login } from './components/Login';
import { SettingsPage } from './components/SettingsPage';
import { Today } from './components/Today';
import { Trends } from './components/Trends';
import { DEFAULT_SETTINGS } from './lib/defaults';
import { store } from './lib/store';
import { supabase } from './lib/supabase';
import type { Food, Settings } from './lib/types';

type Tab = 'today' | 'trends' | 'foods' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: '今天' },
  { id: 'trends', label: '趋势' },
  { id: 'foods', label: '食物库' },
  { id: 'settings', label: '设置' },
];

function Main() {
  const [tab, setTab] = useState<Tab>('today');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [foods, setFoods] = useState<Food[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadFoods = useCallback(() => {
    store.foods().then(setFoods).catch((e) => setError(e instanceof Error ? e.message : '读取食物库失败'));
  }, []);

  useEffect(() => {
    store
      .settings()
      .then(setSettings)
      .catch((e) => {
        setError(e instanceof Error ? e.message : '读取设置失败');
        setSettings(DEFAULT_SETTINGS);
      });
    loadFoods();
  }, [loadFoods]);

  if (!settings) return <div className="app"><div className="empty">加载中…</div></div>;

  return (
    <>
      <main className="app">
        {error && <div className="error">{error}</div>}
        {tab === 'today' && <Today settings={settings} foods={foods} onFoodsChanged={loadFoods} />}
        {tab === 'trends' && <Trends settings={settings} />}
        {tab === 'foods' && <FoodLibrary foods={foods} onChanged={loadFoods} />}
        {tab === 'settings' && <SettingsPage settings={settings} onSaved={setSettings} />}
      </main>
      <nav className="nav" aria-label="主导航">
        {TABS.map((t) => (
          <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
    </>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabase) return <Main />; // demo mode
  if (session === undefined) return <div className="app"><div className="empty">加载中…</div></div>;
  if (!session) return <Login />;
  return <Main key={session.user.id} />;
}
