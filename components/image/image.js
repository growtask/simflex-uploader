import { el, icon, setText } from '../../resources/js/dom.js';
import { getSavedPercent } from '../../resources/js/format.js';
import { STATE } from '../../resources/js/field.js';
import { createButton } from '../button/button.js';
import { badge, createFileRow } from '../file/file.js';

/** Строка картинки: строка файла и описание (alt) с правкой на месте */
export function createImageRow(field, item, openPreview) {
  const alt = createAlt(field, item);
  const row = createFileRow(field, item, { extra: [alt.node], onOpen: () => openPreview(item) });
  row.node.classList.add('su-file_image');
  return { node: row.node, item, update: () => { row.update(); alt.update(); } };
}

function createAlt(field, item) {
  let isEditing = false;
  const text = el('span.su-alt__text');
  const none = badge('error', 'Нет описания');
  const edit = el('button.su-alt__edit', { type: 'button', 'aria-label': 'Изменить описание', onclick: () => open() }, icon('pencil'));
  const view = el('span.su-alt__view', {}, [text, none, edit]);
  const input = el('input.su-input__control', { type: 'text', maxlength: 255, placeholder: 'Alt-текст', 'aria-label': 'Alt-текст', autocomplete: 'off' });
  const save = createButton({ label: 'Сохранить описание', iconName: 'check-s', size: 'xs', onclick: () => submit() });
  const cancel = createButton({ label: 'Отменить', iconName: 'close-s', size: 'xs', onclick: () => close() });
  const form = el('span.su-alt__form', {}, [el('span.su-input.su-input_s', {}, input), save, cancel]);
  const error = el('span.su-file__message', { role: 'alert', hidden: true });
  const node = el('span.su-alt', {}, [view, form, error]);

  const update = () => {
    node.hidden = !field.config.alt || !item.own || item.state === STATE.ERROR;
    if (node.hidden) isEditing = false;
    view.hidden = isEditing;
    form.hidden = !isEditing;
    text.hidden = !item.alt;
    none.hidden = Boolean(item.alt);
    edit.hidden = field.isReadonly;
    setText(text, item.alt);
    text.title = item.alt;
  };
  const open = () => {
    isEditing = true;
    input.value = item.alt;
    error.hidden = true;
    update();
    input.focus();
    input.select();
  };
  const close = () => {
    isEditing = false;
    error.hidden = true;
    update();
    edit.focus();
  };
  const submit = async () => {
    if (form.classList.contains('is-saving')) return;
    form.classList.add('is-saving');
    try {
      await field.saveAlt(item, input.value);
      close();
    } catch (problem) {
      error.hidden = false;
      setText(error, problem.message);
    } finally {
      form.classList.remove('is-saving');
    }
  };
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Enter') submit();
    else close();
  });
  return { node, update };
}

/** Плитка единственной картинки: нажатие открывает просмотр, крестик поверх — удаляет */
export function createTile(field, openPreview) {
  const image = el('img.su-tile__image', { alt: '' });
  const open = el('button.su-tile__open', { type: 'button', onclick: () => openPreview(field.items[0]) });
  const remove = field.isReadonly ? null : el('button.su-tile__remove', { type: 'button', onclick: () => field.remove(field.items[0]) }, icon('close'));
  const broken = icon('notepad-text');
  const loader = icon('loader');
  const hasAlt = badge('accent', 'ALT');
  const noAlt = badge('error', 'Без alt');
  const percent = badge('success');
  const work = badge('accent', 'Сжатие…');
  const node = el('div.su-tile', { hidden: true }, [image, broken, open, loader, remove, el('span.su-tile__badges', {}, [hasAlt, noAlt, percent, work])]);
  // картинка не открылась: плитка остаётся, иначе удалить или заменить её было бы нечем
  image.addEventListener('error', () => setBroken(true));
  const setBroken = (isBroken) => {
    broken.hidden = !isBroken;
    image.hidden = isBroken;
  };
  setBroken(false);

  let shown = '';
  const update = () => {
    const [item] = field.items;
    const source = item ? item.url || item.preview || item.blob : '';
    if (source !== shown) {
      shown = source;
      node.hidden = !source;
      setBroken(false);
      if (source) image.src = source;
      else image.removeAttribute('src');
    }
    if (!item) return;
    const isWorking = [STATE.WAIT, STATE.UPLOAD, STATE.WORK].includes(item.state);
    open.setAttribute('aria-label', `Открыть: ${item.name}`);
    if (remove) remove.setAttribute('aria-label', isWorking && !item.value ? 'Отменить загрузку' : 'Удалить картинку');
    node.classList.toggle('is-working', isWorking);
    loader.hidden = !isWorking;
    const showAlt = field.config.alt && item.own && !isWorking;
    hasAlt.hidden = !showAlt || !item.alt;
    noAlt.hidden = !showAlt || Boolean(item.alt);
    const saved = getSavedPercent(item.sizeBefore, item.size);
    percent.hidden = !saved || isWorking;
    setText(percent, `−${saved}%`);
    work.hidden = item.state !== STATE.WORK;
  };
  return { node, update };
}
