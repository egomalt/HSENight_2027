export type WardrobeItem = 'note-run' | 'note-rehearsal' | 'receipt-americano' | 'receipt-latte' | 'pin-music' | 'pin-games';

export type WardrobeOwner = {
  id: string;
  name: string;
  avatar: string;
  facts: [string, string, string];
  items: [WardrobeItem, WardrobeItem, WardrobeItem];
};

export const wardrobeOwners: WardrobeOwner[] = [
  { id: 'asya', name: 'Аси', avatar: 'avatar-asya.svg', facts: ['До первой пары бегает.', 'Берёт американо без сахара.', 'Готовит музыку для Ночи.'], items: ['note-run', 'receipt-americano', 'pin-music'] },
  { id: 'borya', name: 'Бори', avatar: 'avatar-borya.svg', facts: ['Утром бегает до лицея.', 'Берёт американо без сахара.', 'Собирает друзей за настолками.'], items: ['note-run', 'receipt-americano', 'pin-games'] },
  { id: 'vika', name: 'Вики', avatar: 'avatar-vika.svg', facts: ['Бегает по утрам.', 'Пьёт латте на овсяном молоке.', 'Собирает плейлист для танцпола.'], items: ['note-run', 'receipt-latte', 'pin-music'] },
  { id: 'danya', name: 'Дани', avatar: 'avatar-danya.svg', facts: ['После пар идёт на репетицию.', 'Берёт американо без сахара.', 'Отвечает за музыку.'], items: ['note-rehearsal', 'receipt-americano', 'pin-music'] },
  { id: 'eva', name: 'Евы', avatar: 'avatar-eva.svg', facts: ['Репетирует после занятий.', 'Пьёт латте на овсяном молоке.', 'Любит настолки.'], items: ['note-rehearsal', 'receipt-latte', 'pin-games'] },
];

export const wardrobeItems: Record<WardrobeItem, { image: string; label: string; detail: string }> = {
  'note-run': { image: 'note-run.svg', label: 'Записка', detail: '06:30 — пробежка. Взять ключи и не опоздать к первой паре.' },
  'note-rehearsal': { image: 'note-rehearsal.svg', label: 'Записка', detail: '19:00 — репетиция. Не забыть провод.' },
  'receipt-americano': { image: 'receipt-americano.svg', label: 'Чек', detail: 'Американо · без сахара' },
  'receipt-latte': { image: 'receipt-latte.svg', label: 'Чек', detail: 'Латте · овсяное молоко' },
  'pin-music': { image: 'pin-music.svg', label: 'Значок', detail: 'Кассета и маленькая нота' },
  'pin-games': { image: 'pin-games.svg', label: 'Значок', detail: 'Игральный кубик' },
};

export function newWardrobeRound() {
  const requested = new URLSearchParams(window.location.search).get('owner');
  const target = wardrobeOwners.find(owner => owner.id === requested) ?? wardrobeOwners[Math.floor(Math.random() * wardrobeOwners.length)];
  const coats = [...wardrobeOwners];
  for (let index = coats.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [coats[index], coats[swap]] = [coats[swap], coats[index]];
  }
  return { target, coats };
}
