import { SiteFooter } from '../components/SiteFooter';

export function About() {
  return (
    <>
      <main className="wrap info">
        <div className="pageHead">
          <h1>О событии</h1>
          <p>20–21 февраля 2027 · 19:00–06:30 МСК</p>
        </div>
        <p>«Ночь Солянки» делают МатИнфо и МатФиз для лицеистов НИУ ВШЭ. Событие хостит лейбл 26PM.</p>
        <p>
          В <a href="/schedule">программе</a> лекции, воркшопы, музыка, настолки, мастер-классы и кинопоказ.
        </p>
        <address>
          Москва, ул. Солянка, 14А, стр. 1<br />
          Общая приёмная Лицея · <a href="mailto:school@hse.ru">school@hse.ru</a>
        </address>
        <a className="btn primary" href="/account">
          Моя заявка
        </a>
      </main>
      <SiteFooter />
    </>
  );
}
