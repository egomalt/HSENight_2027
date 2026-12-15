import floorPlans from './floor-plans.json';

export { floorPlans };

export const mapRooms = Object.values(floorPlans).flat().filter(place => place.name);

export function roomKey(name) {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru');
}

function locationKey(name) {
  return roomKey(name).replace(/^(?:кабинет|каб\.|ауд\.)\s+(?=[0-9])/, '');
}

const mapRoomByKey = new Map(mapRooms.map(place => [roomKey(place.name), place]));

export function matchingMapRooms(name) {
  const key = locationKey(name);
  if (key === 'холл') return [mapRoomByKey.get('свободная зона')];
  if (['чилл-зона', 'фото-зона'].includes(key)) return [mapRoomByKey.get('рекреация 3')];
  const exact = mapRoomByKey.get(key);
  return exact ? [exact] : mapRooms.filter(place => place.sharedNumber === key);
}

export const accessLabels = {
  open: 'Открыт',
  staff: 'Только персонал',
  blocked: 'Закрыт',
};

export function roomAccess(place, settings) {
  return settings[place.name]?.access ?? place.access ?? 'open';
}

export function locationAccess(name, settings) {
  const access = matchingMapRooms(name).map(place => roomAccess(place, settings));
  if (access.includes('blocked')) return 'blocked';
  return access.includes('staff') ? 'staff' : 'open';
}
