import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PosterTopbar } from '../../components/PosterTopbar';
import { paintEssayHaze } from './essayHaze';
import './application.css';

const draftKey = 'there-you-are-application';
const username = /^@?[a-zA-Z0-9_]{1,32}$/;
const fields = [
  { id: 'given-name', label: 'Имя' },
  { id: 'family-name', label: 'Фамилия' },
  { id: 'patronymic', label: 'Отчество' },
  { id: 'telegram', label: 'Юзернейм в Telegram' },
] as const;

function readDraft(): string[] | null {
  try {
    const draft: unknown = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
    if (
      Array.isArray(draft) && draft.length === fields.length
      && draft.every((value) => typeof value === 'string' && value.trim())
      && username.test(draft[3])
    ) {
      return draft;
    }
  } catch {
    // The form also works when browser storage is unavailable.
  }
  return null;
}

function clearDraft() {
  try {
    sessionStorage.removeItem(draftKey);
  } catch {
    // Browser storage is optional.
  }
}

export function ApplicationPage() {
  const [draft] = useState(readDraft);
  const [saved, setSaved] = useState(Boolean(draft));
  const [fileName, setFileName] = useState('');
  const banner = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const essayTitle = useRef<HTMLHeadingElement>(null);
  const essayFile = useRef<HTMLInputElement>(null);
  const haze = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const heading = title.current;
    const container = banner.current;
    if (!heading || !container) return;

    const fitTitle = () => {
      if (heading.offsetWidth) {
        heading.style.setProperty('--title-scale', String(container.clientWidth * 0.95 / heading.offsetWidth));
      }
    };
    const observer = new ResizeObserver(fitTitle);
    observer.observe(container);
    void document.fonts.ready.then(fitTitle);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (haze.current) paintEssayHaze(haze.current);
  }, []);

  function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const inputs = Array.from(formElement.querySelectorAll<HTMLInputElement>('input[required]'));
    const values = inputs.map((input) => {
      const value = input.value.trim();
      if (!value) {
        input.setCustomValidity('Заполни это поле.');
      } else if (input.id === 'telegram' && !username.test(value)) {
        input.setCustomValidity('Введи юзернейм в Telegram, например @username.');
      }
      return value;
    });
    if (!formElement.reportValidity()) return;

    try {
      sessionStorage.setItem(draftKey, JSON.stringify(values));
    } catch {
      // The essay can still be unlocked on this page.
    }
    setSaved(true);
    window.requestAnimationFrame(() => essayTitle.current?.focus());
  }

  function editDetails(event: FormEvent<HTMLFormElement>) {
    if (event.target instanceof HTMLInputElement) event.target.setCustomValidity('');
    if (saved) {
      clearDraft();
      setSaved(false);
    }
  }

  function resetApplication() {
    const inputs = form.current?.querySelectorAll('input');
    inputs?.forEach((input) => {
      input.value = '';
      input.setCustomValidity('');
    });
    clearDraft();
    if (essayFile.current) essayFile.current.value = '';
    setFileName('');
    setSaved(false);
    inputs?.[0]?.focus();
  }

  return (
    <>
      <PosterTopbar current="/account" />
      <main>
        <div className="application-banner" ref={banner}>
          <h1 ref={title}>Заявка</h1>
        </div>
        <div className="account-content">
          <section aria-labelledby="details-title">
            <h2 className="application-step-title" id="details-title">Данные о себе</h2>
            <form ref={form} className="application-form" autoComplete="off" onInput={editDetails} onSubmit={saveDetails}>
              <div className="application-fields">
                {fields.map(({ id, label }, index) => (
                  <label key={id} htmlFor={id}>
                    {label}
                    <input
                      id={id}
                      name={id}
                      type="text"
                      required
                      maxLength={id === 'telegram' ? 33 : 100}
                      defaultValue={draft?.[index]}
                      placeholder={id === 'telegram' ? '@username' : undefined}
                      autoCapitalize={id === 'telegram' ? 'off' : undefined}
                      spellCheck={id === 'telegram' ? false : undefined}
                    />
                  </label>
                ))}
              </div>
              <div className="application-actions">
                <button type="submit" className="application-action" disabled={saved}>Сохранить данные</button>
                <button type="button" className="application-reset" onClick={resetApplication}>Сбросить заявку</button>
                <span id="save-status" role="status">{saved ? 'Данные сохранены' : ''}</span>
              </div>
            </form>
          </section>
          <section className={saved ? 'essay-step' : 'essay-step is-locked'} aria-labelledby="essay-title">
            <div className="essay-content" inert={!saved}>
              <h2 ref={essayTitle} className="application-step-title" id="essay-title" tabIndex={-1}>Эссе</h2>
              <div className="essay-upload">
                <label htmlFor="essay-file">Прикрепить файл</label>
                <input
                  ref={essayFile}
                  id="essay-file"
                  type="file"
                  disabled={!saved}
                  onChange={(event) => setFileName(event.currentTarget.files?.[0]?.name ?? '')}
                />
                <p id="essay-file-status" role="status">{fileName ? `Выбран файл: ${fileName}` : ''}</p>
              </div>
            </div>
            <canvas ref={haze} className="essay-haze" aria-hidden="true" />
            <p className="essay-lock">Сначала сохрани данные о себе</p>
          </section>
        </div>
      </main>
    </>
  );
}
