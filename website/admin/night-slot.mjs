export const firstDay = '2027-02-20';
export const secondDay = '2027-02-21';

export function automaticDay(time) {
  return time < '12:00' ? secondDay : firstDay;
}

export function localDateTime(time, day) {
  return time ? (day || automaticDay(time)) + 'T' + time : '';
}

export function hasTime({ start, end }) {
  return Boolean(start && end && start < end);
}

export function overlaps(a, b) {
  return a.start < b.end && b.start < a.end;
}

export function roomSlot(events, slot) {
  const timed = events.filter(hasTime).sort((a, b) => a.start.localeCompare(b.start));
  const booked = timed.filter(event => overlaps(event, slot));
  const conflict = booked.some((event, index) =>
    booked.slice(index + 1).some(other => overlaps(event, other)));
  const next = timed.find(event => event.start >= slot.end);
  const unknown = timed.length < events.length;
  const status = conflict ? 'conflict' : booked.length ? 'occupied' : unknown ? 'unknown' : 'free';
  return { timed, booked, next, unknown, status };
}
