import { previewHref } from '../preview';
import labelLogo from '../assets/26pm-white.svg';
import './poster-type.css';
import './site-footer.css';

const title = 'THERE YOU ARE';

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-columns">
        <div className="footer-brand">
          <a href={previewHref('/')} lang="en" aria-label={title}>
            <span className="liner-ink" aria-hidden="true" data-title={title}><span>{title}</span></span>
          </a>
          <p>20–21 февраля 2027</p>
        </div>
        <nav aria-label="Ссылки в подвале" className="footer-links">
          <h2>Информация</h2>
          <ul>
            <li><a href={previewHref('/about')}>О событии</a></li>
            <li><a href={previewHref('/schedule')}>Расписание</a></li>
            <li><a href={previewHref('/account/profile')}>Подать заявку</a></li>
            <li><a href={previewHref('/help')}>Помощь</a></li>
          </ul>
        </nav>
        <section className="footer-contacts" aria-labelledby="footer-contacts-title">
          <h2 id="footer-contacts-title">Контакты и адрес</h2>
          <address>
            <p>Москва, ул. Солянка, 14А, стр. 1</p>
            <p>Общая приёмная Лицея<br /><a href="mailto:school@hse.ru">school@hse.ru</a></p>
          </address>
        </section>
      </div>
      <div className="footer-credit">
        <p><strong>МатИнфо × МатФиз</strong></p>
        <img src={labelLogo} alt="26PM" width={1036} height={884} loading="lazy" />
      </div>
    </footer>
  );
}
