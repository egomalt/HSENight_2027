import { favorites } from '../../afisha/favorites';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ParticipantTicket } from './ParticipantTicket';
import { PosterTopbar } from '../../components/PosterTopbar';
import { SiteFooter } from '../../components/SiteFooter';
import { ApplicationForm } from './ApplicationPage';
import { ActivitiesPanel } from './ActivitiesPage';
import { api, ApiError, type AccountState, type ActionResult, type Application } from '../../account/api';
import { localPlan } from '../../shifts/model';
import { ShiftView } from '../../shifts/ShiftView';
import '../../account.css';
import './admin-login.css';

function AuthLayout({ title, lead, children, after }: { title: string; lead?: string; children: ReactNode; after?: ReactNode }) {
  return (
    <>
      <main className="account-page">
        <div className="account-layout">
          <header className="account-intro">
            <p className="account-date">20–21 февраля 2027</p>
            <h1 className={title.split(' ').some(word => word.length > 12) ? 'long-title' : undefined}>{title}</h1>
            {lead && <p className="account-lead">{lead}</p>}
          </header>
          <div className="account-panel">{children}</div>
        </div>
        {after}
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password'));
    if (password !== data.get('passwordAgain')) { setError('Пароли не совпадают.'); return; }
    setBusy(true); setError('');
    try {
      await api<ActionResult>('/auth/register-username', 'POST', { name: data.get('name'), username: data.get('username'), password });
      window.location.assign('/account/profile');
    } catch (reason) { setError((reason as Error).message); setBusy(false); }
  }

  return <AuthLayout title="Регистрация" lead="Создай аккаунт, чтобы подать заявку и после одобрения записаться на активности.">
    <form className="account-form" onSubmit={submit}>
      <label>Как к тебе обращаться<input name="name" autoComplete="name" minLength={2} maxLength={80} required placeholder="Имя и фамилия" /></label>
      <label>Логин
        <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
          pattern="[A-Za-z0-9_]{3,24}" minLength={3} maxLength={24} aria-describedby="account-username-hint" required placeholder="например, solyanka_27" />
        <small id="account-username-hint">3–24 латинские буквы, цифры или подчёркивания.</small>
      </label>
      <label>Пароль<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required placeholder="От 12 символов" /></label>
      <label>Повтори пароль<input name="passwordAgain" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
      {error && <Message text={error} error />}
      <button className="account-submit" type="submit" disabled={busy}>{busy ? 'Создаём аккаунт…' : 'Создать аккаунт'}</button>
      <p className="account-footnote">Уже есть аккаунт? <a href="/login">Войти</a></p>
    </form>
  </AuthLayout>;
}

function destination(account: AccountState) {
  const next = new URLSearchParams(location.search).get('next');
  if (account.role !== 'participant') return '/admin' + (next === 'admin' ? location.hash : '');
  return '/account/profile';
}

export function SessionGate({ children }: { children?: ReactNode }) {
  const [session, setSession] = useState<AccountState | null>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const path = location.pathname.replace(/\/$/, '');
    const guestPage = path === '/login' || path === '/register';
    async function check() {
      try {
        const account = await api<AccountState>('/auth/me');
        if (!active) return;
        if (guestPage || account.role !== 'participant') location.replace(destination(account));
        else setSession(account);
      } catch (error) {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) {
          if (guestPage) setSession(null);
          else location.replace('/login');
        } else setFailed(true);
      }
    }
    void check();
    return () => { active = false; };
  }, []);

  if (failed) return <main className="account-page"><p role="alert">Не удалось проверить вход.</p>
    <button className="account-submit" onClick={() => location.reload()}>Повторить</button></main>;
  if (session === undefined) return <main className="account-page" role="status">Проверяем вход…</main>;
  if (session && !children) return <AccountPage initial={session} />;
  return children;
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
      const account = await api<AccountState>('/auth/me');
      window.location.replace(destination(account));
    } catch (reason) { setError((reason as Error).message); setBusy(false); }
  }

  const form = (
    <form className="account-form" onSubmit={submit}>
      <label>Логин или почта
        <input name="email" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required placeholder="Введи логин или почту" />
      </label>
      <label>Пароль<input name="password" type="password" autoComplete="current-password" required placeholder={adminLogin ? 'Введи пароль' : 'Твой пароль'} /></label>
      {error && <Message text={error} error />}
      <button className="account-submit" type="submit" disabled={busy}>
        {busy ? 'Входим…' : 'Войти'} <span aria-hidden="true">↗</span>
      </button>
      {!adminLogin && <p className="account-footnote">Впервые здесь? <a href="/register">Создать аккаунт</a></p>}
    </form>
  );

  if (!adminLogin) return <AuthLayout title="Вход в кабинет"><div className="participant-login">{form}</div></AuthLayout>;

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

function AccountPage({ initial }: { initial: AccountState }) {
  const [state, setState] = useState(initial);
  const [plan] = useState(() => localPlan(initial.user.username || initial.user.email || ''));
  const [onDuty, setOnDuty] = useState(Boolean(plan));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [debugLink, setDebugLink] = useState<string | null>(null);

  async function act(path: '/auth/logout' | '/auth/resend-verification') {
    setBusy(true); setError(''); setMessage(''); setDebugLink(null);
    try {
      const result = await api<ActionResult>(path, 'POST', undefined, state.csrf_token);
      setMessage(result.message);
      setDebugLink(result.debug_link ?? null);
      if (path === '/auth/logout') { window.location.replace('/login'); return; }
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) location.replace('/login');
      else setError((reason as Error).message);
    } finally { setBusy(false); }
  }

  function updateApplication(application: Application) {
    setState(current => ({
      ...current,
      application_decision: application.decision,
      application_details_required: application.details_required,
      registration: null,
    }));
  }

  const logout = (<div className="account-logout">
        {error && <Message text={error} error />}
        <div className="account-actions">
          <button type="button" className="account-quiet" disabled={busy} onClick={() => act('/auth/logout')}>Выйти из аккаунта</button>
        </div>
      </div>);
  if (plan && onDuty) return <>
    <PosterTopbar current="/account"/>
    <main className="account-page">
      <ShiftView plan={plan} name={state.user.name}/>
      <div className="account-actions"><button onClick={()=>setOnDuty(false)}>К заявке и билету</button></div>
      {logout}
    </main>
  </>;
  const switchView = plan && <button className="post-return" onClick={()=>setOnDuty(true)}>Мои посты</button>;
  if (state.ticket && state.registration?.status === 'confirmed') {
    return <ParticipantTicket account={{ ticket: state.ticket, csrf: state.csrf_token }}
      activities={<ActivitiesPanel />} logout={<>{switchView}{logout}</>}/>;
  }
  return <><PosterTopbar current="/account" />
    <main className="wrap">
      <div className="pageHead"><h1>Личный кабинет</h1></div>
      <div className="accountGrid">
        <nav className="side" aria-label="Кабинет">
          <a href="#application" aria-current="page">Моя заявка</a>
          {state.can_apply && <a href="#essay-title">Эссе</a>}
          <a href="/schedule#favorites">Избранное <span>{favorites().size}</span></a>
          {switchView}
        </nav>
        <section className="editor" id="application">
    <div className="account-dashboard">
      <div className="account-person"><h2>{state.user.name}</h2><p>{state.user.username ?? state.user.email}</p></div>
      <div className="account-ticket">
        <span>Статус заявки</span>
        <strong>{profileStatus(state)}</strong>
      </div>
      {message && <Message text={message} />}
      <DevLink href={debugLink} label="Открыть письмо подтверждения" />
      <div className="account-actions">
        {!state.can_apply && <button type="button" disabled={busy} onClick={() => act('/auth/resend-verification')}>Отправить письмо ещё раз ↗</button>}
      </div>
    </div>
          {state.can_apply && <ApplicationForm
            key={[state.registration?.status, state.application_decision, state.application_details_required].join(':')}
            owner={state.user.username || state.user.email || state.user.name}
            csrfToken={state.csrf_token} onChange={updateApplication} />}
          {logout}
        </section>
      </div>
    </main>
    <SiteFooter/>
  </>;
}

function profileStatus(state: AccountState) {
  if (!state.can_apply) return 'Подтверди почту, чтобы подать заявку.';
  if (state.application_details_required) return 'Заполни данные о себе заново. Эссе сохранено.';
  if (state.application_decision === 'pending') return 'Заявка на рассмотрении.';
  if (state.application_decision === 'rejected') return 'Заявка отклонена.';
  if (state.registration?.status === 'cancelled') return 'Участие отменено. Можно подать новую заявку.';
  return 'Сохрани данные о себе и прикрепи эссе.';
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
