import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { SiteFooter } from '../../components/SiteChrome';
import { api, type AccountState, type ActionResult } from '../../account/api';
import '../../account.css';
import './admin-login.css';

function AuthLayout({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <>
      <main className="account-page">
        <h1>{title}</h1>
        {lead && <p>{lead}</p>}
        {children}
      </main>
      <SiteFooter />
    </>
  );
}

function Message({ text, error = false }: { text: string; error?: boolean }) {
  return <p className={`account-message${error ? ' is-error' : ''}`} role={error ? 'alert' : 'status'}>{text}</p>;
}

function DevLink({ href, label }: { href?: string | null; label: string }) {
  return href ? <a className="account-dev-link" href={href}>{label} ↗ <small>Локальная проверка</small></a> : null;
}

export function RegisterPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<ActionResult | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get('password'));
    if (password !== data.get('passwordAgain')) { setError('Пароли не совпадают'); return; }
    setBusy(true); setError('');
    try {
      setDone(await api<ActionResult>('/auth/register', 'POST', { name: data.get('name'), email: data.get('email'), password }));
      form.reset();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  return <AuthLayout title="Регистрация" lead="Создай аккаунт и подтверди почту, чтобы подать заявку на Ночь Солянки.">
    {done ? <div className="account-result"><Message text={done.message} /><DevLink href={done.debug_link} label="Подтвердить почту" /><a href="/account/profile">Открыть кабинет</a></div> : <form className="account-form" onSubmit={submit}>
      <label>Как к тебе обращаться<input name="name" autoComplete="name" minLength={2} maxLength={80} required placeholder="Имя и фамилия" /></label>
      <label>Почта<input name="email" type="email" autoComplete="email" required placeholder="name@example.com" /></label>
      <label>Пароль<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required placeholder="От 12 символов" /></label>
      <label>Повтори пароль<input name="passwordAgain" type="password" autoComplete="new-password" minLength={12} required placeholder="Тот же пароль" /></label>
      {error && <Message text={error} error />}
      <button className="account-submit" type="submit" disabled={busy}>{busy ? 'Создаём аккаунт…' : 'Создать аккаунт ↗'}</button>
      <p className="account-footnote">Уже есть аккаунт? <a href="/login">Войти</a></p>
    </form>}
  </AuthLayout>;
}

export function LoginPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const next = new URLSearchParams(window.location.search).get('next');
  const adminLogin = next === 'admin';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      await api<ActionResult>('/auth/login', 'POST', { email: data.get('email'), password: data.get('password') });
      if (adminLogin) await api('/admin/workspace');
      window.location.assign(next === 'admin' ? '/admin' + window.location.hash : next === 'application' ? '/account' : '/account/profile');
    } catch (reason) { setError((reason as Error).message); setBusy(false); }
  }

  const form = (
    <form className="account-form" onSubmit={submit}>
      <label>{adminLogin ? 'Почта или логин' : 'Почта'}
        <input name="email" type={adminLogin ? 'text' : 'email'} autoComplete="username" autoCapitalize="none" spellCheck={false} required placeholder={adminLogin ? 'Введи почту или логин' : 'name@example.com'} />
      </label>
      <label>Пароль<input name="password" type="password" autoComplete="current-password" required placeholder={adminLogin ? 'Введи пароль' : 'Твой пароль'} /></label>
      {error && <Message text={error} error />}
      <button className="account-submit" type="submit" disabled={busy}>
        {busy ? 'Входим…' : 'Войти'} <span aria-hidden="true">↗</span>
      </button>
      {!adminLogin && <p className="account-footnote"><a href="/forgot-password">Забыл пароль?</a></p>}
    </form>
  );

  if (!adminLogin) return <AuthLayout title="Вход в кабинет">{form}</AuthLayout>;

  return (
    <div className="admin-login">
      <header className="admin-login-bar">
        <a className="admin-login-brand" href="/">THERE YOU ARE</a>
        <a className="admin-login-back" href="/">На сайт <span aria-hidden="true">↗</span></a>
      </header>
      <main className="admin-login-panel" aria-labelledby="admin-login-title">
        <div className="admin-login-intro">
          <h1 id="admin-login-title">Вход для <span>организаторов</span></h1>
          <p>Управление Ночью Солянки</p>
        </div>
        <div className="admin-login-fields">{form}</div>
      </main>
    </div>
  );
}

export function AccountPage() {
  const [state, setState] = useState<AccountState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [debugLink, setDebugLink] = useState<string | null>(null);

  async function refresh() {
    try { setState(await api<AccountState>('/auth/me')); }
    catch { setState(null); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);

  async function act(path: string, method: string) {
    if (!state) return;
    setBusy(true); setError(''); setMessage(''); setDebugLink(null);
    try {
      const result = await api<ActionResult>(path, method, undefined, state.csrf_token);
      setMessage(result.message);
      setDebugLink(result.debug_link ?? null);
      if (path === '/auth/logout') { window.location.assign('/login'); return; }
      await refresh();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  return <AuthLayout title="Личный кабинет">
    {loading ? <Message text="Загружаем аккаунт…" /> : !state ? (
      <div className="account-actions">
        <a href="/login">Войти</a>
        <form action="/register"><button type="submit">Зарегистрироваться</button></form>
      </div>
    ) : <div className="account-dashboard">
      <div className="account-person"><h2>{state.user.name}</h2><p>{state.user.email}</p></div>
      <div className="account-ticket">
        <span>НОЧЬ СОЛЯНКИ · 20—21.02.2027</span>
        <strong>{profileStatus(state)}</strong>
      </div>
      {error && <Message text={error} error />}{message && <Message text={message} />}
      <DevLink href={debugLink} label="Открыть письмо подтверждения" />
      <div className="account-actions">
        {!state.user.email_verified && <button type="button" disabled={busy} onClick={() => act('/auth/resend-verification', 'POST')}>Отправить письмо ещё раз ↗</button>}
        {state.user.email_verified && <a href="/account">{state.application_decision ? 'Открыть заявку' : 'Подать заявку'}</a>}
        {state.registration?.status === 'confirmed' && <button type="button" disabled={busy} onClick={() => act('/registration', 'DELETE')}>Отменить участие</button>}
        <button type="button" className="account-quiet" disabled={busy} onClick={() => act('/auth/logout', 'POST')}>Выйти из аккаунта</button>
      </div>
    </div>}
  </AuthLayout>;
}

function profileStatus(state: AccountState) {
  if (!state.user.email_verified) return 'Подтверди почту, чтобы подать заявку.';
  if (state.application_details_required) return 'Заполни данные о себе заново. Эссе сохранено.';
  if (state.application_decision === 'pending') return 'Заявка на рассмотрении.';
  if (state.application_decision === 'rejected') return 'Заявка отклонена.';
  if (state.registration?.status === 'confirmed') return 'Заявка одобрена. Ты в списке участников.';
  if (state.registration?.status === 'cancelled') return 'Участие отменено.';
  return 'Подай заявку, чтобы принять участие.';
}

export function VerifyPage() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? new URLSearchParams(window.location.search).get('token');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function confirm() {
    if (!token) return;
    setBusy(true); setError('');
    try { await api<ActionResult>('/auth/verify', 'POST', { token }); setDone(true); window.history.replaceState(null, '', '/verify'); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  return <AuthLayout title="Подтверждение почты">
    {done ? <div className="account-result"><h2>Почта подтверждена.</h2><a className="account-submit as-link" href="/account">Перейти к заявке ↗</a></div> : <div className="account-result"><p>{token ? 'Подтверди адрес, чтобы подать заявку.' : 'В ссылке нет кода подтверждения. Открой ссылку из письма.'}</p>{error && <Message text={error} error />}<button className="account-submit" type="button" disabled={!token || busy} onClick={confirm}>{busy ? 'Подтверждаем…' : 'Подтвердить почту ↗'}</button></div>}
  </AuthLayout>;
}

export function ForgotPasswordPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<ActionResult | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get('email');
    setBusy(true); setError('');
    try { setDone(await api<ActionResult>('/auth/forgot-password', 'POST', { email })); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  return <AuthLayout title="Восстановление пароля" lead="Введи почту аккаунта — пришлём ссылку для восстановления.">
    {done ? <div className="account-result"><Message text={done.message} /><DevLink href={done.debug_link} label="Восстановить пароль" /><a className="account-text-link" href="/login">Ко входу →</a></div> : <form className="account-form" onSubmit={submit}><label>Почта<input name="email" type="email" autoComplete="email" required placeholder="name@example.com" /></label>{error && <Message text={error} error />}<button className="account-submit" type="submit" disabled={busy}>{busy ? 'Отправляем…' : 'Отправить ссылку ↗'}</button></form>}
  </AuthLayout>;
}

export function ResetPasswordPage() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? new URLSearchParams(window.location.search).get('token');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password'));
    if (password !== data.get('passwordAgain')) { setError('Пароли не совпадают'); return; }
    setBusy(true); setError('');
    try { await api<ActionResult>('/auth/reset-password', 'POST', { token, password }); setDone(true); window.history.replaceState(null, '', '/reset-password'); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  return <AuthLayout title="Новый пароль" lead="После смены пароля войди в аккаунт заново.">
    {done ? <div className="account-result"><Message text="Пароль изменён" /><a className="account-submit as-link" href="/login">Войти ↗</a></div> : <form className="account-form" onSubmit={submit}><label>Новый пароль<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required placeholder="От 12 символов" /></label><label>Повтори пароль<input name="passwordAgain" type="password" autoComplete="new-password" minLength={12} required placeholder="Тот же пароль" /></label>{!token && <Message text="В ссылке нет кода восстановления" error />}{error && <Message text={error} error />}<button className="account-submit" type="submit" disabled={!token || busy}>{busy ? 'Сохраняем…' : 'Сохранить новый пароль ↗'}</button></form>}
  </AuthLayout>;
}
