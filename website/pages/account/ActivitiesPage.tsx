import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../account/api';
import { SiteFooter } from '../../components/SiteFooter';
import './activities.css';

type Activity = {
  id: string;
  title: string;
  kind: string;
  room: string;
  start: string;
  end: string;
  capacity: number;
  booked: number;
  seat: number | null;
  open: boolean;
  conflict: string | null;
};

type ActivityList = { activities: Activity[]; csrf_token: string };
type SeatPage = { capacity: number; occupied: number[]; seat: number | null };

const moscowTime = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit',
});
const moscowDay = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow', day: 'numeric', month: 'long',
});
const pageSize = 60;
const seatsPerRow = 10;
const endpoint = '/activities';

function slot(activity: Activity) {
  return `${moscowTime.format(Date.parse(activity.start))}–${moscowTime.format(Date.parse(activity.end))}`;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Не удалось выполнить действие.';
}

function SeatPicker({ activity, token, onClose, onChange }: {
  activity: Activity;
  token: string;
  onClose: () => void;
  onChange: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [offset, setOffset] = useState(() => Math.floor(((activity.seat ?? 1) - 1) / pageSize) * pageSize);
  const [chosen, setChosen] = useState<number | null>(null);
  const [seats, setSeats] = useState<SeatPage | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const path = `${endpoint}/${encodeURIComponent(activity.id)}`;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    let active = true;
    setSeats(null);
    setLoadError('');
    void api<SeatPage>(`${path}/seats?offset=${offset}`)
      .then(data => {
        if (!active) return;
        const lastOffset = Math.floor((data.capacity - 1) / pageSize) * pageSize;
        if (offset > lastOffset) setOffset(lastOffset);
        else setSeats(data);
      })
      .catch(error => { if (active) setLoadError(errorMessage(error)); });
    return () => { active = false; };
  }, [path, offset, reload]);

  function closePicker() {
    const panel = dialog.current;
    if (!panel || closing) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      panel.close();
      return;
    }
    setClosing(true);
    const motion = panel.animate(
      [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px) scale(.99)' }],
      { duration: 150, easing: 'ease-in', fill: 'forwards' },
    );
    void motion.finished.then(() => panel.close(), () => panel.close());
  }

  async function save(method: 'PUT' | 'DELETE') {
    setBusy(true);
    setError('');
    try {
      await api(`${path}/booking`, method, method === 'PUT' ? { seat: chosen } : undefined, token);
      await onChange();
      closePicker();
    } catch (error) {
      setError(errorMessage(error));
      setChosen(null);
      setReload(value => value + 1);
      void onChange();
    } finally { setBusy(false); }
  }

  const total = seats?.capacity ?? activity.capacity;
  const mySeat = seats ? seats.seat : activity.seat;
  const canBook = activity.open && !activity.conflict;
  const occupied = new Set(seats?.occupied);
  const visibleSeats = seats ? Math.min(pageSize, total - offset) : 0;

  return (
    <dialog ref={dialog} className="activity-dialog" data-closing={closing} aria-labelledby="seat-title" onClose={onClose}
      onCancel={event => { event.preventDefault(); if (!busy) closePicker(); }}>
      <div className="seat-heading">
        <div>
          <p>Выбор места</p>
          <h2 id="seat-title">{activity.title}</h2>
          <p>{moscowDay.format(Date.parse(activity.start))} · {slot(activity)} МСК{activity.room && ` · ${activity.room}`}</p>
        </div>
        <button type="button" className="activity-close" aria-label="Закрыть" disabled={busy || closing}
          onClick={closePicker}>×</button>
      </div>
      <div className="seat-body">
        <p className="seat-caption">Номер нужен для отображения заполненности. На площадке можно сесть на любое свободное место.</p>
        {!canBook && <p className="activity-error">{activity.conflict
          ? `Пересекается с твоей записью на «${activity.conflict}».`
          : 'Запись закрыта: активность уже началась.'}</p>}
        <ul className="seat-legend" aria-label="Обозначения">
          <li><span />Свободно</li><li><span className="is-occupied" />Занято</li>
          <li><span className="is-mine" />Твоя запись</li><li><span className="is-picked" />Выбрано</li>
        </ul>
        <div className="seat-plan">
          <div className="seat-stage">Сцена</div>
          {loadError ? (
            <p role="alert">{loadError} <button type="button" onClick={() => setReload(value => value + 1)}>Повторить</button></p>
          ) : !seats ? <p role="status">Загружаем схему…</p> : (
            <div className="seat-grid" role="group" aria-label="Места">
              {Array.from({ length: Math.ceil(visibleSeats / seatsPerRow) }, (_, index) => {
                const first = index * seatsPerRow;
                const row = (offset + first) / seatsPerRow + 1;
                return (
                  <div className="seat-row" role="group" aria-label={`Ряд ${row}`} key={row}>
                    <span aria-hidden="true">{row}</span>
                    {Array.from({ length: Math.min(seatsPerRow, visibleSeats - first) }, (_, column) => {
                      const seat = offset + first + column + 1;
                      const mine = seat === mySeat;
                      const taken = occupied.has(seat) && !mine;
                      return (
                        <button type="button" key={seat} className={taken ? 'is-occupied' : mine ? 'is-mine' : seat === chosen ? 'is-picked' : undefined}
                          disabled={taken || busy || closing || !canBook} aria-pressed={seat === (chosen ?? mySeat)}
                          aria-label={`Место ${seat}${taken ? ', занято' : mine ? ', твоя запись' : ''}`}
                          onClick={() => setChosen(seat)}>{seat}</button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {total > pageSize && (
          <div className="seat-pages">
            <button type="button" disabled={busy || closing || offset === 0} onClick={() => setOffset(offset - pageSize)}>← Назад</button>
            <span>{offset + 1}–{Math.min(offset + pageSize, total)} из {total}</span>
            <button type="button" disabled={busy || closing || offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)}>Дальше →</button>
          </div>
        )}
      </div>
      <div className="seat-actions">
        <span aria-live="polite">{chosen && chosen !== mySeat ? `Выбрано место №${chosen}` : mySeat ? `Твоё место №${mySeat}` : 'Выбери свободное место'}</span>
        {mySeat && <button type="button" className="activity-text-button" disabled={busy || closing} onClick={() => void save('DELETE')}>Отменить запись</button>}
        <button type="button" className="activity-button" disabled={!canBook || !chosen || chosen === mySeat || busy || closing}
          onClick={() => void save('PUT')}>{mySeat ? 'Сменить место' : 'Записаться'}</button>
        {error && <p className="activity-error" role="alert">{error}</p>}
      </div>
    </dialog>
  );
}

function ActivityRow({ activity, onSelect }: { activity: Activity; onSelect: () => void }) {
  const full = activity.booked >= activity.capacity;
  return (
    <li className={activity.seat ? 'activity-row is-booked' : 'activity-row'}>
      <div className="activity-name">
        <p className="activity-title">{activity.title}</p>
        <p>До {moscowTime.format(Date.parse(activity.end))}{activity.room && ` · ${activity.room}`}{activity.kind && ` · ${activity.kind}`}</p>
        {activity.conflict && !activity.seat && <p className="activity-conflict">Накладка с «{activity.conflict}»</p>}
      </div>
      <div className="activity-availability">
        <p>{activity.seat ? `Твоё место №${activity.seat}` : full ? 'Все места заняты' : `Свободно ${activity.capacity - activity.booked} из ${activity.capacity}`}</p>
        <meter min={0} max={activity.capacity} value={activity.booked}
          aria-label={`Занято ${activity.booked} из ${activity.capacity}`} />
      </div>
      <button className="activity-button" type="button" onClick={onSelect}>
        {activity.seat ? 'Моя запись' : 'Открыть схему'}
      </button>
    </li>
  );
}

export function ActivitiesPanel({ embedded = false }: { embedded?: boolean }) {
  const [data, setData] = useState<ActivityList | null>(null);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [mineOnly, setMineOnly] = useState(false);

  async function refresh() {
    try {
      setData(await api<ActivityList>(endpoint));
      setError(null);
    } catch (error) {
      setError(error instanceof Error ? error : new Error(errorMessage(error)));
    }
  }

  useEffect(() => { void refresh(); }, []);
  const selectedActivity = data?.activities.find(activity => activity.id === selected);
  const accessDenied = error instanceof ApiError && (error.status === 401 || error.status === 403);
  const mine = data?.activities.filter(activity => activity.seat !== null).length ?? 0;
  const groups = new Map<string, Activity[]>();
  for (const activity of data?.activities ?? []) {
    const group = groups.get(activity.start) ?? [];
    group.push(activity);
    groups.set(activity.start, group);
  }

  return (
    <section className={embedded ? 'activities-panel is-embedded' : 'activities-panel'} id="activities" aria-labelledby="activities-title">
      <header className="activities-header">
        {embedded ? <h2 id="activities-title">Активности</h2> : <h1 id="activities-title">Активности</h1>}
        <p>Выбери события, на которые нужна запись. Время указано по Москве.</p>
      </header>
      {error && <div className="activity-error" role="alert">
        <p>{error.message}</p>
        {accessDenied ? <a href={error.status === 401 ? '/login' : '/account/profile'}>{error.status === 401 ? 'Войти' : 'В личный кабинет'}</a>
          : <button type="button" onClick={() => void refresh()}>Повторить</button>}
      </div>}
      {!data && !error && <p role="status">Загружаем активности…</p>}
      {data && !accessDenied && (
        <>
          {groups.size > 0 && (
            <div className="activity-filters" role="group" aria-label="Показать активности">
              <button type="button" aria-pressed={!mineOnly} onClick={() => setMineOnly(false)}>Все активности</button>
              <button type="button" aria-pressed={mineOnly} onClick={() => setMineOnly(true)}>Мои записи · {mine}</button>
            </div>
          )}
          {groups.size === 0 && <p>Сейчас нет активностей с открытой записью.</p>}
          {mineOnly && mine === 0 && <p>Записей пока нет.</p>}
          <div className="activity-groups">
            {[...groups].map(([start, activities]) => {
              const shown = mineOnly ? activities.filter(activity => activity.seat !== null) : activities;
              if (!shown.length) return null;
              const instant = Date.parse(start);
              return (
                <section key={start} className="activity-group" aria-labelledby={`activity-slot-${instant}`}>
                  <div className="activity-when">
                    <span>{moscowDay.format(instant)}</span>
                    <h3 id={`activity-slot-${instant}`}><time dateTime={start}>{moscowTime.format(instant)}</time></h3>
                    {activities.length > 1 && <span className="activity-parallel">Параллельно</span>}
                  </div>
                  <ul className="activities-list">
                    {shown.map(activity => <ActivityRow key={activity.id} activity={activity} onSelect={() => setSelected(activity.id)} />)}
                  </ul>
                </section>
              );
            })}
          </div>
          {selectedActivity && <SeatPicker key={selectedActivity.id} activity={selectedActivity} token={data.csrf_token}
            onClose={() => setSelected(null)} onChange={refresh} />}
        </>
      )}
    </section>
  );
}

export function ActivitiesPage() {
  return (
    <>
      <main className="activities-page">
        <a className="activity-back" href="/account/profile#activities">← Личный кабинет</a>
        <ActivitiesPanel />
      </main>
      <SiteFooter />
    </>
  );
}
