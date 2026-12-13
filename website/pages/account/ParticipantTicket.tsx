import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { PosterTopbar } from '../../components/PosterTopbar';
import './participant-ticket.css';

import { api, ApiError, saveConsent, type TicketSong as Song, type TicketState } from '../../account/api';
import type { ReactNode } from 'react';

const empty = { quote: '', track: '', artist: '' };
type Step = 'welcome' | 'create' | 'ready' | 'edit';

function Ticket({ song, number }: { song: Song; number: string }) {
  const quote = song.quote.trim();
  return <div className="pass-wrap">
    <article className="pass-paper" aria-label="Билет на THERE YOU ARE">
      <div className="pass-face">
        <header><b>{quote ? 'THERE YOU ARE' : 'ВХОДНОЙ БИЛЕТ'}</b><time>20–21.02.2027</time></header>
        {quote ? <div className="pass-lyrics" style={{fontSize: (quote.length > 78 ? 3.25 : quote.length > 40 ? 4.1 : 5.2) + 'cqw'}}>
          <strong>{quote}</strong>
          <span>{[song.artist.trim(), song.track.trim()].filter(Boolean).join(' — ')}</span>
        </div> : <strong className="pass-title">THERE<br/>YOU ARE</strong>}
        <div className="pass-record" aria-hidden="true"><i/></div>
      </div>
      <aside><img src="/favicon.svg" alt="26PM"/><div className="pass-code"/><small>№ {number}</small></aside>
    </article>
  </div>;
}

function Celebration() {
  const confetti = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const layer = confetti.current!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    function shift(x: number, y: number) {
      layer.style.setProperty('--shift-x', x + 'px');
      layer.style.setProperty('--shift-y', y + 'px');
    }
    function follow(event: PointerEvent) {
      if (event.pointerType === 'touch' || reduced.matches) return;
      shift((.5 - event.clientX / innerWidth) * 38, (.5 - event.clientY / innerHeight) * 28);
    }
    const reset = () => shift(0, 0);
    window.addEventListener('pointermove', follow);
    document.documentElement.addEventListener('pointerleave', reset);
    return () => {
      window.removeEventListener('pointermove', follow);
      document.documentElement.removeEventListener('pointerleave', reset);
    };
  }, []);
  return <div className="pass-confetti" ref={confetti} aria-hidden="true">
    {[.25, .6, 1].map((depth, layer) => <span key={depth} style={{'--depth': depth} as CSSProperties}>
      {Array.from({length: 58}, (_, i) => {
        if ((i % 4 === 3 ? 2 : i % 2) !== layer) return null;
        return <i key={i} style={{left: (i * 37 % 101) + '%', top: (i * 53 % 97) + '%',
          '--angle': (i * 43 % 180) + 'deg', '--delay': (i % 9 * .07) + 's'} as CSSProperties}/>;
      })}
    </span>)}
  </div>;
}

const rules = 'Показывать билет на входе, носить браслет до конца мероприятия, беречь оборудование и уважать личное пространство других участников. За помощью обращаться к организаторам.';

function Consent({ file, onChange }: { file: string | null; onChange: (file: File | null) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  async function change(next: File | null) {
    setError('');
    setBusy(true);
    try { await onChange(next); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  function attach(next: File | undefined) {
    if (!next) return;
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(next.type) || !next.size) {
      setError('Выбери непустой PDF, JPG или PNG.');
      return;
    }
    void change(next);
  }
  return <section className="pass-rules">
    <div>
      <h2>Согласие с правилами</h2>
      <p>Распечатай бланк, подпиши его и прикрепи скан или фото с видимой подписью.</p>
      <details><summary>Прочитать правила</summary><p>{rules}</p></details>
      <button className="pass-link" onClick={() => window.print()}>Распечатать бланк</button>
    </div>
    <div className="pass-upload">
      <input hidden ref={input} type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={event => {
        attach(event.currentTarget.files?.[0]);
        event.currentTarget.value = '';
      }}/>
      <div role="status">{file && <strong>Прикреплено · {file}</strong>}</div>
      <button className="pass-next" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Сохраняем…' : file ? 'Заменить файл' : 'Прикрепить согласие'} <span>↑</span></button>
      {file && <button className="pass-link" disabled={busy} onClick={() => void change(null)}>Удалить</button>}
      <small>PDF, JPG или PNG до 10 МБ</small>
      {error && <p role="alert">{error}</p>}
    </div>
    <article className="pass-print">
      <h2>THERE YOU ARE · 20–21 февраля 2027</h2>
      <p>Образец согласия с правилами мероприятия</p>
      <p>Я, ______________________________________________________, ознакомился(-ась) с правилами мероприятия и обязуюсь их соблюдать.</p>
      <p>{rules}</p>
      <p>Дата ____________________　 Подпись ____________________</p>
    </article>
  </section>;
}

type Props = {
  account?: { ticket: TicketState; csrf: string };
  activities: ReactNode;
  logout?: ReactNode;
};

export function ParticipantTicket({ account, activities, logout }: Props) {
  const ticket = account?.ticket;
  const [step, setStep] = useState<Step>(ticket?.song ? 'ready' : ticket?.started ? 'create' : 'welcome');
  const [song, setSong] = useState(ticket?.song ?? empty);
  const [draft, setDraft] = useState(song);
  const [consent, setConsent] = useState(ticket?.consent ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const editing = step === 'create' || step === 'edit';

  async function updateConsent(file: File | null) {
    if (!account) { setConsent(file?.name ?? null); return; }
    const result = await saveConsent(account.ticket.id, file, account.csrf);
    setConsent(result.consent);
  }

  async function move(next: Step, save = false) {
    if (busy) return;
    setError('');
    let saved = draft;
    if (account && (save || next === 'create')) {
      setBusy(true);
      const path = '/ticket/' + account.ticket.id;
      try {
        if (save) saved = await api<Song>(path, 'PUT', draft, account.csrf);
        else await api(path + '/start', 'POST', undefined, account.csrf);
      } catch (reason) {
        if (reason instanceof ApiError && reason.status === 401) location.replace('/login');
        else setError((reason as Error).message);
        setBusy(false);
        return;
      }
    }
    const change = () => {
      flushSync(() => {
        setBusy(false);
        if (save) setSong(saved);
        else setDraft(song);
        setStep(next);
      });
      window.scrollTo({top: 0, behavior: 'instant'});
      document.querySelector<HTMLElement>('.pass-page h1')?.focus({preventScroll:true});
    };
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      document.startViewTransition(change);
    else change();
  }
  return <>
    {step !== 'welcome' && <PosterTopbar />}
    <main className={'pass-page pass-' + step}>
      {step === 'welcome' && <>
        <Celebration/>
        <header className="pass-intro"><h1 tabIndex={-1}>Ты в списке!</h1>
          <p>Заявка одобрена. Увидимся в ночь с 20 на 21 февраля.</p></header>
      </>}
      <Ticket number={ticket?.id.slice(0, 8).toUpperCase() ?? '0026'} song={editing ? draft : song}/>
      {step === 'welcome' && <button className="pass-next" disabled={busy} onClick={() => move('create')}>Оформить билет <span>→</span></button>}
      {editing && <form className="pass-editor" onSubmit={event => {event.preventDefault(); move('ready', true);}}>
        <h1 tabIndex={-1}>{step === 'edit' ? 'Изменить билет' : 'Твой билет'}</h1>
        <p>Выбери строчку из любимого трека. Она останется на билете, и её можно будет поменять.</p>
        <fieldset disabled={busy}>
        <label>Отрывок <small>{draft.quote.length} / 100</small>
          <textarea required rows={3} maxLength={100} placeholder="Строчка из трека" value={draft.quote}
            onChange={e => setDraft({...draft, quote:e.target.value.replace(/[\r\n]+/g,' ')})}/></label>
        {(['track','artist'] as const).map(key => <label key={key}>{key === 'track' ? 'Название трека' : 'Артист'}
          <input required maxLength={42} value={draft[key]} onChange={e => setDraft({...draft, [key]:e.target.value})}/></label>)}
        <div><button className="pass-next" disabled={!Object.values(draft).every(v => v.trim())}>{step === 'create' ? 'Получить билет' : 'Сохранить'} <span>→</span></button>
          {step === 'edit' && <button type="button" className="pass-link" onClick={() => move('ready')}>Отмена</button>}</div>
        </fieldset>
      </form>}
      {step === 'ready' && <>
        <h1 className="pass-hidden" tabIndex={-1}>Мой билет</h1>
        <button className="pass-link" onClick={() => move('edit')}>Изменить отрывок</button>
        <Consent file={consent} onChange={updateConsent}/>
        {activities}
      </>}
      {error && <p className="pass-error" role="alert">{error}</p>}
    </main>
    {logout && <div className="pass-logout">{logout}</div>}
  </>;
}
