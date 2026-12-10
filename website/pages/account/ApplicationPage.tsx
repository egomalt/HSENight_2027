import { SiteFooter } from '../../components/SiteFooter';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PosterTopbar } from '../../components/PosterTopbar';
import { api, ApiError, uploadApplication, type AccountState, type Application, type ApplicationState, type SavedPersonalDetails } from '../../account/api';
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

function rememberLocalDetails(values: string[]) {
  try {
    sessionStorage.setItem(draftKey, JSON.stringify(values));
  } catch {
    // The form still works without browser storage.
  }
}

export function ApplicationPage() {
  const [draft] = useState(readDraft);
  const [saved, setSaved] = useState(Boolean(draft));
  const [fileName, setFileName] = useState('');
  const [submitted, setSubmitted] = useState<Application | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [accountLink, setAccountLink] = useState<string | null>(null);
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

  useEffect(() => {
    let active = true;
    void api<ApplicationState>('/application')
      .then(({ application, details }) => {
        if (!active) return;
        if (application) showSubmitted(application);
        else if (details) {
          fillDetails(details);
          clearDraft();
          setSaved(true);
        } else setSaved(false);
      })
      .catch((failure) => {
        if (active && !(failure instanceof ApiError && failure.status === 401)) {
          setStatus('Не удалось проверить сохранённую заявку.');
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function fillDetails(details: SavedPersonalDetails) {
    const values = [details.given_name, details.family_name, details.patronymic, details.telegram];
    fields.forEach(({ id }, index) => {
      const input = form.current?.elements.namedItem(id);
      if (input instanceof HTMLInputElement) input.value = values[index];
    });
  }

  function showSubmitted(application: Application) {
    fillDetails(application);
    clearDraft();
    setSaved(!application.details_required);
    setSubmitted(application);
    setAccountLink(null);
    if (application.details_required) setStatus('Данные о себе сброшены. Заполни их заново. Эссе сохранено.');
    else if (application.participation === 'confirmed') setStatus('Заявка одобрена. Ты в списке участников.');
    else if (application.participation === 'cancelled') setStatus('Участие отменено.');
    else if (application.decision === 'rejected') setStatus('Заявка отклонена.');
    else setStatus('Заявка отправлена и ждёт решения организаторов.');
  }

  async function sendApplication() {
    const file = essayFile.current?.files?.[0];
    if (!saved || submitting || submitted || !file || !form.current) return;
    setSubmitting(true);
    setStatus('Отправляем заявку…');
    setAccountLink(null);
    try {
      const account = await api<AccountState>('/auth/me');
      if (!account.user.email_verified) {
        setStatus('Подтверди почту в профиле перед отправкой.');
        setAccountLink('/account/profile');
        return;
      }
      const { application } = await uploadApplication(file, account.csrf_token);
      showSubmitted(application);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        setStatus('Войди или создай аккаунт, чтобы отправить заявку. Черновик останется в этой вкладке.');
        setAccountLink('/account/profile');
      } else {
        setStatus(failure instanceof Error ? failure.message : 'Не удалось отправить заявку.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || submitting) return;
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

    setSubmitting(true);
    setStatus('');
    try {
      const account = await api<AccountState>('/auth/me');
      if (!account.user.email_verified) {
        rememberLocalDetails(values);
      } else {
        const [givenName, familyName, patronymic, telegram] = values;
        const result = await api<ApplicationState>('/application/details', 'PUT', {
          givenName, familyName, patronymic, telegram,
        }, account.csrf_token);
        if (result.application) {
          showSubmitted(result.application);
          return;
        }
        if (result.details) fillDetails(result.details);
        clearDraft();
      }
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) rememberLocalDetails(values);
      else {
        setStatus(failure instanceof Error ? failure.message : 'Не удалось сохранить данные.');
        return;
      }
    } finally {
      setSubmitting(false);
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

  async function resetDetails() {
    if (loading || submitting) return;
    if (submitted && !submitted.details_required
        && !window.confirm('Очистить имя, фамилию, отчество и Telegram? Эссе сохранится, а заявку нужно будет рассмотреть заново.')) return;
    setSubmitting(true);
    setStatus('');
    try {
      const account = await api<AccountState>('/auth/me');
      const result = await api<ApplicationState>('/application/details', 'DELETE', undefined, account.csrf_token);
      if (result.application) {
        showSubmitted(result.application);
        return;
      }
      setSubmitted(null);
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.status === 401 && !submitted)) {
        setStatus(failure instanceof Error ? failure.message : 'Не удалось сбросить данные.');
        return;
      }
    } finally {
      setSubmitting(false);
    }
    const inputs = form.current?.querySelectorAll('input');
    inputs?.forEach((input) => {
      input.value = '';
      input.setCustomValidity('');
    });
    clearDraft();
    setStatus('');
    setAccountLink(null);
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
                      readOnly={loading || submitting || Boolean(submitted && !submitted.details_required)}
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
                <button type="submit" className="application-action" disabled={loading || submitting || saved}>Сохранить данные</button>
                <button type="button" className="application-reset" disabled={loading || submitting} onClick={resetDetails}>Сбросить данные о себе</button>
                <span id="save-status" role="status">{saved ? 'Данные сохранены' : ''}</span>
              </div>
            </form>
            {!saved && status && <p role="status">{status}</p>}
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
                  accept=".pdf,.docx,.txt"
                  disabled={!saved || submitting || Boolean(submitted)}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (file && (!/\.(pdf|docx|txt)$/i.test(file.name) || !file.size || file.size > 10 * 1024 * 1024)) {
                      event.currentTarget.value = '';
                      setFileName('');
                      setStatus('Выбери PDF, DOCX или TXT размером до 10 МБ.');
                    } else {
                      setFileName(file?.name ?? '');
                      setStatus('');
                    }
                  }}
                />
                <p id="essay-file-status" role="status">{submitted?.essay_name ?? (fileName ? `Выбран файл: ${fileName}` : '')}</p>
                <button className="application-action" type="button" hidden={!saved || Boolean(submitted)} disabled={!fileName || submitting} onClick={sendApplication}>Отправить заявку</button>
                {status && <p role="status">{status}</p>}
                {accountLink && <a href={accountLink}>Открыть профиль</a>}
              </div>
            </div>
            <canvas ref={haze} className="essay-haze" aria-hidden="true" />
            <p className="essay-lock">Сначала сохрани данные о себе</p>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
