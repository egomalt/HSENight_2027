import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { SiteHeader } from './components/SiteChrome';
import { Home } from './pages/Home';
import { Schedule } from './pages/Schedule';
import { About } from './pages/About';
import '../shared/global.css';
import './site.css';

const Game = lazy(() => import('../mini-game/Game').then(({ Game }) => ({ default: Game })));

const route = window.location.pathname.replace(/\/$/, '') || '/';
const titles: Record<string, string> = {
  '/': 'Ночь Солянки — 20–21 февраля 2027',
  '/schedule': 'Расписание — Ночь Солянки',
  '/game': 'Мини-игра — Ночь Солянки',
  '/about': 'О событии — Ночь Солянки',
};

document.title = titles[route] ?? titles['/'];
document.body.classList.toggle('game-theme', route === '/game');

function App() {
  return (
    <>
      <SiteHeader route={route} />
      {route === '/game' ? <Suspense fallback={<main className="game-loading" role="status">Загрузка игры…</main>}><Game /></Suspense> : route === '/schedule' ? <Schedule /> : route === '/about' ? <About /> : <Home />}
    </>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
