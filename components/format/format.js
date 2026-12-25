import { el, icon, makeId } from '../../resources/js/dom.js';
import { formatName } from '../../resources/js/format.js';
import { DONE_TIME, createButton, setButton } from '../button/button.js';

/** Кнопка «В формат WebP» со списком форматов: переводит загруженные картинки и задаёт формат новым */
export function createFormat(field) {
  const { formats } = field.config;
  const menuId = makeId('format');
  let timer = 0;
  // пока формат не выбран, его решает сервер: при сжатии — WebP, без сжатия — свой у каждой картинки
  const current = () => field.format || (field.compress && formats.includes('webp') ? 'webp' : '');
  const title = () => (current() ? `В формат ${formatName(current())}` : 'Выбрать формат');
  const button = createButton({ text: title(), iconRight: 'chevron-down', onclick: () => toggle(menu.hidden) });
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-controls', menuId);
  const items = formats.map((format) => el('button.su-format__item', { type: 'button', role: 'menuitemradio', tabindex: '-1', onclick: () => choose(format) }, [
    icon('check'),
    el('span', {}, formatName(format)),
  ]));
  const menu = el('div.su-format__menu', { id: menuId, role: 'menu', 'aria-label': 'Формат картинок', hidden: true }, items);
  const node = el('div.su-format', {}, [button, menu]);

  const mark = () => items.forEach((item, index) => {
    const isActive = current() === formats[index];
    item.classList.toggle('is-active', isActive);
    item.setAttribute('aria-checked', String(isActive));
  });
  const outside = (event) => { if (!node.contains(event.target)) toggle(false); };
  const toggle = (isOpen) => {
    if (isOpen && button.classList.contains('is-loading')) return;
    menu.hidden = !isOpen;
    button.setAttribute('aria-expanded', String(isOpen));
    document[isOpen ? 'addEventListener' : 'removeEventListener']('pointerdown', outside, true);
    if (!isOpen) return;
    mark();
    // у нижнего края экрана список открывается вверх
    menu.classList.remove('is-up');
    const { bottom, height } = menu.getBoundingClientRect();
    menu.classList.toggle('is-up', bottom > window.innerHeight && button.getBoundingClientRect().top > height);
    (items.find((item) => item.classList.contains('is-active')) || items[0]).focus();
  };
  const showIdle = () => {
    clearTimeout(timer);
    setButton(button, { text: title(), iconName: 'chevron-down' });
  };
  const choose = async (format) => {
    toggle(false);
    button.focus();
    clearTimeout(timer);
    setButton(button, { text: 'Конвертация…', iconName: 'loader', loading: true });
    const isGood = await field.setFormat(format);
    setButton(button, isGood ? { text: 'Готово', iconName: 'check', done: true } : { text: title(), iconName: 'chevron-down' });
    timer = setTimeout(showIdle, DONE_TIME);
  };
  node.addEventListener('keydown', (event) => {
    if (menu.hidden) return;
    const index = items.indexOf(document.activeElement);
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      items[(next + items.length) % items.length].focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      toggle(false);
      button.focus();
    } else if (event.key === 'Tab') {
      toggle(false);
    }
  });
  button.setAttribute('aria-expanded', 'false');
  field.on('settings', () => { if (!button.classList.contains('is-loading')) showIdle(); });
  return node;
}
