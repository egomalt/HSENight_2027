import { api } from './site-api.mjs';
import { $, button, date, link, node, write } from './controls.mjs';

const list = $('#application-list');
const feedback = $('#applications-status');
const decision = $('#app-decision');
const unread = $('#unreviewed');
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
  return node('span', item.details_required ? 'Ждём данные от автора' : labels[item.decision], 'badge ' + color);
}
function row(item) {
  const article = node('article', '', 'account-management-row');
  const identity = node('div', '', 'account-management-identity');
  identity.append(node('h2', name(item)), node('p', (item.username ?? item.email) + ' · ' + date.format(new Date(item.submitted_at))));
  const state = node('div', '', 'account-management-labels');
  state.append(badge(item));
  if (!item.reviewed) state.append(node('span', 'Новая', 'badge reviewed'));
  const open = link('Открыть заявку', '#applications/' + item.id);
  open.className = 'essay-download';
  article.append(identity, state, open);
  return article;
}

export async function loadApplications() {
  const request = ++version;
  feedback.textContent = 'Загружаем заявки…';
  $('#pagination').hidden = true;
  try {
    const params = new URLSearchParams({ q: search.value.trim(), offset, decision: decision.value, unreviewed: Number(unread.checked) });
    const data = await api('/api/admin/applications?' + params);
    if (request !== version) return;
    if (offset && !data.applications.length) { offset -= 50; return loadApplications(); }
    list.replaceChildren(...data.applications.map(row));
    feedback.textContent = data.applications.length ? '' : 'Заявок по этим условиям нет.';
    $('#previous-page').disabled = offset === 0;
    $('#next-page').disabled = !data.hasMore;
    $('#pagination').hidden = !offset && !data.hasMore;
  } catch (error) {
    if (request === version) { list.replaceChildren(); feedback.textContent = error.message; }
  }
}

function closeReview() {
  if (location.hash.startsWith('#applications/')) location.hash = 'applications';
}
$('#review-close').onclick = closeReview;
dialog.addEventListener('cancel', event => { event.preventDefault(); closeReview(); });

export async function openReview(id, manageAccounts) {
  const request = ++reviewVersion;
  const path = '/api/admin/applications/' + encodeURIComponent(id);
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
      if (value === item.decision || item.details_required) continue;
      actions.append(button(title, async () => {
        if (item.participation === 'confirmed' && !confirm('Это решение отменит участие в Ночи. Продолжить?')) return;
        for (const control of actions.children) control.disabled = true;
        try {
          await write(path + '/decision', 'PATCH', { decision: value, previous: item.decision, submitted_at: item.submitted_at });
          if (request !== reviewVersion || !dialog.open) return;
          await openReview(id, manageAccounts);
          await loadApplications();
        } catch (error) {
          status.textContent = error.message;
          for (const control of actions.children) control.disabled = false;
        }
      }, value === 'approved' ? 'primary' : value === 'rejected' ? 'danger' : ''));
    }
    const related = node('div', '', 'actions related');
    if (item.participation) related.append(link('Найти в списке на Ночь', '#people?' + new URLSearchParams({
      q: item.username ?? item.email, presence: item.participation === 'cancelled' ? 'cancelled' : 'active',
    })));
    if (manageAccounts) related.append(link('Открыть аккаунт', '#accounts/' + item.user_id));
    content.replaceChildren(heading, badge(item), details, file, actions, related);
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
    if (!item.reviewed) loadApplications();
  } catch (error) { if (request === reviewVersion) status.textContent = error.message; }
}

for (const field of [decision, unread]) field.onchange = () => { offset = 0; loadApplications(); };
search.oninput = () => { clearTimeout(timer); version++; offset = 0; timer = setTimeout(loadApplications, 150); };
$('#previous-page').onclick = () => { offset -= 50; loadApplications(); };
$('#next-page').onclick = () => { offset += 50; loadApplications(); };
