import { useEffect, useRef, useState } from 'react';
import { PosterTopbar } from '../components/PosterTopbar';
import { mountPosterGlass } from './home/posterGlass';
import './home/home.css';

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
      <PosterTopbar current="/" />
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
