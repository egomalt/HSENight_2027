import { previewHref } from '../preview';
import './help.css';

export function Help() {
  return (
    <main className="help-page">
      <h1>Помощь</h1>
      <details>
        <summary>Как подать заявку?</summary>
        <p>Сохрани данные о себе. Затем подтверди почту, прикрепи эссе и отправь заявку.</p>
        <a href={previewHref('/account')}>Перейти к заявке</a>
      </details>
      <details>
        <summary>Какой файл можно прикрепить?</summary>
        <p>Эссе можно загрузить в формате PDF, DOCX или TXT. Максимальный размер файла — 10 МБ.</p>
      </details>
      <details>
        <summary>Как узнать статус заявки?</summary>
        <p>Открой страницу заявки под тем же аккаунтом, с которого её отправил.</p>
        <a href={previewHref('/account')}>Посмотреть статус</a>
      </details>
      <details>
        <summary>Что делать, если не получается войти?</summary>
        <p>Если забыл пароль, запроси ссылку для восстановления на почту, указанную при регистрации. Если письмо не пришло, проверь папку «Спам».</p>
        <a href={previewHref('/forgot-password')}>Восстановить пароль</a>
      </details>
      <details>
        <summary>Где посмотреть программу Ночи?</summary>
        <p>В расписании указаны время и аудитория каждого события. Во время Ночи там появится список того, что идёт сейчас.</p>
        <a href={previewHref('/schedule')}>Открыть расписание</a>
      </details>
    </main>
  );
}
