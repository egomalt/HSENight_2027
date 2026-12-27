import { useEffect, useMemo, useState } from 'react';
import { SiteFooter } from '../components/SiteFooter';
import { previewSchedule } from '../preview';
import { api, ApiError, type AccountState } from '../account/api';
import { SeatPicker, type ActivityList } from './account/ActivitiesPage';
import { favorites, storeFavorites } from '../afisha/favorites';

type ScheduleEvent = {
  id: string;
  title: string;
  kind: string;
  start: string;
  end: string;
  room: string;
};

type ScheduleData = {
  events: ScheduleEvent[];
};

const timeZone = 'Europe/Moscow';
const moscowTime = new Intl.DateTimeFormat('ru-RU', { timeZone, hour: '2-digit', minute: '2-digit' });

function groupSchedule(events: ScheduleEvent[]) {
  const byStart = new Map<number, ScheduleEvent[]>();
  const unscheduled: ScheduleEvent[] = [];
  for (const event of events) {
    const start = Date.parse(event.start);
    if (!Number.isFinite(start)) {
      unscheduled.push(event);
      continue;
    }
    const group = byStart.get(start) ?? [];
    group.push(event);
    byStart.set(start, group);
  }

  const slots = Array.from(byStart, ([start, events]) => ({ start, events })).sort(
    (a, b) => a.start - b.start,
  );
  return { slots, unscheduled };
}

const time = (start: number) => moscowTime.format(start);
const anchor = (start: number) => 't' + time(start).replace(':', '');

export function Schedule() {
  const [data, setData] = useState<ScheduleData>();
  const [failed, setFailed] = useState(false);
  const [clock, setClock] = useState(Date.now);
  const [saved, setSaved] = useState(favorites);
  const [persistent, setPersistent] = useState(true);
  const [mine, setMine] = useState(['#favorites', '#mine'].includes(location.hash));
  const [bookings, setBookings] = useState<ActivityList>();
  const [selected, setSelected] = useState<string>();
  const [bookingError, setBookingError] = useState(false);
  const [guest, setGuest] = useState(false);

  async function refresh() {
    try {
      setBookings(await api<ActivityList>('/activities'));
      setBookingError(false);
    } catch {
      setBookings(undefined);
      setBookingError(true);
    }
  }

  useEffect(() => {
    api<ScheduleData>('/schedule')
      .then(setData)
      .catch(() => setFailed(true));
    api<AccountState>('/auth/me')
      .then((account) => {
        if (account.registration?.status === 'confirmed' && account.ticket?.song) void refresh();
        else setGuest(account.role === 'participant');
      })
      .catch((error) => {
        if (error instanceof ApiError && error.status === 401) setGuest(true);
        else setBookingError(true);
      });
    const timer = setInterval(() => setClock(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (data && /^#t\d{4}$/.test(location.hash))
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [data]);

  const all = useMemo(() => groupSchedule(data?.events ?? []), [data]);
  useEffect(() => {
    if (!data || !saved.size) return;
    const valid = new Set(data.events.map((e) => e.id));
    const remaining = new Set([...saved].filter((id) => valid.has(id)));
    if (remaining.size !== saved.size) {
      setSaved(remaining);
      setPersistent(storeFavorites(remaining));
    }
  }, [data, saved]);
  const count = data?.events.filter((e) => saved.has(e.id)).length ?? 0;
  const { slots, unscheduled } = mine
    ? groupSchedule(data?.events.filter((e) => saved.has(e.id)) ?? [])
    : all;
  const now = previewSchedule
    ? ((all.slots.find((s) => s.events.length > 1) ?? all.slots[0])?.start ?? clock)
    : clock;
  const live = (e: ScheduleEvent) => Date.parse(e.start) <= now && now < Date.parse(e.end);
  const current = slots.find((s) => s.events.some(live));
  const next = slots.find((s) => s.start > now);
  const picked = bookings?.activities.find((a) => a.id === selected);

  function switchView(showSaved: boolean) {
    setMine(showSaved);
    history.replaceState(null, '', location.pathname + location.search + (showSaved ? '#favorites' : ''));
    window.scrollTo(0, 0);
  }

  function row(e: ScheduleEvent) {
    const on = saved.has(e.id);
    const a = bookings?.activities.find((item) => item.id === e.id);
    return (
      <div key={e.id} className={live(e) ? 'event live' : 'event'}>
        <div className="eventtext">
          <strong>{e.title}</strong>
          <div className="eventmeta">
            {e.end && (
              <>
                <span>до {time(Date.parse(e.end))}</span>
                <i />
              </>
            )}
            <span>{e.room || 'Аудитория уточняется'}</span>
            {e.kind && (
              <>
                <i />
                <span>{e.kind}</span>
              </>
            )}
          </div>
          {a && (
            <div className="reserveLine">
              <span>
                {a.seat
                  ? 'Твоё место №' + a.seat
                  : a.conflict
                    ? 'Накладка с «' + a.conflict + '»'
                    : a.booked >= a.capacity
                      ? 'Свободных мест нет'
                      : 'Свободно ' + (a.capacity - a.booked) + ' из ' + a.capacity}
              </span>
              {(a.seat || (!a.conflict && a.open && a.booked < a.capacity)) && (
                <button className={a.seat ? 'reserve' : 'reserve active'} onClick={() => setSelected(a.id)}>
                  {a.seat ? 'Моя запись' : 'Записаться'}
                </button>
              )}
            </div>
          )}
        </div>
        <button
          className="mark"
          aria-label={(on ? 'Убрать из избранного' : 'В избранное') + ' · ' + e.title}
          aria-pressed={on}
          onClick={() => {
            const changed = new Set(saved);
            if (on) changed.delete(e.id);
            else changed.add(e.id);
            setSaved(changed);
            setPersistent(storeFavorites(changed));
          }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.85"
            aria-hidden="true"
          >
            <path d="M20.7 5.9a5.5 5.5 0 0 0-7.8 0L12 6.8l-.9-.9a5.5 5.5 0 0 0-7.8 7.8L12 22l8.7-8.3a5.5 5.5 0 0 0 0-7.8Z" />
          </svg>
        </button>
      </div>
    );
  }
  return (
    <>
      <main className="wrap schedule">
        <div className="pageHead">
          <h1>Расписание</h1>
          <p>20–21 февраля 2027 · 19:00–06:30 МСК</p>
        </div>
        <div className="controls">
          <button className="pill" aria-pressed={!mine} onClick={() => switchView(false)}>
            <span className="long">Вся программа</span>
            <span className="short">Все</span>
          </button>
          <button className="pill" aria-pressed={mine} onClick={() => switchView(true)}>
            Избранное · {count}
          </button>
          {!!slots.length && (
            <label className="jump">
              <select
                aria-label="Перейти ко времени"
                value=""
                onChange={(e) => document.getElementById(e.target.value)?.scrollIntoView()}
              >
                <option value="">Время</option>
                {slots.map((s) => (
                  <option key={s.start} value={anchor(s.start)}>
                    {time(s.start)}
                  </option>
                ))}
              </select>
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </label>
          )}
        </div>
        {!persistent && <p role="alert">Браузер не сохраняет избранное после закрытия страницы.</p>}
        {bookingError && <p role="alert">Не удалось загрузить записи. Обнови страницу.</p>}
        {guest && (
          <p className="muted">
            Запись доступна после оформления{' '}
            <a href="/account" className="inlineLink">
              билета в кабинете
            </a>
            .
          </p>
        )}
        {current && (
          <div className="guide">
            {next && <a href={'#' + anchor(next.start)}>Далее в {time(next.start)}</a>}
            <button
              id="live"
              className="pill"
              onClick={() => document.getElementById(anchor(current.start))?.scrollIntoView()}
            >
              Сейчас
            </button>
          </div>
        )}
        {failed ? (
          <p role="alert">Не удалось загрузить расписание. Обнови страницу.</p>
        ) : !data ? (
          <p role="status">Загружаем расписание…</p>
        ) : !data.events.length ? (
          <p>Программа скоро появится.</p>
        ) : (
          mine &&
          !count && (
            <div className="empty">
              <h2>В избранном пока пусто</h2>
              <p>Нажми на сердечко рядом с событием в расписании.</p>
              <button className="btn primary" onClick={() => switchView(false)}>
                Выбрать события
              </button>
            </div>
          )
        )}
        {slots.map(({ start, events }, index) => {
          const ongoing = slots
            .slice(0, index)
            .flatMap((s) => s.events.filter((e) => Date.parse(e.end) > start));
          return (
            <section className="slot" key={start} id={anchor(start)}>
              <div className="when">
                <h2>{time(start)}</h2>
                {events.some(live) && <b>Сейчас</b>}
              </div>
              <div className="choices">
                {events.length > 1 && <div className="together">Параллельно</div>}
                {events.map(row)}
                {ongoing.map((e) => (
                  <div key={e.id} className="ongoing">
                    Продолжается до {time(Date.parse(e.end))} ·{' '}
                    <a href={'#' + anchor(Date.parse(e.start))}>{e.title}</a>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
        {!!unscheduled.length && (
          <section>
            <h2>Время уточняется</h2>
            {unscheduled.map(row)}
          </section>
        )}
        {picked && bookings && (
          <SeatPicker
            activity={picked}
            request={api}
            token={bookings.csrf_token}
            onClose={() => setSelected(undefined)}
            onChange={refresh}
          />
        )}
      </main>
      <SiteFooter />
    </>
  );
}
