import { createRoot } from 'react-dom/client';
import { SiteHeader } from './components/SiteChrome';
import { Home } from './pages/Home';
import { Game } from './pages/Game';
import { Schedule } from './pages/Schedule';
import { About } from './pages/About';
import '../styles.css';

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
      {route === '/game' ? <Game /> : route === '/schedule' ? <Schedule /> : route === '/about' ? <About /> : <Home />}
    </>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
