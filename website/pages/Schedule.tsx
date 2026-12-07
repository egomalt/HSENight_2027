import { Fragment, useEffect, useMemo, useState } from 'react';
import { SiteFooter } from '../components/SiteChrome';

type ScheduleEvent = {
  id: string;
  title: string;
  kind: string;
  start: string;
  end: string;
  building: string;
  room: string;
};

type ScheduleData = {
  demo: boolean;
  timezone: string;
  buildings: string[];
  events: ScheduleEvent[];
};

const moscowTime = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit',
});

function time(iso: string) {
  return moscowTime.format(new Date(iso));
}

export function Schedule() {
  const [data, setData] = useState<ScheduleData | null>(null);
  const [error, setError] = useState(false);
  const [building, setBuilding] = useState('Все корпуса');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/schedule', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('schedule');
        return response.json() as Promise<ScheduleData>;
      })
      .then(setData)
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);

  const events = useMemo(() => [...(data?.events ?? [])].sort((a, b) => {
    if (!a.start) return b.start ? 1 : 0;
    if (!b.start) return -1;
    return Date.parse(a.start) - Date.parse(b.start);
  }), [data]);
  const filtered = useMemo(() => events.filter(event => building === 'Все корпуса' || event.building === building), [events, building]);
  const groups = useMemo(() => {
    const result = new Map<string, ScheduleEvent[]>();
    for (const event of filtered) {
      const group = result.get(event.start) ?? [];
      group.push(event);
      result.set(event.start, group);
    }
    return [...result];
  }, [filtered]);

  const timed = events.filter(event => event.start);
  const current = timed.filter(event => Date.parse(event.start) <= now && now < Date.parse(event.end));
  const next = timed.find(event => Date.parse(event.start) > now);
  let statusTitle = '';
  let statusDetail = '';
  if (timed.length) {
    if (now < Date.parse(timed[0].start)) {
      statusTitle = 'До начала';
      statusDetail = `Первое событие ${Number(timed[0].start.slice(8, 10))} февраля в ${time(timed[0].start)} МСК`;
    } else if (current.length) {
      statusTitle = 'Сейчас идёт';
      statusDetail = current.map(event => event.title).join(' · ');
    } else if (next) {
      statusTitle = 'Сейчас пауза';
      statusDetail = `Далее в ${time(next.start)} — ${next.title}`;
    } else {
      statusTitle = 'Ночь завершилась';
      statusDetail = 'Спасибо, что были с нами';
    }
  }

  let lastDate = '';
  return (
    <>
      <main className="editorial-page schedule-page content-width">
        <p className="eyebrow">20—21 ФЕВРАЛЯ 2027 / МОСКВА</p>
        <div className="schedule-heading"><h1>Расписание<span className="title-period">.</span></h1><p>Прямая ссылка для QR: <span>/schedule</span></p></div>
        {data?.demo && <div className="demo-note"><strong>Деморасписание</strong><span>Программа и аудитории примерные. Точные данные появятся позже.</span></div>}
        <div className="live-status" aria-live="polite">
          {data && <><span className="status-pulse" aria-hidden="true" /><div><strong>{statusTitle}</strong><p>{statusDetail}</p>{current.length > 0 && next && <span className="next-line">Далее в {time(next.start)} — {next.title}</span>}</div></>}
        </div>
        <div className="schedule-controls" aria-label="Фильтр по корпусу">
          {data && ['Все корпуса', ...data.buildings].map(item =>
            <button type="button" key={item} aria-pressed={item === building} onClick={() => setBuilding(item)}>{item}</button>
          )}
        </div>
        <div className="timeline">
          {error ? <p>Не удалось загрузить расписание. Обновите страницу позже.</p> : !data ? <p className="loading">Загружаем расписание…</p> : !groups.length ? <p>Здесь пока нет событий.</p> : groups.map(([start, items]) => {
            const date = start.slice(0, 10);
            const showDate = date !== lastDate;
            lastDate = date;
            return <Fragment key={start}>
              {start && showDate && <p className="timeline-day">{date === '2027-02-20' ? '20 ФЕВРАЛЯ · СУББОТА' : '21 ФЕВРАЛЯ · ВОСКРЕСЕНЬЕ'}</p>}
              <section className="time-group"><h2>{start ? time(start) : 'Без времени'}</h2><div className="time-events">
                {items.map(event => <article key={event.id} className={`schedule-event${Date.parse(event.start) <= now && now < Date.parse(event.end) ? ' is-current' : ''}`}>
                  <div><span className="event-kind">{event.kind}</span><h3>{event.title}</h3></div>
                  <p>{event.building} <span aria-hidden="true">/</span> {event.room}</p>
                </article>)}
              </div></section>
            </Fragment>;
          })}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
