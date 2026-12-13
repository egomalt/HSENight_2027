import { ActivitiesPanel } from './ActivitiesPage';
import { ParticipantTicket } from './ParticipantTicket';

const program = [
  { id: 'vinyl', title: 'Как звучит винил', kind: 'Лекция', room: '201', start: '21:00', end: '22:00' },
  { id: 'cover', title: 'Обложка для альбома', kind: 'Мастер-класс', room: '305', start: '21:00', end: '22:30' },
  { id: 'live', title: 'Акустический сет', kind: 'Концерт', room: 'Актовый зал', start: '22:00', end: '23:00' },
];
const seats: Record<string, number> = {};
const occupied = [2, 4, 5, 6, 12, 13, 16, 20, 23, 24, 27, 35, 38];

// This preview never sends reservations to the event API.
async function previewRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const activities = program.map(item => {
    const conflict = program.find(other => other.id !== item.id && seats[other.id] &&
      other.start < item.end && other.end > item.start);
    return { ...item, start: '2027-02-20T' + item.start + ':00+03:00', end: '2027-02-20T' + item.end + ':00+03:00',
      seat: seats[item.id] ?? null, capacity: 40, booked: occupied.length + Number(!!seats[item.id]),
      open: true, conflict: conflict?.title ?? null };
  });
  if (path === '/activities') return { activities, csrf_token: '' } as T;
  const item = activities.find(a => a.id === path.split('/')[2]);
  if (!item) throw new Error('Активность не найдена');
  if (method === 'GET') return { capacity: item.capacity, occupied, seat: item.seat } as T;
  if (method === 'DELETE') delete seats[item.id];
  else {
    const { seat } = body as { seat: number };
    if (item.conflict || occupied.includes(seat)) throw new Error('Выбери другое место или время');
    seats[item.id] = seat;
  }
  return undefined as T;
}

export default function TicketPreview() {
  return <ParticipantTicket activities={<ActivitiesPanel embedded request={previewRequest}/>}/>;
}
