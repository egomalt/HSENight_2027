import { roomTitle } from '../roomTitle';
import { api } from './site-api.mjs';
import { loadShifts } from './Shifts.tsx';
import { loadPeople, openPerson } from './people.mjs';
import { loadApplications, openReview } from './application-review.mjs';

const themeToggle = document.querySelector('#admin-theme-toggle');
function updateThemeControl() {
  const dark = document.documentElement.dataset.adminTheme === 'dark';
  const label = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
  themeToggle.setAttribute('aria-label', label);
  themeToggle.title = label;
}
updateThemeControl();
themeToggle.addEventListener('click', () => {
  const dark = document.documentElement.dataset.adminTheme !== 'dark';
  document.documentElement.dataset.adminTheme = dark ? 'dark' : 'light';
  try { localStorage.setItem('admin-theme', dark ? 'dark' : 'light'); } catch { /* Выбор действует до закрытия страницы. */ }
  updateThemeControl();
});
import { loadAccounts, openAccount } from './account-management.mjs';
import { accessLabels, floorPlans, locationAccess, mapRooms, matchingMapRooms, roomAccess, roomKey } from './admin-floor-plan.mjs';
import { automaticDay, firstDay, hasTime, localDateTime, overlaps, roomSlot, secondDay } from './night-slot.mjs';

const $ = selector => document.querySelector(selector);
const editor = $('#schedule-editor');
const rows = $('#events');
const eventTemplate = $('#event-row');
const scheduleStatus = $('#schedule-status');
const publish = $('#publish');
const saveState = $('#save-state');
const undo = $('#undo');
const roomStart = $('#slot-start');
const roomEnd = $('#slot-end');
const roomToolbar = $('.room-toolbar');
const moscowInput = time => new Date(time + 3 * 3600000).toISOString().slice(0, 16);
const shortTime = value => value.slice(11, 16);
const history = [];
const statusLabel = { conflict: 'Накладка', occupied: 'Занят', free: 'Свободен', unknown: 'Время не указано' };
let selectedFloor = 1;
let selectedPlace;
let revision;
let saved;
let rooms = [];
let roomSettings = {};
let moving;
let dropTarget;
let busy = false;
let loggedOut = false;

const dayLabel = day => Number(day.slice(8, 10)) + '.' + day.slice(5, 7);

function daySelector(scope, time) {
  return scope.querySelector('[data-day-for="' + (time.name || time.id) + '"]');
}

function showAutomaticDay(time, days) {
  days.options[0].textContent = time.value ? 'Авто · ' + dayLabel(automaticDay(time.value)) : 'Авто';
}

function initEndpoint(scope, time, stored = '') {
  const days = daySelector(scope, time);
  days.append(new Option('20 февраля', firstDay), new Option('21 февраля', secondDay));
  time.value = shortTime(stored);
  const date = stored.slice(0, 10);
  if (date && date !== automaticDay(time.value)) {
    if (date !== firstDay && date !== secondDay) days.add(new Option(dayLabel(date) + '.' + date.slice(0, 4), date));
    days.value = date;
  }
  showAutomaticDay(time, days);
  time.addEventListener('input', () => showAutomaticDay(time, days));
}

function endpointValue(scope, time) {
  return localDateTime(time.value, daySelector(scope, time).value);
}

function readEvent(row) {
  const fields = Object.fromEntries([...row.querySelectorAll('input')].map(input =>
    [input.name, input.type === 'time' ? endpointValue(row, input) : input.value.trim()]));
  return { id: row.dataset.eventId ?? '', ...fields };
}

function eventRows() {
  return [...rows.querySelectorAll('.event-card')];
}

function groupEventRows() {
  const active = document.activeElement;
  const existing = new Map([...rows.children]
    .filter(group => group.dataset.start).map(group => [group.dataset.start, group]));
  const membersByStart = new Map();
  for (const row of eventRows()) {
    const start = readEvent(row).start;
    const key = start || row;
    if (!membersByStart.has(key)) membersByStart.set(key, []);
    membersByStart.get(key).push(row);
  }

  const groups = new Set();
  for (const [key, members] of membersByStart) {
    const start = typeof key === 'string' ? key : '';
    const previous = start ? existing.get(start) : members[0].closest('.event-group:not([data-start])');
    const reuse = previous && !groups.has(previous);
    const group = reuse ? previous : document.createElement('section');
    if (!reuse) {
      group.className = 'event-group';
      if (start) group.dataset.start = start;
      const heading = document.createElement('h2');
      heading.className = 'event-group-heading';
      group.append(heading);
    }

    const heading = group.firstElementChild;
    heading.hidden = members.length < 2;
    heading.textContent = start ? dayLabel(start.slice(0, 10)) + ' · ' + shortTime(start) : '';
    group.classList.toggle('has-parallel-events', members.length > 1);
    members.forEach((row, index) => {
      const position = group.children[index + 1];
      if (position !== row) group.insertBefore(row, position ?? null);
    });
    const position = rows.children[groups.size];
    if (position !== group) rows.insertBefore(group, position ?? null);
    groups.add(group);
  }
  for (const group of [...rows.children]) {
    if (!groups.has(group)) group.remove();
  }
  if (active !== document.activeElement && rows.contains(active)) {
    active.focus({ preventScroll: true });
  }
}

function adjacentRow(row, offset) {
  const ordered = eventRows();
  return ordered[ordered.indexOf(row) + offset];
}

function snapshot() {
  return JSON.stringify({ events: eventRows().map(readEvent), rooms, roomSettings });
}

function remember(state = snapshot()) {
  if (history.at(-1) !== state) history.push(state);
  if (history.length > 30) history.shift();
}

function eventRange(event) {
  if (!hasTime(event)) return 'Без времени';
  const start = event.start.slice(0, 10);
  const end = event.end.slice(0, 10);
  return dayLabel(start) + ' ' + shortTime(event.start) + '–' +
    (end !== start ? dayLabel(end) + ' ' : '') + shortTime(event.end);
}

function roomData(events) {
  const groups = new Map(mapRooms.map(place => [roomKey(place.name), { name: place.name, events: [], place }]));
  for (const name of rooms) {
    if (!matchingMapRooms(name).length) groups.set(roomKey(name), { name, events: [] });
  }
  for (const event of events) {
    if (!event.location) continue;
    const matches = matchingMapRooms(event.location);
    if (matches.length) {
      for (const place of matches) groups.get(roomKey(place.name)).events.push(event);
      continue;
    }
    const key = roomKey(event.location);
    if (!groups.has(key)) groups.set(key, { name: event.location, events: [] });
    groups.get(key).events.push(event);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true }));
}

function selectedSlot() {
  return { start: endpointValue(roomToolbar, roomStart), end: endpointValue(roomToolbar, roomEnd) };
}

function openScheduleRow(row) {
  if (!row) return;
  location.hash = 'schedule';
  showSection();
  editRow(row, true);
  requestAnimationFrame(() => row.scrollIntoView({ block: 'center' }));
}

function settingsPanel(place, open) {
  const panel = $('#room-settings').content.firstElementChild.cloneNode(true);
  const label = panel.querySelector('input');
  const mode = panel.querySelector('select');
  const apply = panel.querySelector('button');
  panel.open = open;
  label.value = roomSettings[place.name]?.label ?? '';
  label.placeholder = place.note || place.label;
  mode.value = roomAccess(place, roomSettings);
  apply.disabled = busy || revision === undefined;
  function saveSettings() {
    if (apply.disabled) return;
    const updated = { label: label.value.trim(), access: mode.value };
    if (updated.label === (roomSettings[place.name]?.label ?? '') &&
        updated.access === roomAccess(place, roomSettings)) return;
    remember();
    if (updated.label || updated.access !== (place.access ?? 'open')) roomSettings[place.name] = updated;
    else delete roomSettings[place.name];
    updateSchedule();
    $('#map-detail .apply-room-settings')?.focus({ preventScroll: true });
  }
  apply.addEventListener('click', saveSettings);
  label.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    saveSettings();
  });
  return panel;
}

function renderMapDetail(place, slot, overview, scheduleEvents, settingsOpen = false) {
  const detail = $('#map-detail');
  detail.replaceChildren();
  const note = document.createElement('p');
  if (!place) {
    note.textContent = 'Выбери помещение на плане.';
    detail.append(note);
    return;
  }
  const access = roomAccess(place, roomSettings);
  const customLabel = roomSettings[place.name]?.label;
  const title = document.createElement('h2');
  title.textContent = roomTitle(place.name);
  detail.append(title);
  if (customLabel || place.note) {
    const caption = document.createElement('p');
    caption.textContent = customLabel || place.note;
    detail.append(caption);
  }

  const accessLine = document.createElement('p');
  accessLine.textContent = 'Доступ на всю ночь: ' + accessLabels[access];
  note.textContent = overview
    ? 'Слот ' + eventRange(slot) + ' · ' + statusLabel[overview.status]
    : 'Укажи начало и конец интервала.';
  detail.append(accessLine, note);

  if (overview?.booked.length) {
    const list = document.createElement('ul');
    for (const event of overview.booked) {
      const item = document.createElement('li');
      const open = document.createElement('button');
      open.type = 'button';
      open.textContent = (event.title || 'Без названия') + ' · ' + eventRange(event);
      open.addEventListener('click', () => openScheduleRow(eventRows()[scheduleEvents.indexOf(event)]));
      item.append(open);
      list.append(item);
    }
    detail.append(list);
  }
  if (overview?.next) {
    const upcoming = document.createElement('p');
    upcoming.textContent = 'После слота: ' + (overview.next.title || 'Без названия') + ' · ' + eventRange(overview.next);
    detail.append(upcoming);
  }
  if (place.sharedNumber) {
    const numbering = document.createElement('p');
    numbering.textContent = 'На исходном плане номер ' + place.sharedNumber + ' встречается дважды.';
    detail.append(numbering);
  }
  if (access !== 'open') {
    const visibility = document.createElement('p');
    visibility.textContent = 'События в этом кабинете видны только в админке.';
    detail.append(visibility);
  }
  if (overview?.status === 'free') {
    const book = document.createElement('button');
    book.type = 'button';
    book.className = 'primary';
    book.disabled = busy || eventRows().length >= 100;
    book.textContent = 'Занять слот';
    book.addEventListener('click', () => {
      remember();
      const row = addRow({ location: place.name, start: slot.start, end: slot.end });
      openScheduleRow(row);
      updateSchedule();
    });
    detail.append(book);
  }
  detail.append(settingsPanel(place, settingsOpen));
}

function renderFloorMap(groups, scheduleEvents, slot) {
  const map = $('#floor-plan');
  const currentFocus = map.contains(document.activeElement) ? document.activeElement.dataset.place : undefined;
  const valid = hasTime(slot);
  const groupMap = new Map(groups.map(group => [roomKey(group.name), group]));
  const counts = { free: 0, occupied: 0, conflict: 0, unknown: 0, staff: 0, blocked: 0 };
  const settingsOpen = Boolean($('#map-detail .room-settings[open]'));
  const places = floorPlans[selectedFloor];
  for (const tab of document.querySelectorAll('[data-floor]')) {
    tab.setAttribute('aria-pressed', Number(tab.dataset.floor) === selectedFloor);
  }
  map.replaceChildren(...places.map((place, index) => {
    const interactive = Boolean(place.name);
    const cell = document.createElement(interactive ? 'button' : 'span');
    const [left, top, right, bottom] = place.bounds;
    cell.className = 'map-cell';
    if (right - left < 50 || place.kind === 'stairs') cell.classList.add('vertical');
    cell.style.left = (left / 840 * 100) + '%';
    cell.style.top = (top / 336 * 100) + '%';
    cell.style.width = ((right - left) / 840 * 100) + '%';
    cell.style.height = ((bottom - top) / 336 * 100) + '%';
    const label = document.createElement('span');
    const customLabel = interactive && roomSettings[place.name]?.label;
    const numbered = /^\d/.test(place.label);
    label.textContent = !numbered && customLabel ? customLabel : place.label;
    cell.append(label);
    const caption = numbered ? customLabel || place.note : place.note;
    if (caption) {
      const note = document.createElement('small');
      note.textContent = caption;
      cell.append(note);
    }
    if (!interactive) {
      cell.classList.add(place.kind);
      return cell;
    }
    const group = place.name && groupMap.get(roomKey(place.name));
    const overview = valid && group ? roomSlot(group.events, slot) : null;
    const access = roomAccess(place, roomSettings);
    if (access === 'open') {
      if (overview) counts[overview.status]++;
      cell.classList.add(overview?.status || 'passage');
    } else {
      counts[access]++;
      cell.classList.add(access);
      if (overview && overview.status !== 'free') {
        counts[overview.status]++;
        const indicator = document.createElement('span');
        indicator.className = 'room-indicator ' + overview.status;
        indicator.setAttribute('aria-hidden', 'true');
        cell.append(indicator);
      }
    }
    cell.type = 'button';
    cell.dataset.place = index;
    cell.setAttribute('aria-pressed', selectedPlace === index);
    const description = numbered && customLabel ? place.name + ' · ' + customLabel : customLabel || roomTitle(place.name);
    const states = [description];
    if (overview) states.push(statusLabel[overview.status]);
    if (access !== 'open') states.push(accessLabels[access]);
    cell.setAttribute('aria-label', states.join(' · '));
    cell.title = cell.getAttribute('aria-label');
    cell.addEventListener('click', () => {
      selectedPlace = index;
      for (const button of map.querySelectorAll('button[aria-pressed]')) {
        button.setAttribute('aria-pressed', button === cell);
      }
      renderMapDetail(place, slot, overview, scheduleEvents);
    });
    if (selectedPlace === index) renderMapDetail(place, slot, overview, scheduleEvents, settingsOpen);
    return cell;
  }));
  if (selectedPlace === undefined) renderMapDetail();
  if (currentFocus !== undefined) map.querySelector('[data-place="' + currentFocus + '"]')?.focus({ preventScroll: true });
  $('#room-summary').textContent = valid
    ? 'На этаже · Свободно: ' + counts.free + ' · Занято: ' + counts.occupied + ' · Накладки: ' + counts.conflict +
      (counts.unknown ? ' · Без времени: ' + counts.unknown : '') +
      (counts.staff ? ' · Персонал: ' + counts.staff : '') + (counts.blocked ? ' · Закрыто: ' + counts.blocked : '')
    : 'Введи начало и конец интервала. Конец должен быть позже начала.';
}

$('.floor-tabs').addEventListener('click', event => {
  const tab = event.target.closest('[data-floor]');
  if (!tab || Number(tab.dataset.floor) === selectedFloor) return;
  selectedFloor = Number(tab.dataset.floor);
  selectedPlace = undefined;
  updateSchedule();
});
$('.room-directory').addEventListener('toggle', () => {
  if ($('.room-directory').open) updateSchedule();
});

function markConflicts(events, groups) {
  const conflicts = new Set();
  for (const group of groups) {
    const timed = group.events.filter(hasTime);
    timed.forEach((event, index) => {
      for (const other of timed.slice(index + 1)) {
        if (overlaps(event, other)) {
          conflicts.add(other);
          conflicts.add(event);
        }
      }
    });
  }
  eventRows().forEach((row, index) => {
    row.querySelector('.event-conflict').hidden = !conflicts.has(events[index]);
  });
}

function renderRoomList(groups, slot) {
  const list = $('#room-list');
  const cards = groups.map(group => {
    const card = $('#room-row').content.firstElementChild.cloneNode(true);
    const events = group.events;
    const { timed, booked, next, unknown, status } = roomSlot(events, slot);
    const badge = card.querySelector('.room-state');
    const access = group.place ? roomAccess(group.place, roomSettings) : 'open';
    const caption = group.place && roomSettings[group.name]?.label;
    card.querySelector('h2').textContent = caption ? roomTitle(group.name) + ' · ' + caption : roomTitle(group.name);
    if (hasTime(slot)) badge.classList.add(status);
    badge.textContent = hasTime(slot) ? statusLabel[status] : 'Выбери интервал';
    if (access !== 'open') {
      const accessBadge = document.createElement('span');
      accessBadge.className = 'badge ' + access;
      accessBadge.textContent = accessLabels[access];
      badge.after(accessBadge);
    }
    const bookings = card.querySelector('.room-current');
    bookings.hidden = !booked.length;
    for (const event of booked) {
      const entry = document.createElement('span');
      entry.textContent = eventRange(event) + ' · ' + (event.title || 'Без названия');
      bookings.append(entry);
    }
    const nextLine = card.querySelector('.room-next');
    nextLine.textContent = next
      ? 'После слота: ' + (next.title || 'Без названия') + ' · ' + dayLabel(next.start) + ' в ' + shortTime(next.start)
      : unknown && booked.length ? 'Есть события без времени' : '';
    nextLine.hidden = !nextLine.textContent;
    const detail = card.querySelector('details');
    detail.hidden = !events.length;
    const remaining = events.filter(event => !timed.includes(event));
    for (const event of [...timed, ...remaining]) {
      const entry = document.createElement('li');
      entry.textContent = eventRange(event) + ' · ' + (event.title || 'Без названия');
      card.querySelector('ul').append(entry);
    }
    const remove = card.querySelector('.remove-room');
    remove.hidden = Boolean(group.place) || events.length > 0;
    remove.disabled = busy;
    remove.addEventListener('click', () => {
      remember();
      rooms = rooms.filter(name => roomKey(name) !== roomKey(group.name));
      updateSchedule();
    });
    return card;
  });
  const openKeys = [...list.querySelectorAll('details[open]')].map(detail =>
    detail.closest('article').querySelector('h2').textContent);
  for (const card of cards) {
    card.querySelector('details').open = openKeys.includes(card.querySelector('h2').textContent);
  }
  list.replaceChildren(...cards);
}

function updateSchedule({ regroup = true } = {}) {
  if (regroup) groupEventRows();
  const ready = revision !== undefined && !busy;
  const events = eventRows().map(readEvent);
  const groups = roomData(events);
  const dirty = saved !== undefined && snapshot() !== saved;
  publish.disabled = !ready || !dirty;
  undo.disabled = !ready || !history.length;
  $('#sort-events').disabled = !ready || events.length < 2;
  $('#add-event').disabled = !ready || events.length >= 100;
  $('#add-room').disabled = !ready || rooms.length >= 100;
  saveState.textContent = busy ? 'Сохраняем…' : dirty ? 'Есть неопубликованные правки' :
    revision > 0 ? 'Опубликовано' : '';
  eventRows().forEach((row, index) => {
    const location = events[index].location;
    const access = locationAccess(location, roomSettings);
    row.querySelector('.event-room').textContent = location + (access === 'open' ? '' : ' · ' + accessLabels[access]);
    row.querySelector('.move-up').disabled = index === 0;
    row.querySelector('.move-down').disabled = index === events.length - 1;
    row.querySelector('.duplicate').disabled = events.length >= 100;
  });
  markConflicts(events, groups);
  $('#room-options').replaceChildren(...groups.map(({ name }) => new Option(name, name)));
  if (!$('#rooms').hidden) {
    const slot = selectedSlot();
    renderFloorMap(groups, events, slot);
    if ($('.room-directory').open) renderRoomList(groups, slot);
  }
}

function editRow(row, open) {
  row.querySelector('.event-editor').hidden = !open;
  const edit = row.querySelector('.edit-event');
  edit.setAttribute('aria-expanded', open);
  edit.textContent = open ? 'Свернуть' : 'Изменить';
  if (open) row.querySelector('input').focus();
}

function moveRow(row, target, after) {
  if (!target || target === row) return;
  const group = row.closest('.event-group');
  const targetGroup = target.closest('.event-group');
  const [item, anchor] = group === targetGroup ? [row, target] : [group, targetGroup];
  if (anchor === (after ? item.previousElementSibling : item.nextElementSibling)) return;
  remember();
  if (after) anchor.after(item);
  else anchor.before(item);
  updateSchedule();
}

function clearDrag() {
  moving?.classList.remove('dragging');
  dropTarget?.classList.remove('drop-before', 'drop-after');
  moving = undefined;
  dropTarget = undefined;
}

function updateRow(row) {
  const event = readEvent(row);
  row.querySelector('.grip').setAttribute('aria-label', 'Переместить: ' + (event.title || 'новое событие'));
  row.querySelector('.event-name strong').textContent = event.title || 'Новое событие';
  row.querySelector('.event-room').textContent = roomTitle(event.location);
  row.querySelector('.event-time').textContent = eventRange(event);
}

function addRow(event = {}, after = null) {
  const row = eventTemplate.content.firstElementChild.cloneNode(true);
  row.querySelector('[name="capacity"]').addEventListener('invalid', () => editRow(row, true));
  if (event.id) row.dataset.eventId = event.id;
  for (const input of row.querySelectorAll('input')) {
    const value = event[input.name] ?? '';
    if (input.type === 'time') initEndpoint(row, input, value);
    else input.value = value;
  }
  for (const field of row.querySelectorAll('input, select')) {
    let beforeEdit;
    const editsStart = field.name === 'start' || field.dataset.dayFor === 'start';
    field.addEventListener('focus', () => { beforeEdit = snapshot(); });
    field.addEventListener('input', () => {
      if (beforeEdit) {
        remember(beforeEdit);
        beforeEdit = undefined;
      }
      updateRow(row);
      updateSchedule({ regroup: !editsStart });
    });
    if (editsStart) field.addEventListener('change', () => updateSchedule());
  }
  row.querySelector('.edit-event').addEventListener('click', () => editRow(row, row.querySelector('.event-editor').hidden));
  row.querySelector('.remove-event').addEventListener('click', () => {
    remember();
    row.remove();
    updateSchedule();
  });
  row.querySelector('.duplicate').addEventListener('click', () => {
    remember();
    const copy = addRow({ ...readEvent(row), id: '' }, row);
    updateSchedule();
    editRow(copy, true);
  });
  row.querySelector('.move-up').addEventListener('click', () => moveRow(row, adjacentRow(row, -1), false));
  row.querySelector('.move-down').addEventListener('click', () => moveRow(row, adjacentRow(row, 1), true));
  const grip = row.querySelector('.grip');
  grip.addEventListener('keydown', event => {
    if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const down = event.key === 'ArrowDown';
    moveRow(row, adjacentRow(row, down ? 1 : -1), down);
    grip.focus();
  });
  grip.addEventListener('pointerdown', event => {
    if (busy || !event.isPrimary || event.button !== 0) return;
    grip.setPointerCapture(event.pointerId);
    const start = event.clientY;
    function drag(move) {
      if (!moving && Math.abs(move.clientY - start) < 5) return;
      moving = row;
      row.classList.add('dragging');
      pointAtDropTarget(move.clientX, move.clientY);
    }
    function finish(end) {
      grip.removeEventListener('pointermove', drag);
      grip.removeEventListener('pointerup', finish);
      grip.removeEventListener('lostpointercapture', finish);
      if (end.type === 'pointerup' && moving) {
        pointAtDropTarget(end.clientX, end.clientY);
        if (dropTarget) moveRow(row, dropTarget, dropTarget.classList.contains('drop-after'));
      }
      clearDrag();
    }
    grip.addEventListener('pointermove', drag);
    grip.addEventListener('pointerup', finish);
    grip.addEventListener('lostpointercapture', finish);
  });
  if (after) after.after(row);
  else rows.append(row);
  updateRow(row);
  return row;
}

function pointAtDropTarget(x, y) {
  const target = document.elementFromPoint(x, y)?.closest('.event-card');
  dropTarget?.classList.remove('drop-before', 'drop-after');
  dropTarget = undefined;
  if (!target || target === moving) return;
  const group = target.closest('.event-group');
  dropTarget = group === moving.closest('.event-group') ? target : group;
  const box = dropTarget.getBoundingClientRect();
  dropTarget.classList.add(y > box.top + box.height / 2 ? 'drop-after' : 'drop-before');
}

function loadRows(events) {
  rows.replaceChildren();
  events.forEach(event => addRow(event));
  groupEventRows();
}

$('#add-event').addEventListener('click', () => {
  remember();
  const row = addRow();
  updateSchedule();
  editRow(row, true);
});
$('#sort-events').addEventListener('click', () => {
  const previous = snapshot();
  const sorted = [...rows.children].sort((a, b) =>
    (a.dataset.start || 'z').localeCompare(b.dataset.start || 'z'));
  rows.append(...sorted);
  if (previous !== snapshot()) remember(previous);
  updateSchedule();
});

undo.addEventListener('click', () => {
  const restored = JSON.parse(history.pop());
  rooms = restored.rooms;
  roomSettings = restored.roomSettings;
  loadRows(restored.events);
  scheduleStatus.textContent = '';
  updateSchedule();
});

const roomName = $('#room-name');
function addRoom() {
  const name = roomName.value.trim();
  if ($('#add-room').disabled || !name) return;
  if (matchingMapRooms(name).length ||
      roomData(eventRows().map(readEvent)).some(room => roomKey(room.name) === roomKey(name))) {
    $('#room-feedback').textContent = 'Такой кабинет уже есть.';
    return;
  }
  remember();
  rooms.push(name);
  roomName.value = '';
  $('#room-feedback').textContent = '';
  updateSchedule();
}
$('#add-room').addEventListener('click', addRoom);
roomName.addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); addRoom(); }
});
roomToolbar.addEventListener('input', updateSchedule);
roomToolbar.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault(); });

editor.addEventListener('submit', async event => {
  event.preventDefault();
  if (publish.disabled) return;
  const { events, rooms: scheduleRooms, roomSettings: savedSettings } = JSON.parse(snapshot());
  const invalid = events.findIndex(item =>
    !item.title || Boolean(item.start || item.end) && (!item.start || !item.end || item.start >= item.end)
    || item.capacity !== '' && (!Number.isSafeInteger(Number(item.capacity)) || Number(item.capacity) < 0));
  if (invalid !== -1) {
    location.hash = 'schedule';
    showSection();
    const row = eventRows()[invalid];
    editRow(row, true);
    row.scrollIntoView({ block: 'center' });
    scheduleStatus.textContent = 'Проверь название, время и количество мест у события №' + (invalid + 1) + '.';
    return;
  }
  busy = true;
  $('#events').inert = true;
  scheduleStatus.textContent = '';
  updateSchedule();
  try {
    const response = await api('/api/admin/schedule', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revision, rooms: scheduleRooms, roomSettings: savedSettings,
        events: events.map(item => ({ ...item, capacity: item.capacity === '' ? null : Number(item.capacity) })),
      }),
    });
    revision = response.revision;
    rooms = response.rooms;
    roomSettings = response.roomSettings ?? {};
    loadRows(response.events);
    saved = snapshot();
    history.length = 0;
    scheduleStatus.textContent = 'Изменения опубликованы.';
  } catch (failure) {
    scheduleStatus.textContent = failure.message;
  } finally {
    busy = false;
    $('#events').inert = false;
    updateSchedule();
  }
});

addEventListener('beforeunload', event => {
  if (!loggedOut && saved !== undefined && saved !== snapshot()) event.preventDefault();
});

const logout = $('#admin-logout');
const accountStatus = $('#admin-account-status');

async function loadAccount() {
  try {
    const { user, role } = await api('/api/auth/me');
    if (role === 'participant') {
      location.replace('/account/profile');
      return false;
    }
    $('#admin-account-name').textContent = user.name || user.email;
    $('#admin-account-email').textContent = user.name ? user.email : '';
    $('#admin-account').hidden = false;
    logout.hidden = false;
    accountStatus.textContent = '';
    return true;
  } catch (failure) {
    accountStatus.textContent = failure.message;
  }
}

logout.addEventListener('click', async () => {
  if (busy) {
    accountStatus.textContent = 'Дождись завершения публикации.';
    return;
  }
  if (saved !== undefined && saved !== snapshot()
      && !confirm('Есть неопубликованные правки. Выйти и сбросить их?')) return;

  logout.disabled = true;
  logout.textContent = 'Выходим…';
  accountStatus.textContent = '';
  try {
    await api('/api/auth/logout', { method: 'POST' });
    loggedOut = true;
    location.replace('/login?next=admin');
  } catch (failure) {
    accountStatus.textContent = failure.message;
    logout.textContent = 'Выйти';
    logout.disabled = false;
  }
});

async function loadSchedule() {
  try {
    const response = await api('/api/admin/schedule');
    revision = response.revision;
    rooms = response.rooms;
    roomSettings = response.roomSettings ?? {};
    const events = response.events;
    loadRows(events);
    const earliest = events.map(event => event.start).filter(Boolean).sort()[0];
    const start = earliest?.slice(0, 16) || firstDay + 'T22:00';
    const end = moscowInput(Date.parse(start + ':00+03:00') + 3600000);
    initEndpoint(roomToolbar, roomStart, start);
    initEndpoint(roomToolbar, roomEnd, end);
    saved = snapshot();
    updateSchedule();
  } catch (failure) {
    scheduleStatus.textContent = failure.message;
  }
}

const sectionNames = {
  applications: 'Заявки на участие', people: 'Люди на Ночи', shifts: 'Посты и смены', schedule: 'Расписание', rooms: 'Кабинеты', accounts: 'Аккаунты сайта',
};
let manageAccounts = false;

function showShifts() {
  loadShifts(api, person => openPerson(person, 'volunteer'));
}
$('#person-dialog').addEventListener('close', () => {
  if (location.hash === '#shifts') showShifts();
});

function showSection() {
  const [route, query] = location.hash.slice(1).split('?');
  const [section, id] = route.split('/');
  const active = Object.hasOwn(sectionNames, section) && (section !== 'accounts' || manageAccounts) ? section : 'applications';
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  for (const tab of document.querySelectorAll('.sidebar nav a')) {
    const selected = tab.hash === '#' + active;
    if (selected) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
    $(tab.hash).hidden = !selected;
  }
  $('#current-section').textContent = sectionNames[active];
  $('#workspace-title').textContent = sectionNames[active];
  document.title = sectionNames[active] + ' · Админ';
  const program = active === 'schedule' || active === 'rooms';
  $('#publish-controls').hidden = !program;
  scheduleStatus.hidden = !program;
  if (active === 'applications') {
    if (!id) loadApplications();
    if (section === active && id) openReview(id, manageAccounts);
  }
  if (active === 'shifts') showShifts();
  if (active === 'people') loadPeople(query ? new URLSearchParams(query) : undefined);
  if (active === 'accounts') {
    loadAccounts();
    if (id && /^\d+$/.test(id)) openAccount(id);
  }
  if (active === 'rooms' && revision !== undefined) updateSchedule();
}

async function startWorkspace() {
  if (!await loadAccount()) return;
  try {
    const access = await api('/api/admin/workspace');
    manageAccounts = access.manage_accounts;
    for (const item of document.querySelectorAll('[data-admin-only]')) item.hidden = !manageAccounts;
    $('#admin-account-role').textContent = manageAccounts ? 'Администратор' : 'Главный организатор';
    $('main').hidden = false;
    $('.sidebar nav').hidden = false;
    addEventListener('hashchange', showSection);
    showSection();
    loadSchedule();
  } catch (error) { accountStatus.textContent = error.message; }
}
addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});
startWorkspace();
