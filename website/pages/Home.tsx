import { SiteFooter } from '../components/SiteChrome';
import { FacadePicture } from '../../shared/FacadePicture';
import windowTeaser from '../assets/window-teaser-front.webp';

export function Home() {
  return (
    <>
      <main className="home-page">
        <section className="home-hero" aria-labelledby="home-title">
          <div className="hero-copy">
            <p className="eyebrow">МатИнфо × МатФиз представляют</p>
            <h1 id="home-title">Ночь<br />Солянки<span className="title-period">.</span></h1>
            <p className="hero-date">Ночь с 20 на 21 февраля 2027</p>
            <p className="hero-place">Для лицеистов НИУ ВШЭ</p>
            <div className="hero-actions">
              <a className="button button-primary" href="/game">Играть <span aria-hidden="true">↗</span></a>
              <a className="button button-text" href="/schedule">Смотреть расписание <span aria-hidden="true">→</span></a>
            </div>
            <p className="hero-label">Событие хостит 26PM</p>
          </div>
          <div className="hero-image">
            <div className="hero-scene"><FacadePicture className="hero-picture" /></div>
            <span className="hero-image-index">01 / НОЧЬ НА СОЛЯНКЕ</span>
          </div>
        </section>
        <section className="home-intro content-width" aria-labelledby="intro-title">
          <p className="section-index">01 / В ПРОГРАММЕ</p>
          <div><h2 id="intro-title">Лицей после заката<br />звучит по-другому.</h2>
            <p>Лекции, воркшопы, музыка, настолки, мастер-классы и кинопоказ. Одна ночь, три корпуса и много поводов задержаться.</p></div>
        </section>
        <section className="teaser content-width" aria-labelledby="teaser-title">
          <a className="teaser-art" href="/game?floor=1" aria-label="Начать мини-игру с первого этажа">
            <img src={windowTeaser} alt="Светящееся окно за крупной мозаикой" loading="lazy" />
          </a>
          <div className="teaser-copy">
            <p className="section-index">02 / ПОСЛЕДНИЙ КАДР</p>
            <h2 id="teaser-title">Пять этажей.<br />Первый открыт.</h2>
            <p>Остальные пока спрятаны за мозаикой. Отметь пройденный этаж, чтобы открылся следующий.</p>
            <a className="inline-link" href="/game?floor=1">Перейти в мини-игру <span aria-hidden="true">↗</span></a>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
