import plans from '../admin/floor-plans.json';

type Place = { bounds: number[]; name?: string; label: string; access?: string; kind?: string };
export const floors: Record<string, Place[]> = plans;
export const rooms = Object.entries(floors).flatMap(([floor, cells]) =>
  cells.flatMap(cell => cell.name ? [{ floor, name: cell.name, access: cell.access }] : []));
export const roles = { volunteer: 'Волонтёр', duty: 'Дежурный' };
export type Role = keyof typeof roles;
export type Shift = { start: string; end: string; room: string; task: string };
export type Plan = { role: Role; shifts: Shift[] };
export const sample: Plan = { role: 'volunteer', shifts: [
  { start:'19:30', end:'21:00', room:'Гардероб', task:'Встречай гостей и помогай им найти свободную стойку.' },
  { start:'21:30', end:'23:00', room:'Рекреация 3', task:'Показывай участникам дорогу к кабинетам с лекциями.' },
  { start:'23:45', end:'01:00', room:'Актовый зал', task:'Проверяй билеты и помогай рассадить зрителей.' },
  { start:'01:30', end:'02:30', room:'Столовая', task:'Помоги команде раздать чай и воду.' }
] };

// A night runs from noon on 20 February to noon on 21 February, Moscow time.
export function instant(time: string) {
  const day = time < '12:00' ? '21' : '20';
  return Date.parse('2027-02-' + day + 'T' + time + ':00+03:00');
}
export const draftKey = (id: number) => 'night:shifts:' + id;
export function readPlan(key: string): Plan | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value && Object.hasOwn(roles,value.role) && Array.isArray(value.shifts) ? value : null;
  } catch { return null; }
}

// Only the local development build links drafts to a sign-in. No permissions depend on this.
export function accountKey(identity: string) {
  return 'night:shift-account:' + identity.toLowerCase();
}
export function localPlan(identity: string) {
  if (!import.meta.env.DEV || !identity) return null;
  const key = localStorage.getItem(accountKey(identity));
  return key ? readPlan(key) : null;
}
