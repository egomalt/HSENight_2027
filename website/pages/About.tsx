import { SiteFooter } from '../components/SiteFooter';

export function About() {
  return (
    <>
      <main className="editorial-page about-page content-width">
        <p className="eyebrow">26PM / МАТИНФО × МАТФИЗ</p>
        <h1>О Ночи<br />Солянки<span className="title-period">.</span></h1>
        <div className="about-grid">
          <p className="about-lead">Одна ночь, в которую лицей остаётся открытым для идей, музыки и встреч.</p>
          <div className="about-details">
            <p>«Ночь Солянки» делают МатИнфо и МатФиз для лицеистов НИУ ВШЭ. Событие хостит лейбл 26PM.</p>
            <p>В программе: лекции, воркшопы, музыка, настолки, мастер-классы и кинопоказ. Можно выбрать свой маршрут или просто идти на свет.</p>
            <p className="about-date">Ночь с 20 на 21 февраля 2027 года · Москва</p>
            <a className="inline-link" href="/game">Подняться на первый этаж <span aria-hidden="true">↗</span></a>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
