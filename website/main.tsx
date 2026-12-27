import { lazy, Suspense, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { PosterTopbar } from './components/PosterTopbar';
import { Home } from './pages/Home';
import { Schedule } from './pages/Schedule';
import { SiteFooter } from './components/SiteFooter';
import { Help } from './pages/Help';
import { About } from './pages/About';

import { SessionGate, ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage, VerifyPage } from './pages/account/AuthPages';
import './global.css';
import './site.css';
import './afisha/style.css';
import './afisha/integration.css';

const ShiftPreview = lazy(() => import('./shifts/Preview'));
const TicketPreview = lazy(() => import('./pages/account/TicketPreview'));
const accountPages: Partial<Record<string, ComponentType>> = {
  '/account/profile': SessionGate,
  '/register': RegisterPage,
  '/login': LoginPage,
  '/verify': VerifyPage,
  '/forgot-password': ForgotPasswordPage,
  '/reset-password': ResetPasswordPage,
};

if (['/account', '/account/activities'].includes(location.pathname.replace(/\/$/, ''))) {
  const hash = location.pathname.includes('activities') ? '#activities' : location.hash;
  history.replaceState(null, '', '/account/profile' + location.search + hash);
}
const route = window.location.pathname.replace(/\/$/, '') || '/';
const ticketPreview = route === '/preview/ticket';
const AccountScreen = accountPages[route];
const isAdminLogin = route === '/login' && new URLSearchParams(window.location.search).get('next') === 'admin';
const pageNames: Record<string, string> = {
  '/preview/ticket': 'Мой билет',
  '/schedule': 'Расписание',
  '/help': 'Помощь',
  '/about': 'О событии',
  '/register': 'Регистрация',
  '/login': isAdminLogin ? 'Вход · Админ' : 'Вход',
  '/account/profile': 'Личный кабинет',
  '/verify': 'Подтверждение почты',
  '/forgot-password': 'Восстановление пароля',
  '/reset-password': 'Новый пароль',
};

const pageName = pageNames[route];
document.title = pageName ?? 'THERE YOU ARE';
document.body.classList.toggle('account-theme', Boolean(AccountScreen) && !isAdminLogin);
const isHome = !ticketPreview && !AccountScreen && !['/schedule', '/about', '/help'].includes(route);
document.documentElement.classList.toggle('afisha', !isAdminLogin);
document.documentElement.classList.toggle('application-theme', ticketPreview || (Boolean(AccountScreen) && !isAdminLogin));
document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isAdminLogin ? '#141007' : '#000000');
if (isHome && !location.hash && performance.getEntriesByType('navigation').some(e => (e as PerformanceNavigationTiming).type === 'reload')) {
  history.scrollRestoration = 'manual';
  window.scrollTo(0,0);
}

function App() {
  if (import.meta.env.DEV && route === '/account/profile' && location.search === '?preview=shifts') {
    return <Suspense fallback={null}><ShiftPreview /></Suspense>;
  }
  if (ticketPreview) return <Suspense fallback={null}><TicketPreview /></Suspense>;
  if (isHome) return <><PosterTopbar current="/" /><Home /></>;
  if (route === '/schedule') return <><PosterTopbar current="/schedule" /><Schedule /></>;
  if (route === '/help') return <><PosterTopbar current="/help" /><Help /><SiteFooter /></>;
  if (isAdminLogin) return <SessionGate><LoginPage /></SessionGate>;
  if (route === '/login' || route === '/register') return <><PosterTopbar /><SessionGate>
    {route === '/login' ? <LoginPage /> : <RegisterPage />}
  </SessionGate></>;
  if (AccountScreen === SessionGate) return <SessionGate />;
  if (AccountScreen) return <><PosterTopbar /><AccountScreen /></>;

  return <><PosterTopbar /><About /></>;
}

if (AccountScreen) {
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
}
createRoot(document.getElementById('app')!).render(<App />);
