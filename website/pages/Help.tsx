import { previewHref } from '../preview';


export function Help() {
  return (
    <main className="wrap info">
      <div className="pageHead"><h1>Помощь</h1></div>
      <details>
        <summary>Как подать заявку?</summary>
        <p>Сохрани данные о себе. Напиши эссе в кабинете или загрузи файл, прикрепи его и отправь заявку.</p>
        <a href={previewHref('/account/profile')}>Перейти к заявке</a>
      </details>
      <details>
        <summary>Какой файл можно прикрепить?</summary>
        <p>Эссе можно загрузить в формате PDF, DOCX или TXT. Максимальный размер файла — 10 МБ.</p>
      </details>
      <details>
        <summary>Как узнать статус заявки?</summary>
        <p>Статус заявки отображается в личном кабинете.</p>
        <a href={previewHref('/account/profile')}>Посмотреть статус</a>
      </details>
      <details>
        <summary>Что делать, если не получается войти?</summary>
        <p>Если аккаунт создан по почте, можно запросить ссылку для смены пароля. Для аккаунта с логином обратись к организаторам.</p>
        <a href={previewHref('/forgot-password')}>Восстановить пароль по почте</a>
      </details>
      <details>
        <summary>Где посмотреть программу Ночи?</summary>
        <p>В расписании указаны время и аудитория каждого события. Во время Ночи там появится список того, что идёт сейчас.</p>
        <a href={previewHref('/schedule')}>Открыть расписание</a>
      </details>
    </main>
  );
}
