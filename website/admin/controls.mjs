import { api } from './site-api.mjs';

export const $ = selector => document.querySelector(selector);
export const date = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', dateStyle: 'medium', timeStyle: 'short' });
export function node(tag, text = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}
export function button(text, click, className) {
  const control = node('button', text, className);
  control.type = 'button';
  control.onclick = click;
  return control;
}
export function link(text, href) {
  const anchor = node('a', text);
  anchor.href = href;
  return anchor;
}
export function write(path, method, data) {
  return api(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
}
