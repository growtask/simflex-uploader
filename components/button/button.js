import { el, icon } from '../../resources/js/dom.js';

/** Сколько кнопка показывает «Готово» и «Сжато» */
export const DONE_TIME = 2000;

/**
 * Кнопка из макета: style — primary (чёрная), secondary (серая), accent (синяя); size — m, s, xs
 */
export function createButton({ text = '', label = '', iconName = '', iconRight = '', style = 'secondary', size = 'm', onclick, className = '' }) {
  const button = el(`button.su-btn.su-btn_${style}.su-btn_${size}`, { type: 'button', 'aria-label': label, title: text ? '' : label, onclick }, [
    iconName && icon(iconName),
    text && el('span.su-btn__text', {}, text),
    iconRight && icon(iconRight),
  ]);
  if (!text) button.classList.add('su-btn_square');
  if (className) button.classList.add(className);
  return button;
}

/** Меняет подпись и значок; loading не даёт нажать, но оставляет фокус на кнопке */
export function setButton(button, { text, iconName, loading = false }) {
  const label = button.querySelector('.su-btn__text');
  if (label && text !== undefined && label.textContent !== text) label.textContent = text;
  const mark = button.querySelector('.su-icon');
  if (mark && iconName) mark.className = `su-icon su-icon_${iconName}`;
  button.classList.toggle('is-loading', loading);
  button.setAttribute('aria-disabled', String(loading));
}

/** «Выбрать файлы» — вместо зоны перетаскивания на телефоне и планшете */
export function createChooseButton(field, choose) {
  return createButton({ text: field.isMultiple ? 'Выбрать файлы' : 'Выбрать файл', iconName: 'paperclip', style: 'primary', onclick: choose, className: 'su-choose' });
}
