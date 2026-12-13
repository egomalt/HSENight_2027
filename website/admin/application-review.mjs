import { api } from './site-api.mjs';
import { $, button, date, link, node, write } from './controls.mjs';

const list = $('#application-list');
const feedback = $('#applications-status');
const decision = $('#app-decision');
const favorite = $('#app-favorite');
const recheck = $('#app-recheck');
const pickPage = $('#pick-page');
const approve = $('#approve-selection');
const bulk = $('#bulk-dialog');
const result = $('#bulk-result');
const stages = [
  ['all', 'Все'], ['unrated', 'Нужно оценить'],
  ['ranked', 'С оценкой'], ...[1, 2, 3, 4].map(n => [String(n), 'Приоритет ' + n]),
];
let stage = 'all';
let page = [];
const selected = new Set();

for (const [key, label] of stages) {
  const tab = button(label, () => { stage = key; refresh(); });
  tab.dataset.stage = key;
  if (key === '1') tab.title = 'Самый высокий приоритет';
  tab.append(' ', node('strong'));
  $('#review-stages').append(tab);
}

function eligible(item) {
  return item.decision === 'pending' && !item.details_required && item.priority && !item.recheck;
}

function selectionChanged() {
  const available = page.filter(eligible).length;
  pickPage.disabled = !available;
  $('#bulk-bar').hidden = !selected.size;
  pickPage.checked = available > 0 && selected.size === available;
  pickPage.indeterminate = selected.size > 0 && !pickPage.checked;
  approve.disabled = !selected.size;
  approve.textContent = selected.size ? 'Одобрить выбранные (' + selected.size + ')' : 'Одобрить выбранные';
}

pickPage.onchange = () => {
  selected.clear();
  if (pickPage.checked) page.filter(eligible).forEach(item => selected.add(item.id));
  list.querySelectorAll('input').forEach(box => { box.checked = pickPage.checked; });
  selectionChanged();
};

let group = [];
approve.onclick = () => {
  group = page.filter(item => selected.has(item.id));
  $('#bulk-names').replaceChildren(...group.map(item => node('li', name(item) + ' · ' + (item.username ?? item.email) + ' · приоритет ' + item.priority)));
  $('#bulk-confirm').textContent = 'Одобрить (' + group.length + ')';
  bulk.showModal();
};
$('#bulk-back').onclick = () => bulk.close();
bulk.oncancel = event => { if ($('#bulk-confirm').disabled) event.preventDefault(); };
$('#bulk-confirm').onclick = async () => {
  $('#bulk-back').disabled = $('#bulk-confirm').disabled = true;
  try {
    const data = await write('/api/admin/applications/approve', 'POST', group.map(({id, revision, submitted_at}) => ({id, revision, submitted_at})));
    result.textContent = 'Добавлено участников: ' + data.approved;
  } catch (error) {
    result.textContent = 'Проверь состав группы. ' + error.message;
  } finally {
    bulk.close();
    $('#bulk-back').disabled = $('#bulk-confirm').disabled = false;
    await loadApplications();
  }
};
const search = $('#app-search');
const dialog = $('#review-dialog');
const content = $('#review-content');
const status = $('#review-feedback');
const labels = { approved: 'Одобрена', pending: 'Ждёт решения', rejected: 'Отклонена' };
let offset = 0;
let version = 0;
let reviewVersion = 0;
let timer;

function name(item) {
  return item.details_required ? item.account_name : [item.family_name, item.given_name, item.patronymic].join(' ');
}
function badge(item) {
  const color = { approved: 'free', rejected: 'conflict' }[item.decision] || '';
  return node('span', item.details_required ? 'Ждём данные от автора' : item.decision === 'pending' && !item.priority ? 'Нужно оценить' : labels[item.decision], 'badge ' + color);
}
function row(item) {
  const article = node('article', '', 'account-management-row');
  const identity = node('div', '', 'account-management-identity');
  identity.append(node('h2', name(item)), node('p', item.username ?? item.email));
  const state = node('div', '', 'account-management-labels');
  if (item.priority) state.append(node('span', 'Приоритет ' + item.priority, 'badge priority-' + item.priority));
  if (item.details_required || item.decision !== 'pending') state.append(badge(item));
  else if (!item.priority) state.append(node('span', 'Нужно оценить', 'badge reviewed'));
  if (item.favorite) state.append(node('span', '★ Избранная', 'badge favorite'));
  if (item.recheck) state.append(node('span', 'На перепроверку', 'badge conflict'));
  const open = link('Открыть', '#applications/' + item.id);
  open.className = 'essay-download';
  const selection = node('div');
  if (eligible(item)) {
    const box = node('input');
    box.type = 'checkbox';
    box.setAttribute('aria-label', 'Выбрать: ' + name(item));
    box.onchange = () => {
      if (box.checked) selected.add(item.id);
      else selected.delete(item.id);
      selectionChanged();
    };
    selection.append(box);
  }
  const submitted = node('time', date.format(new Date(item.submitted_at)));
  submitted.dateTime = item.submitted_at;
  article.append(selection, identity, state, submitted, open);
  return article;
}

export async function loadApplications() {
  const request = ++version;
  selected.clear();
  page = [];
  selectionChanged();
  list.replaceChildren();
  $('#queue-count').textContent = '';
  feedback.textContent = 'Загружаем заявки…';
  $('#pagination').hidden = true;
  try {
    const params = new URLSearchParams({ q: search.value.trim(), offset, decision: decision.value, stage, favorite: favorite.checked, recheck: recheck.checked });
    const data = await api('/api/admin/applications?' + params);
    if (request !== version) return;
    if (offset && !data.applications.length) { offset -= 50; return loadApplications(); }
    page = data.applications;
    for (const tab of $('#review-stages').children) {
      const key = tab.dataset.stage;
      tab.setAttribute('aria-pressed', String(stage === key));
      tab.lastChild.textContent = data.counts[key];
    }
    list.replaceChildren(...page.map(row));
    selectionChanged();
    feedback.textContent = page.length ? '' : 'Заявок по этим условиям нет.';
    if (data.counts[stage] > 50) $('#queue-count').textContent = (offset + 1) + '–' + (offset + page.length) + ' из ' + data.counts[stage];
    $('#previous-page').disabled = offset === 0;
    $('#next-page').disabled = !data.hasMore;
    $('#pagination').hidden = !offset && !data.hasMore;
  } catch (error) {
    if (request === version) { list.replaceChildren(); feedback.textContent = error.message; }
  }
}

function assessment(item, path, actions) {
  const section = node('section', '', 'assessment');
  if (item.details_required || item.decision !== 'pending') {
    section.textContent = [item.priority && 'Приоритет ' + item.priority, item.favorite && '★ Избранная', item.recheck && 'На перепроверку'].filter(Boolean).join(' · ');
    return section;
  }
  const controls = node('div', '', 'actions');
  const message = node('p', '', 'feedback');
  const values = { priority: item.priority, favorite: !!item.favorite, recheck: !!item.recheck };
  const options = [];
  function toggle(label, key, value) {
    const control = button(label, async () => {
      const update = { ...values, [key]: value ?? !values[key] };
      content.inert = true;
      message.textContent = 'Сохраняем…';
      try {
        const data = await write(path + '/assessment', 'PUT', { ...update, revision: item.revision, submitted_at: item.submitted_at });
        Object.assign(values, update);
        Object.assign(item, update, data);
        render();
        message.textContent = values.recheck ? 'Сохранено. Сними отметку после перепроверки, чтобы одобрить заявку.' : 'Сохранено';
      } catch (error) {
        message.textContent = error.message;
      } finally {
        content.inert = false;
      }
    });
    options.push(() => control.setAttribute('aria-pressed', String(value == null ? values[key] : values[key] === value)));
    return control;
  }
  function render() {
    options.forEach(update => update());
    const accept = actions.querySelector('.primary');
    if (accept) {
      accept.disabled = values.recheck || !values.priority;
      accept.title = values.recheck ? 'Сними отметку перепроверки' : !values.priority ? 'Сначала поставь приоритет' : '';
    }
  }
  for (const n of [1, 2, 3, 4]) controls.append(toggle(String(n), 'priority', n));
  controls.append(toggle('★ Избранная', 'favorite'), toggle('На перепроверку', 'recheck'));
  section.append(node('strong', 'Приоритет для одобрения · 1 — самый высокий'), controls, message);
  if (values.recheck) message.textContent = 'Сними отметку после перепроверки, чтобы одобрить заявку.';
  render();
  return section;
}

function closeReview() {
  if (location.hash.startsWith('#applications/')) location.hash = 'applications';
}
$('#review-close').onclick = closeReview;
dialog.addEventListener('cancel', event => { event.preventDefault(); closeReview(); });

export async function openReview(id, manageAccounts) {
  const request = ++reviewVersion;
  const path = '/api/admin/applications/' + encodeURIComponent(id);
  content.inert = false;
  content.replaceChildren();
  status.textContent = 'Загружаем заявку…';
  if (!dialog.open) dialog.showModal();
  try {
    const item = await api(path);
    if (!dialog.open || request !== reviewVersion) return;
    if (!item.reviewed) await write(path, 'PATCH', { reviewed: true });
    if (!dialog.open || request !== reviewVersion) return;
    const heading = node('h3', name(item));
    const details = node('dl', '', 'account-detail-fields');
    for (const [label, value] of [[item.username ? 'Логин' : 'Почта', item.username ?? item.email], ['Telegram', item.telegram || 'Данные сброшены'], ['Подана', date.format(new Date(item.submitted_at)) + ' МСК']]) {
      details.append(node('dt', label), node('dd', value));
    }
    const essay = link('Скачать ' + item.essay_name, path + '/essay');
    const file = node('div', '', 'review-file');
    file.append(node('h3', 'Эссе'), essay);
    if (/\.txt$/i.test(item.essay_name)) {
      const preview = node('pre', '', 'essay-preview');
      const read = button('Прочитать текст', async () => {
        read.disabled = true;
        try {
          const response = await fetch(path + '/essay');
          if (!response.ok) throw new Error('Не удалось открыть файл.');
          preview.textContent = await response.text();
          read.remove();
          file.append(preview);
        } catch (error) { status.textContent = error.message; read.disabled = false; }
      });
      file.append(read);
    }
    const actions = node('div', '', 'actions review-actions');
    const choices = { approved: 'Одобрить заявку', rejected: 'Отклонить заявку', pending: 'Вернуть на рассмотрение' };
    for (const [value, title] of Object.entries(choices)) {
      if (value === item.decision || item.details_required || (item.decision === 'rejected' && value === 'approved')) continue;
      actions.append(button(title, async () => {
        if (value === 'approved' && !confirm('Добавить в участники — ' + name(item) + '?')) return;
        if (value === 'rejected' && item.decision === 'pending' && !confirm('Отклонить заявку — ' + name(item) + '?')) return;
        if (item.participation === 'confirmed' && !confirm('Это решение отменит участие в Ночи. Продолжить?')) return;
        content.inert = true;
        try {
          await write(path + '/decision', 'PATCH', { decision: value, previous: item.decision, revision: item.revision, submitted_at: item.submitted_at });
          if (request !== reviewVersion || !dialog.open) return;
          await openReview(id, manageAccounts);
        } catch (error) {
          status.textContent = error.message;
          content.inert = false;
        }
      }, value === 'approved' ? 'primary' : value === 'rejected' ? 'danger' : ''));
    }
    const index = page.findIndex(row => row.id === id);
    const next = index >= 0 && page[index + 1];
    if (next) actions.append(link('Следующая заявка →', '#applications/' + next.id));
    const related = node('div', '', 'actions related');
    if (item.participation) related.append(link('Найти в списке на Ночь', '#people?' + new URLSearchParams({
      q: item.username ?? item.email, presence: item.participation === 'cancelled' ? 'cancelled' : 'active',
    })));
    if (manageAccounts) related.append(link('Открыть аккаунт', '#accounts/' + item.user_id));
    content.replaceChildren(heading, badge(item), details, file, assessment(item, path, actions), actions, related);
    if (item.consent) {
      const consent = node('div', '', 'review-file');
      consent.append(node('h3', 'Согласие с правилами'), link('Скачать ' + item.consent, path + '/consent'));
      file.after(consent);
    }
    if (item.history.length) {
      const history = node('details', '', 'accounts-log');
      const entries = node('ul');
      const decisions = { application_approved: 'Одобрена', application_rejected: 'Отклонена', application_pending: 'Возвращена на рассмотрение' };
      for (const change of item.history) {
        entries.append(node('li', [date.format(new Date(change.created_at)) + ' МСК', change.actor || 'Организатор', decisions[change.action]].join(' · ')));
      }
      history.append(node('summary', 'История решений'), entries);
      content.append(history);
    }
    status.textContent = item.details_required ? 'Решение можно принять после повторного заполнения персональных данных.' : '';
    dialog.scrollTop = 0;
  } catch (error) { if (request === reviewVersion) status.textContent = error.message; }
}

function refresh() {
  clearTimeout(timer);
  result.textContent = '';
  offset = 0;
  loadApplications();
}
for (const field of [decision, favorite, recheck]) field.onchange = refresh;
$('#app-reset').onclick = () => {
  decision.value = 'pending';
  search.value = '';
  favorite.checked = recheck.checked = false;
  stage = 'all';
  refresh();
};
search.oninput = () => {
  clearTimeout(timer);
  version++;
  selected.clear();
  page = [];
  selectionChanged();
  list.replaceChildren();
  timer = setTimeout(refresh, 180);
};
$('#previous-page').onclick = () => { offset -= 50; loadApplications(); };
$('#next-page').onclick = () => { offset += 50; loadApplications(); };
