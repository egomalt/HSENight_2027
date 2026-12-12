import { api } from './site-api.mjs';
import { $, node, date } from './controls.mjs';

const list = $('#accounts-list');
const listStatus = $('#accounts-status');
const filters = ['#accounts-search', '#accounts-access', '#accounts-data'].map($);
const pagination = $('#accounts-pagination');
const previous = $('#accounts-previous');
const next = $('#accounts-next');
const details = $('#account-details');
const detailsContent = $('#account-details-content');
const detailsStatus = $('#account-details-status');
const actionDialog = $('#account-action-dialog');
const actionForm = $('#account-action-form');
const actionStatus = $('#account-action-status');
const actionButton = $('#account-action-submit');
const reason = $('#account-action-reason');
const confirmation = $('#account-action-confirmation');
const registrationLabels = {
  pending_email: 'Ждёт подтверждения почты',
  confirmed: 'В списке участников',
  cancelled: 'Участие отменено',
};
const decisionLabels = { pending: 'На рассмотрении', approved: 'Одобрена', rejected: 'Отклонена' };
const auditLabels = {
  application_approved: 'Заявка одобрена',
  application_rejected: 'Заявка отклонена',
  application_pending: 'Заявка возвращена на рассмотрение',
};
const actions = {
  block: ['Заблокировать вход', 'Пользователь выйдет со всех устройств и не сможет войти снова до разблокировки. Старые ссылки из писем перестанут действовать. Заявка и место в списке участников сохранятся.'],
  unblock: ['Разблокировать', 'Пользователь сможет войти заново.'],
  revoke_sessions: ['Выйти на всех устройствах', 'Пользователю нужно будет войти заново. Старые ссылки для подтверждения почты и смены пароля перестанут действовать.'],
  cancel_registration: ['Отменить участие', 'Участник исчезнет из списка Ночи, а его места на активностях освободятся. Заявка и эссе сохранятся.'],
  restore_registration: ['Восстановить участие', 'Пользователь снова появится в списке участников по уже одобренной заявке.'],
  clear_application: ['Удалить заявку и эссе', 'Заявка исчезнет из списка, а файл эссе будет удалён из базы. Пользователь сможет подать заявку заново.'],
  clear_personal_details: ['Сбросить данные о себе', 'Имя, фамилия, отчество и Telegram будут очищены. Эссе сохранится. После заполнения данных заявка снова поступит на рассмотрение. Если участие уже было подтверждено, его нужно будет одобрить заново.'],
  clear_event_data: ['Удалить данные об участии', 'Заявка и эссе будут удалены, а статус участия сброшен. Сам аккаунт сохранится.'],
  delete_account: ['Удалить аккаунт', 'Это удалит аккаунт, заявку, эссе и статус участия без возможности восстановления. Вход на всех устройствах завершится.'],
};

let offset = 0;
let listRequest = 0;
let detailsRequest = 0;
let searchTimer;
let selectedId;
let pendingAction;
let writing = false;

function accountTitle(account) {
  return account.name || account.username || account.email;
}

function participationLabel(account) {
  if (account.application_id && !account.has_personal_details) return 'Ждём данные о себе';
  if (account.application_decision === 'pending') return 'Ждёт решения по заявке';
  if (account.application_decision === 'rejected') return 'Заявка отклонена';
  return registrationLabels[account.registration_status] ?? 'Не в списке участников';
}

function logEntries(entries, showTarget) {
  return entries.length ? entries.map(entry => node('li',
    date.format(new Date(entry.created_at)) + ' · ' + (entry.actor_name || '#' + entry.actor_id)
    + ' · ' + (actions[entry.action]?.[0] ?? auditLabels[entry.action] ?? entry.action)
    + (showTarget ? ' · аккаунт #' + entry.target_id : ''),
  )) : [node('li', 'Действий пока нет.')];
}

function accountRow(account) {
  const row = node('article', '', 'account-management-row');
  const identity = node('div', '', 'account-management-identity');
  identity.append(node('h2', accountTitle(account)), node('p', account.username ?? account.email));
  const labels = node('div', '', 'account-management-labels');
  if (account.protected) labels.append(node('span', 'Защищён', 'badge'));
  if (account.blocked_at) labels.append(node('span', 'Вход заблокирован', 'badge conflict'));
  if (!account.username && !account.email_verified) labels.append(node('span', 'Почта не подтверждена', 'badge reviewed'));
  labels.append(node('span', participationLabel(account), account.registration_status === 'confirmed' ? 'badge free' : 'badge reviewed'));

  const button = node('button', 'Открыть');
  button.type = 'button';
  button.setAttribute('aria-label', 'Открыть аккаунт ' + (account.username ?? account.email));
  button.onclick = () => openAccount(account.id);
  row.append(identity, labels, button);
  return row;
}

export async function loadAccounts() {
  const request = ++listRequest;
  listStatus.textContent = 'Загружаем аккаунты…';
  pagination.hidden = true;
  try {
    const [q, status, data] = filters.map(field => field.value.trim());
    const params = new URLSearchParams({ q, status, data, offset });
    const result = await api('/api/admin/accounts?' + params);
    if (request !== listRequest) return;
    if (!result.accounts.length && offset > 0) {
      offset -= 30;
      return loadAccounts();
    }
    list.replaceChildren(...result.accounts.map(accountRow));
    $('#accounts-history').replaceChildren(...logEntries(result.history, true));
    listStatus.textContent = result.accounts.length ? '' : 'Аккаунты не найдены.';
    previous.disabled = offset === 0;
    next.disabled = !result.hasMore;
    pagination.hidden = offset === 0 && !result.hasMore;
  } catch (failure) {
    if (request !== listRequest) return;
    list.replaceChildren();
    listStatus.textContent = failure.message;
  }
}

function actionsFor(account) {
  const available = [account.blocked_at ? 'unblock' : 'block', 'revoke_sessions'];
  if (account.application_decision === 'approved') {
    if (account.registration_status === 'confirmed') available.push('cancel_registration');
    if (account.registration_status === 'cancelled' && !account.blocked_at) available.push('restore_registration');
  }
  if (account.application_id) available.push('clear_application');
  if (account.has_personal_details) available.push('clear_personal_details');
  available.push('delete_account');
  return available;
}

function renderDetails(account, history) {
  $('#account-details-title').textContent = accountTitle(account);
  const fields = node('dl', '', 'account-detail-fields');
  const values = [
    account.username ? ['Логин', account.username] : ['Почта', account.email],
    ...(!account.username ? [['Подтверждение почты', account.email_verified ? 'Подтверждена' : 'Ожидает подтверждения']] : []),
    ['Создан', date.format(new Date(account.created_at)) + ' МСК'],
    ['Вход в аккаунт', account.blocked_at ? 'Заблокирован ' + date.format(new Date(account.blocked_at)) + ' МСК' : 'Открыт'],
    ['Активные входы', String(account.active_sessions)],
    ['Участие в Ночи', participationLabel(account)],
    ['Данные о себе', account.has_personal_details ? 'Сохранены' : 'Не заполнены'],
    ['Решение по заявке', decisionLabels[account.application_decision] ?? 'Заявка не отправлена'],
  ];
  if (account.block_reason) values.push(['Причина блокировки', account.block_reason]);
  for (const [label, value] of values) fields.append(node('dt', label), node('dd', value));

  const content = [fields];
  if (account.application_id) {
    const applications = node('a', 'Открыть заявку');
    applications.href = '#applications/' + account.application_id;
    applications.onclick = () => details.close();
    const links = node('div', '', 'actions');
    links.append(applications);
    if (account.registration_status) {
      const person = node('a', 'Найти в списке на Ночь');
      person.href = '#people?' + new URLSearchParams({ q: account.username ?? account.email, presence: account.registration_status === 'cancelled' ? 'cancelled' : 'active' });
      links.append(person);
    }
    content.push(links);
  }
  if (account.protected) {
    content.push(node('p', 'Этот аккаунт защищён от блокировки и удаления.', 'feedback'));
  } else {
    const available = actionsFor(account);
    for (const [label, group] of [
      ['Доступ к сайту', ['block', 'unblock', 'revoke_sessions']],
      ['Участие в Ночи', ['cancel_registration', 'restore_registration']],
      ['Данные заявки', ['clear_personal_details', 'clear_application']],
      ['Удаление аккаунта', ['delete_account']],
    ]) {
      const buttons = node('div', '', 'actions');
      for (const action of group.filter(value => available.includes(value))) {
        const control = node('button', actions[action][0], action === 'delete_account' ? 'danger' : '');
        control.type = 'button';
        control.onclick = () => confirmAction(account, action);
        buttons.append(control);
      }
      if (buttons.childElementCount) content.push(node('h3', label), buttons);
    }
  }
  const audit = node('details', '', 'accounts-log');
  const auditList = node('ul');
  auditList.append(...logEntries(history, false));
  audit.append(node('summary', 'История действий с аккаунтом'), auditList);
  content.push(audit);
  detailsContent.replaceChildren(...content);
}

export async function openAccount(id) {
  const request = ++detailsRequest;
  selectedId = id;
  detailsContent.replaceChildren();
  detailsStatus.textContent = 'Загружаем аккаунт…';
  $('#account-details-title').textContent = 'Аккаунт #' + id;
  if (!details.open) details.showModal();
  try {
    const { account, history } = await api('/api/admin/accounts/' + id);
    if (request !== detailsRequest || !details.open) return;
    renderDetails(account, history);
    detailsStatus.textContent = '';
  } catch (failure) {
    if (request === detailsRequest) detailsStatus.textContent = failure.message;
  }
}

function confirmAction(account, action) {
  pendingAction = { account, action };
  const [title, description] = actions[action];
  actionForm.reset();
  $('#account-action-title').textContent = title;
  $('#account-action-description').textContent = (account.username ?? account.email) + '. ' + description;
  $('#account-action-reason-label').hidden = action !== 'block';
  confirmation.required = action === 'delete_account';
  $('#account-action-confirmation-label').hidden = !confirmation.required;
  actionButton.classList.toggle('danger', confirmation.required);
  actionStatus.textContent = '';
  actionDialog.showModal();
  if (confirmation.required) confirmation.focus();
}

actionForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!pendingAction || writing) return;
  const { account, action } = pendingAction;
  writing = true;
  actionButton.disabled = true;
  $('#account-action-cancel').disabled = true;
  actionStatus.textContent = 'Сохраняем изменения…';
  try {
    await api('/api/admin/accounts/' + account.id + '/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, reason: reason.value, confirmation: confirmation.value }),
    });
    actionDialog.close();
    if (action === 'delete_account') {
      details.close();
      await loadAccounts();
      listStatus.textContent = 'Аккаунт удалён.';
    } else {
      await Promise.all([loadAccounts(), openAccount(selectedId)]);
    }
  } catch (failure) {
    actionStatus.textContent = failure.message;
  } finally {
    writing = false;
    actionButton.disabled = false;
    $('#account-action-cancel').disabled = false;
  }
});

function closeAccount() {
  if (location.hash.startsWith('#accounts/')) location.hash = 'accounts';
  else details.close();
}
$('#account-details-close').onclick = closeAccount;
details.addEventListener('cancel', event => { event.preventDefault(); closeAccount(); });
$('#account-action-cancel').onclick = () => actionDialog.close();
actionDialog.addEventListener('cancel', event => { if (writing) event.preventDefault(); });
details.addEventListener('close', () => { detailsRequest++; });

filters[0].addEventListener('input', () => {
  clearTimeout(searchTimer);
  listRequest++;
  offset = 0;
  searchTimer = setTimeout(loadAccounts, 180);
});
for (const filter of filters.slice(1)) {
  filter.addEventListener('change', () => {
    clearTimeout(searchTimer);
    offset = 0;
    loadAccounts();
  });
}
previous.onclick = () => { offset -= 30; loadAccounts(); };
next.onclick = () => { offset += 30; loadAccounts(); };
