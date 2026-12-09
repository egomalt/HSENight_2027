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
const moscowWeekday = new Intl.DateTimeFormat('ru-RU', { timeZone, weekday: 'long' });
const moscowDateKey = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' });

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

  const days = new Map<string, { start: number; events: ScheduleEvent[] }[]>();
  for (const [start, events] of [...byStart].sort(([a], [b]) => a - b)) {
    const key = moscowDateKey.format(start);
    const groups = days.get(key) ?? [];
    groups.push({ start, events });
    days.set(key, groups);
  }
  return { days: [...days], unscheduled };
}

const slotId = (start: number) => `slot-${start}`;
const roomLabel = (event: ScheduleEvent) => event.room || 'Аудитория уточняется';
const previewLive = import.meta.env.DEV && new URLSearchParams(window.location.search).get('preview') === 'now';

function EventList({ events, current }: { events: ScheduleEvent[]; current: Set<string> }) {
  return (
    <ul className="schedule-events">
      {events.map(event => (
        <li className="schedule-item" key={event.id}>
          <h4>{event.title}</h4>
          <p className="schedule-item-meta">
            <span className="schedule-room">{roomLabel(event)}</span>
            {event.end && <span>до <time dateTime={event.end}>{moscowTime.format(Date.parse(event.end))}</time></span>}
            {event.kind && <span>{event.kind}</span>}
          </p>
          {current.has(event.id) && <span className="schedule-on-air">Идёт сейчас</span>}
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

  const { days, unscheduled } = useMemo(() => groupSchedule(data?.events ?? []), [data]);
  const slots = days.flatMap(([, groups]) => groups);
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
      <main className="schedule-page content-width">
        <header className="schedule-header">
          <p>20–21 февраля 2027 <span>·</span> МСК</p>
          <h1>Расписание</h1>
        </header>

        {first && (
          <section className="schedule-live" aria-label="Сейчас и далее">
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
          : !days.length && !unscheduled.length ? <p>Здесь пока нет событий.</p>
          : (
            <div className="schedule-program">
              {days.map(([date, groups]) => {
                const start = groups[0].start;
                return (
                  <section key={date} aria-labelledby={`day-${date}`}>
                    <h2 className="schedule-day" id={`day-${date}`}>
                      <time dateTime={date}>{moscowDay.format(start)}</time>
                      <span>{moscowWeekday.format(start)}</span>
                    </h2>
                    {groups.map(({ start, events }) => (
                      <section key={start} className="schedule-slot" id={slotId(start)} tabIndex={-1}
                        aria-labelledby={`time-${start}`}>
                        <h3 className="schedule-time" id={`time-${start}`}>
                          <time dateTime={new Date(start).toISOString()}>{moscowTime.format(start)}</time>
                        </h3>
                        <EventList events={events} current={current} />
                      </section>
                    ))}
                  </section>
                );
              })}
              {unscheduled.length > 0 && (
                <section aria-labelledby="schedule-unscheduled">
                  <h2 className="schedule-day" id="schedule-unscheduled">Время уточняется</h2>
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
