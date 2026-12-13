import { lazy, Suspense, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { PosterTopbar } from './components/PosterTopbar';
import { SiteHeader } from './components/SiteChrome';
import { Home } from './pages/Home';
import { Schedule } from './pages/Schedule';
import { SiteFooter } from './components/SiteFooter';
import { Help } from './pages/Help';
import { About } from './pages/About';
import { previewPalette } from './preview';
import { siteYellow } from './theme';
import { SessionGate, ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage, VerifyPage } from './pages/account/AuthPages';
import '../shared/global.css';
import './site.css';

const TicketPreview = lazy(() => import('./pages/account/TicketPreview'));
const Game = lazy(() => import('../mini-game/Game').then(({ Game }) => ({ default: Game })));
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
  '/game': 'Мини-игра',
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
document.documentElement.style.setProperty('--site-yellow', siteYellow);
document.body.classList.toggle('game-theme', route === '/game');
document.body.classList.toggle('account-theme', Boolean(AccountScreen) && !isAdminLogin);
const isHome = !ticketPreview && !AccountScreen && !['/game', '/schedule', '/about', '/help'].includes(route);
const homePalette = isHome ? (previewPalette ?? 'pumpkin') : null;
document.documentElement.classList.toggle('poster-home', isHome);
document.documentElement.classList.toggle('poster-butter', homePalette === 'butter' || homePalette === 'pumpkin' || homePalette === 'cocoa' || homePalette === 'aubergine');
document.documentElement.classList.toggle('poster-pumpkin', homePalette === 'pumpkin');
document.documentElement.classList.toggle('poster-cocoa', homePalette === 'cocoa');
document.documentElement.classList.toggle('poster-heat', homePalette === 'heat');
document.documentElement.classList.toggle('poster-amethyst', homePalette === 'amethyst');
document.documentElement.classList.toggle('poster-forest', homePalette === 'forest');
document.documentElement.classList.toggle('poster-coastal', homePalette === 'coastal');
document.documentElement.classList.toggle('poster-aubergine', homePalette === 'aubergine');
document.documentElement.classList.toggle('application-theme', ticketPreview || (Boolean(AccountScreen) && !isAdminLogin));
document.documentElement.classList.toggle('schedule-theme', route === '/schedule');
document.documentElement.classList.toggle('help-theme', route === '/help');
if (isHome) {
  const paletteColors = { butter: '#f2e6b3', pumpkin: '#1b100b', cocoa: '#ffe4b5', aubergine: '#5b2a86', heat: '#0b0a0f', amethyst: '#22153c', forest: '#003e1f', coastal: '#0f3b59' };
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', homePalette ? paletteColors[homePalette] : '#160f0b');
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (navigation?.type === 'reload') {
    const previousRestoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    if (location.hash === '#excerpts') {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    window.scrollTo(0, 0);
    window.addEventListener('pageshow', () => {
      requestAnimationFrame(() => window.scrollTo(0, 0));
    }, { once: true });
    window.addEventListener('pagehide', () => {
      history.scrollRestoration = previousRestoration;
    }, { once: true });
  }
} else if (route === '/schedule' || route === '/help') {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', route === '/schedule' ? '#1b100b' : '#160f0b');
} else if (ticketPreview || Boolean(AccountScreen)) {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isAdminLogin ? '#141007' : '#1b100b');
}

function App() {
  if (ticketPreview) return <Suspense fallback={null}><TicketPreview /></Suspense>;
  if (isHome) return <Home />;
  if (route === '/schedule') return <><PosterTopbar current="/schedule" /><Schedule /></>;
  if (route === '/help') return <><PosterTopbar current="/help" /><Help /><SiteFooter /></>;
  if (isAdminLogin) return <SessionGate><LoginPage /></SessionGate>;
  if (route === '/login' || route === '/register') return <><PosterTopbar /><SessionGate>
    {route === '/login' ? <LoginPage /> : <RegisterPage />}
  </SessionGate></>;
  if (AccountScreen === SessionGate) return <SessionGate />;
  if (AccountScreen) return <><PosterTopbar /><AccountScreen /></>;

  return (
    <>
      <SiteHeader route={route} />
      {route === '/game' ? <Suspense fallback={<main className="game-loading" role="status">Загрузка игры…</main>}><Game /></Suspense>
        : <About />}
    </>
  );
}

if (AccountScreen) {
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
}
createRoot(document.getElementById('app')!).render(<App />);
