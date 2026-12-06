import { useEffect, useRef, useState } from 'react';
import { mountPosterGlass } from './home/posterGlass';
import './home/home.css';

const homeLinks = [
  ['/', 'Главная'],
  ['/schedule', 'Расписание'],
  ['/game', 'Мини-игра'],
] as const;

export function Home() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [posterReady, setPosterReady] = useState(false);

  useEffect(() => {
    if (canvas.current) {
      return mountPosterGlass(canvas.current, () => setPosterReady(true));
    }
  }, []);

  return (
    <>
      <div className="poster-topbar">
        <nav className="poster-nav" aria-label="Основная навигация">
          {homeLinks.map(([href, label]) => (
            <a key={href} href={href} aria-current={href === '/' ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
        <a className="poster-account" href="/account">Войти</a>
      </div>
      <main className={posterReady ? 'home-poster is-ready' : 'home-poster'}>
        <canvas ref={canvas} aria-hidden="true" />
        <header className="poster-copy">
          <h1 lang="en">THERE YOU ARE</h1>
          <p>
            <span><time dateTime="2027-02-20">20</time>–<time dateTime="2027-02-21">21</time></span>{' '}
            <span>февраля</span>{' '}
            <span>2027</span>
          </p>
        </header>
      </main>
      <div className="poster-scroll-space" aria-hidden="true" />
    </>
  );
}
