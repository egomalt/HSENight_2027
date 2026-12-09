import { useEffect, useMemo, useState } from 'react';
import { SiteFooter } from '../components/SiteChrome';
import './schedule.css';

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
const moscowDay = new Intl.DateTimeFormat('ru-RU', { timeZone, day: 'numeric', month: 'long' });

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

  const slots = Array.from(byStart, ([start, events]) => ({ start, events }))
    .sort((a, b) => a.start - b.start);
  return { slots, unscheduled };
}

const slotId = (start: number) => `slot-${start}`;
const roomLabel = (event: ScheduleEvent) => event.room || 'Аудитория уточняется';
const previewLive = import.meta.env.DEV && new URLSearchParams(window.location.search).get('preview') === 'now';

function EventList({ events, current }: { events: ScheduleEvent[]; current: Set<string> }) {
  return (
    <ul className="schedule-events">
      {events.map(event => (
        <li className={current.has(event.id) ? 'schedule-item is-live' : 'schedule-item'} key={event.id}>
          <div>
            <h3>{event.title}</h3>
            {event.kind && <span className="schedule-kind">{event.kind}</span>}
            {current.has(event.id) && <span className="schedule-on-air">Идёт сейчас</span>}
          </div>
          <p className="schedule-item-meta">
            <span className="schedule-room">{roomLabel(event)}</span>
            {event.end && <span>до <time dateTime={event.end}>{moscowTime.format(Date.parse(event.end))}</time></span>}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function Schedule() {
  const [data, setData] = useState<ScheduleData | null>(null);
  const [error, setError] = useState(false);
  const [clock, setClock] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/schedule', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('schedule');
        return response.json() as Promise<ScheduleData>;
      })
      .then(setData)
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    const timer = window.setInterval(() => setClock(Date.now()), 15_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);

  const { slots, unscheduled } = useMemo(() => groupSchedule(data?.events ?? []), [data]);
  const first = slots[0];
  const previewSlot = previewLive ? slots.find(slot =>
    slot.events.filter(event => Date.parse(event.end) > slot.start).length > 1,
  ) ?? first : undefined;
  const now = previewSlot?.start ?? clock;
  const next = slots.find(slot => slot.start > now);
  const current = new Set<string>();
  let currentSlot: (typeof slots)[number] | undefined;
  const liveEvents = slots.flatMap(slot => {
    if (slot.start > now) return [];
    const events = slot.events.filter(event => now < Date.parse(event.end));
    if (events.length) currentSlot ??= slot;
    for (const event of events) current.add(event.id);
    return events;
  });
  const target = currentSlot ?? next;
  const beforeStart = first && now < first.start;

  return (
    <>
      <main className="schedule-page">
        <header className="schedule-header">
          <div className="schedule-title-field">
            <h1>Расписание</h1>
          </div>
          <p className="liner-caption"><span>20–21 февраля 2027</span><span>Москва · МСК</span></p>
        </header>

        {first && (
          <section className={current.size ? 'schedule-live is-live' : 'schedule-live'} aria-label="Сейчас и далее">
            <div aria-live="polite">
              {beforeStart ? (
                <><h2>До начала</h2><p>{moscowDay.format(first.start)} в <time dateTime={new Date(first.start).toISOString()}>{moscowTime.format(first.start)}</time></p></>
              ) : current.size || next ? (
                <>
                  <h2>{current.size ? 'Сейчас идёт' : 'Сейчас пауза'}</h2>
                  {liveEvents.length > 0 && <ul>{liveEvents.map(event => <li key={event.id}>{event.title} <span>· {roomLabel(event)}</span></li>)}</ul>}
                  {next && <p><span>Далее в {moscowTime.format(next.start)}</span> · {next.events.map(event => event.title).join(' / ')}</p>}
                </>
              ) : <h2>Ночь завершилась</h2>}
            </div>
            {target && <a href={`#${slotId(target.start)}`}>{beforeStart ? 'К первому событию' : current.size ? 'К текущему времени' : 'К следующему событию'} <span aria-hidden="true">↓</span></a>}
          </section>
        )}

        {error ? <p role="alert">Не удалось загрузить расписание. Попробуй обновить страницу.</p>
          : !data ? <p role="status">Загружаем расписание…</p>
          : !slots.length && !unscheduled.length ? <p>Здесь пока нет событий.</p>
          : (
            <div className="schedule-program">
              {slots.map(({ start, events }) => (
                <section key={start} className="schedule-slot" id={slotId(start)} tabIndex={-1}
                  aria-labelledby={`time-${start}`}>
                  <h2 className="schedule-time" id={`time-${start}`}>
                    <time dateTime={new Date(start).toISOString()}>{moscowTime.format(start)}</time>
                  </h2>
                  <EventList events={events} current={current} />
                </section>
              ))}
              {unscheduled.length > 0 && (
                <section aria-labelledby="schedule-unscheduled">
                  <h2 className="schedule-undated-title" id="schedule-unscheduled">Время уточняется</h2>
                  <div className="schedule-slot schedule-slot-undated"><EventList events={unscheduled} current={current} /></div>
                </section>
              )}
            </div>
          )}
      </main>
      <SiteFooter />
    </>
  );
}
