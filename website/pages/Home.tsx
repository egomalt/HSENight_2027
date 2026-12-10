import { SiteFooter } from '../components/SiteFooter';
import { ExcerptWall } from '../components/ExcerptWall';
import { PosterTopbar } from '../components/PosterTopbar';
import { excerpts } from '../data/excerpts';
import './home/home.css';

const title = 'THERE YOU ARE';
export function Home() {
  return (
    <>
      <PosterTopbar current="/" />
      <main className="liner">
        <header className="liner-cover">
          <div className="liner-print">
            <ExcerptWall />
            <h1 className="liner-title" lang="en" aria-label={title}>
              <span className="liner-ink" aria-hidden="true" data-title={title}><span>{title}</span></span>
            </h1>
          </div>
          <div className="liner-caption">
            <span><time dateTime="2027-02-20">20</time>–<time dateTime="2027-02-21">21 февраля 2027</time></span>
            <a href="#excerpts">К отрывкам <span aria-hidden="true">↓</span></a>
          </div>
        </header>
        <dl id="excerpts" aria-label="Отрывки и возможные ассоциации" className="liner-list">
          {excerpts.map(({ line, state, track, artist, writers, source }) => (
            <div className="liner-pair" key={line}>
              <dt lang="en">{line}</dt>
              <dd className="liner-state">{state}</dd>
              <dd className="liner-credit">
                <a lang="en" href={source}>{track}</a>
                {' · '}{writers.length === 1 && writers[0] === artist
                  ? <>Автор и исполнитель — <span lang="en">{artist}</span></>
                  : <><span lang="en">{artist}</span> · {writers.length === 1 ? 'Автор' : 'Авторы'} — <span lang="en">{writers.join(', ')}</span></>}
              </dd>
            </div>
          ))}
        </dl>
      </main>
      <SiteFooter />
    </>
  );
}
