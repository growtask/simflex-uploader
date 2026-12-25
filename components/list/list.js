import { el, setText } from '../../resources/js/dom.js';
import { countFiles, formatSize, getSavedPercent } from '../../resources/js/format.js';
import { badge, createFileRow } from '../file/file.js';
import { createImageRow } from '../image/image.js';
import { createButton } from '../button/button.js';

const COLLAPSED = 5;

/** Итог, строки файлов, порядок и «Показать» / «Скрыть» */
export function createList(field, openPreview) {
  const total = el('span.su-list__total');
  const saved = badge('success', '', true);
  const summary = el('div.su-list__summary', {}, [total, saved]);
  const list = el('ul.su-list__items');
  const status = el('span.su-hidden', { role: 'status' });
  const more = createButton({ text: 'Показать', size: 's', className: 'su-list__more', onclick: () => {
    isOpen = !isOpen;
    render();
  } });
  const node = el('div.su-list', { hidden: true }, [summary, list, more, status]);
  const rows = new Map();
  let isOpen = false;

  const updateSummary = () => {
    const { items } = field;
    const size = items.reduce((sum, item) => sum + item.size, 0);
    const before = items.reduce((sum, item) => sum + (item.sizeBefore || item.size), 0);
    setText(total, countFiles(items.length) + (size ? ` · ${formatSize(size)}` : ''));
    saved.hidden = getSavedPercent(before, size) === 0;
    setText(saved, `Экономия ${formatSize(before - size)} · −${getSavedPercent(before, size)}%`);
  };

  const render = () => {
    const { items } = field;
    for (const [id, row] of rows) {
      if (!items.includes(row.item)) {
        row.node.remove();
        rows.delete(id);
      }
    }
    items.forEach((item, index) => {
      let row = rows.get(item.id);
      if (!row) {
        row = field.isImage ? createImageRow(field, item, openPreview) : createFileRow(field, item);
        rows.set(item.id, row);
        listenMove(row, item);
      }
      // переставляем только сдвинутые строки: перестановка снимает фокус
      if (list.children[index] !== row.node) list.insertBefore(row.node, list.children[index] || null);
      row.node.hidden = !isOpen && index >= COLLAPSED;
      row.update();
    });
    node.hidden = !items.length;
    more.hidden = items.length <= COLLAPSED;
    setText(more.querySelector('.su-btn__text'), isOpen ? 'Скрыть' : 'Показать');
    more.setAttribute('aria-expanded', String(isOpen));
    updateSummary();
  };

  // порядок: мышью и пальцем — за ручку, с клавиатуры — стрелками на ней
  const listenMove = ({ node: row }, item) => {
    const handle = row.querySelector('.su-file__handle');
    if (!handle) return;
    handle.addEventListener('keydown', (event) => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const index = field.items.indexOf(item) + step;
      if (index >= COLLAPSED) isOpen = true;
      if (field.move(item, index)) {
        handle.focus();
        setText(status, `${item.name}: место ${index + 1} из ${field.items.length}`);
      }
    });
    handle.addEventListener('pointerdown', (event) => {
      if (event.button) return;
      event.preventDefault();
      handle.focus();
      handle.setPointerCapture(event.pointerId);
      row.classList.add('is-moving');
      const move = ({ clientY }) => {
        const visible = [...list.children].filter((child) => !child.hidden);
        const from = visible.indexOf(row);
        const isAbove = from > 0 && clientY < middle(visible[from - 1]);
        const isBelow = from < visible.length - 1 && clientY > middle(visible[from + 1]);
        if (isAbove) list.insertBefore(row, visible[from - 1]);
        else if (isBelow) visible[from + 1].after(row);
        // при переносе узла браузер отпускает указатель
        if ((isAbove || isBelow) && !handle.hasPointerCapture(event.pointerId)) handle.setPointerCapture(event.pointerId);
      };
      const stop = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', stop);
        handle.removeEventListener('pointercancel', stop);
        row.classList.remove('is-moving');
        field.move(item, [...list.children].indexOf(row));
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', stop);
      handle.addEventListener('pointercancel', stop);
    });
  };

  field.on('items', (change) => {
    if (field.items.length <= COLLAPSED) isOpen = false;
    render();
    // после удаления фокус — на соседнюю строку, а не в начало страницы
    if (change && change.removedAt !== undefined && document.activeElement === document.body) {
      const next = field.items[Math.min(change.removedAt, field.items.length - 1)];
      const target = next && !rows.get(next.id).node.hidden ? rows.get(next.id).node.querySelector('.su-file__remove') : null;
      if (target) target.focus();
      else field.emit('focus');
    }
  });
  field.on('item', (item) => {
    const row = rows.get(item.id);
    if (row) row.update();
  });
  field.on('summary', updateSummary);
  render();
  return node;
}

function middle(node) {
  const { top, height } = node.getBoundingClientRect();
  return top + height / 2;
}
