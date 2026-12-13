import { useState } from 'react';
import { supabase } from '../lib/supabase';

export function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: err } =
      mode === 'in'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    if (err) {
      const m = err.message;
      setError(
        /invalid login/i.test(m)
          ? '邮箱或密码不对'
          : /signups not allowed|signup is disabled/i.test(m)
            ? '已经关闭了新用户注册，请直接登录'
            : /email not confirmed/i.test(m)
              ? '邮箱还没验证：去 Supabase 关掉 Confirm email 再试'
              : m,
      );
      setBusy(false);
    }
  }

  return (
    <form className="login" onSubmit={submit}>
      <h1>{mode === 'in' ? '登录' : '注册'}</h1>
      <label className="field">
        邮箱
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field">
        密码
        <input
          type="password"
          autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {error && <div className="error">{error}</div>}
      <button className="btn btn-yellow" type="submit" disabled={busy}>
        {busy ? '请稍等…' : mode === 'in' ? '登录' : '注册并登录'}
      </button>
      <button type="button" className="linkbtn" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
        {mode === 'in' ? '第一次用？注册' : '已有账号？登录'}
      </button>
    </form>
  );
}
