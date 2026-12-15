import { api } from './site-api.mjs';
import { $, button, date, link, node, write } from './controls.mjs';

const roles = { organizer: 'Организатор', duty: 'Дежурный', volunteer: 'Волонтёр', speaker: 'Спикер', guest: 'Гость', other: 'Другая роль' };
const search = $('#people-search');
const role = $('#people-role');
const presence = $('#people-presence');
const status = $('#people-status');
const list = $('#people-list');
const dialog = $('#person-dialog');
const form = $('#person-form');
const fields = form.elements;
const message = $('#person-status');
let selected;
let offset = 0;
let version = 0;
let timer;
let writing = false;

fields.team_role.add(new Option('Только участие по заявке', ''));
for (const [value, label] of Object.entries(roles)) {
  role.add(new Option(label, value));
  fields.team_role.add(new Option(label, value));
}

async function change(item, action, confirmText) {
  if (writing || (confirmText && !confirm(confirmText))) return;
  writing = true;
  try {
    await write('/api/admin/people/' + item.id + '/actions', 'POST', { revision: item.revision, action });
    if (dialog.open) dialog.close();
    await loadPeople();
  } catch (error) {
    await loadPeople();
    (dialog.open ? message : status).textContent = error.message;
  } finally { writing = false; }
}

export function openPerson(item, defaultRole = "organizer") {
  selected = item;
  form.reset();
  message.textContent = '';
  $('#person-title').textContent = item ? 'Карточка человека' : 'Добавить человека на Ночь';
  for (const key of ['name', 'contact', 'assignment']) fields[key].value = item?.[key] || '';
  fields.team_role.options[0].disabled = !item?.participation;
  fields.team_role.value = item?.team_role ?? defaultRole;
  $('#person-account-label').hidden = !!item?.user_id;
  $('#person-admission').textContent = item
    ? [item.account_username ?? item.account_email, item.participation === 'confirmed' ? 'Участник по одобренной заявке' : item.participation === 'cancelled' ? 'Участие по заявке отменено' : 'В списке по приглашению'].filter(Boolean).join(' · ')
    : 'Участники попадают сюда после одобрения заявки. Здесь можно добавить команду и гостей.';
  const actions = $('#person-actions');
  actions.replaceChildren();
  if (item?.application_id) actions.append(link('Открыть заявку', '#applications/' + item.application_id));
  if (item?.participation === 'confirmed') actions.append(button('Отменить участие по заявке', () => change(item, 'cancel', 'Отменить место по заявке? Назначенная роль в команде сохранится.')));
  if (item?.participation === 'cancelled') actions.append(button('Восстановить участие', () => change(item, 'restore')));
  if (item?.team_role) {
    const label = item.participation ? 'Снять роль в команде' : 'Убрать из списка';
    actions.append(button(label, () => change(item, 'remove_team', label + ' — ' + item.name + '?'), 'danger'));
  }
  dialog.showModal();
}

form.onsubmit = async event => {
  event.preventDefault();
  if (writing) return;
  writing = true;
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  const data = Object.fromEntries(new FormData(form));
  if (selected) data.revision = selected.revision;
  try {
    await write('/api/admin/people' + (selected ? '/' + selected.id : ''), selected ? 'PUT' : 'POST', data);
    dialog.close();
    await loadPeople();
    status.textContent = selected ? 'Изменения сохранены.' : 'Человек добавлен в список.';
  } catch (error) {
    message.textContent = error.message;
    await loadPeople();
  } finally { writing = false; submit.disabled = false; }
};
$('#person-close').onclick = () => { if (!writing) dialog.close(); };
dialog.addEventListener('cancel', event => { if (writing) event.preventDefault(); });
$('#people-add').onclick = () => openPerson(null);

function personRow(item) {
  const article = node('article', '', 'account-management-row roster-row');
  const identity = node('div', '', 'account-management-identity');
  identity.append(node('h2', item.name));
  if (item.contact) identity.append(node('p', item.contact));
  if (item.assignment) identity.append(node('p', item.assignment));
  const labels = node('div', '', 'account-management-labels');
  if (item.participation) labels.append(node('span', item.participation === 'confirmed' ? 'Участник' : 'Участие отменено', 'badge reviewed'));
  if (item.team_role) labels.append(node('span', roles[item.team_role], 'badge staff'));
  const actions = node('div', '', 'actions');
  if (item.team_role || item.participation === 'confirmed') {
    if (item.arrived_at) {
      labels.append(node('span', 'Пришёл · ' + date.format(new Date(item.arrived_at)) + ' МСК', 'badge free'));
      actions.append(button('Снять отметку', () => change(item, 'undo_arrival', 'Снять отметку о приходе — ' + item.name + '?')));
    } else actions.append(button('Отметить приход', () => change(item, 'arrive')));
  }
  actions.append(button('Карточка', () => openPerson(item)));
  article.append(identity, labels, actions);
  return article;
}

export async function loadPeople(query) {
  if (query instanceof URLSearchParams) {
    search.value = query.get('q') || '';
    presence.value = query.get('presence') === 'cancelled' ? 'cancelled' : 'active';
    role.value = '';
    offset = 0;
  }
  const request = ++version;
  $('#people-pagination').hidden = true;
  status.textContent = 'Загружаем список…';
  try {
    const params = new URLSearchParams({ q: search.value.trim(), role: role.value, presence: presence.value, offset });
    const data = await api('/api/admin/people?' + params);
    if (request !== version) return;
    if (offset && !data.people.length) { offset -= 50; return loadPeople(); }
    $('#people-counts').textContent = 'Всего в списке: ' + data.total + ' · Пришли: ' + data.arrived + ' · Ожидаются: ' + (data.total - data.arrived);
    list.replaceChildren(...data.people.map(personRow));
    status.textContent = data.people.length ? '' : 'По этим условиям никого нет.';
    $('#people-next').disabled = !data.hasMore;
    $('#people-prev').disabled = !offset;
    $('#people-pagination').hidden = !offset && !data.hasMore;
  } catch (error) {
    if (request === version) { list.replaceChildren(); $('#people-counts').textContent = ''; status.textContent = error.message; }
  }
}

for (const field of [presence, role]) field.onchange = () => { offset = 0; loadPeople(); };
search.oninput = () => { clearTimeout(timer); version++; offset = 0; timer = setTimeout(loadPeople, 150); };
$('#people-prev').onclick = () => { offset -= 50; loadPeople(); };
$('#people-next').onclick = () => { offset += 50; loadPeople(); };
