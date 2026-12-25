import { el, icon, setText } from '../../resources/js/dom.js';
import { formatName, formatSize, getSavedPercent } from '../../resources/js/format.js';
import { STATE } from '../../resources/js/field.js';
import { createButton } from '../button/button.js';

/** Строка файла: значок или обложка, имя, размеры, сообщение, «Повторить», удаление */
export function createFileRow(field, item, { extra = [], onOpen = null } = {}) {
  const thumb = createThumb();
  const name = onOpen
    ? el('button.su-file__name', { type: 'button', onclick: onOpen })
    : el('a.su-file__name', { target: '_blank', rel: 'noopener' });
  const cover = field.isImage && field.isMultiple ? badge('accent', 'Обложка') : null;
  const size = badge('');
  const after = badge('');
  const percent = badge('success');
  const format = badge('');
  const saved = el('span.su-file__saved', {}, [icon('arrow-right'), after, percent, format]);
  const status = el('span.su-file__status', { role: 'status' });
  const message = el('span.su-file__message', { role: 'alert' });
  const retry = createButton({ text: 'Повторить', iconName: 'refresh', size: 'xs', onclick: () => field.retry(item), className: 'su-file__retry' });
  const remove = field.isReadonly ? null : el('button.su-file__remove', { type: 'button', onclick: () => field.remove(item) }, icon('close'));

  const node = el('li.su-file', {}, [
    !field.isReadonly && field.isMultiple && el('button.su-file__handle', { type: 'button' }, icon('grip')),
    (field.isMultiple || !field.isImage) && thumb.node,
    el('div.su-file__info', {}, [el('div.su-file__head', {}, [name, cover, size]), saved, status, ...extra, message, retry]),
    remove,
  ]);

  const update = () => {
    const isWorking = [STATE.WAIT, STATE.UPLOAD, STATE.WORK].includes(item.state);
    thumb.update(item, isWorking);
    setText(name, item.name);
    name.title = item.name;
    if (!onOpen) {
      if (item.url) name.href = item.url;
      else name.removeAttribute('href');
    }
    const isSaved = item.sizeBefore > item.size;
    size.hidden = !item.size;
    setText(size, formatSize(isSaved ? item.sizeBefore : item.size));
    saved.hidden = !isSaved;
    setText(after, formatSize(item.size));
    setText(percent, `−${getSavedPercent(item.sizeBefore, item.size)}%`);
    format.hidden = !item.format;
    setText(format, formatName(item.format));
    status.hidden = !isWorking && !item.note;
    // проценты меняются часто: их показывает подпись, а вслух читается только смена этапа
    setText(status, item.state === STATE.WORK ? (item.value || field.compress ? 'Сжатие…' : 'Обработка…')
      : item.state === STATE.UPLOAD ? 'Загрузка…' : item.state === STATE.WAIT ? 'В очереди' : item.note);
    message.hidden = item.state !== STATE.ERROR;
    setText(message, item.message);
    retry.hidden = item.state !== STATE.ERROR || !item.source;
    node.classList.toggle('is-error', item.state === STATE.ERROR);
    node.setAttribute('aria-busy', String(isWorking));
    if (remove) remove.setAttribute('aria-label', isWorking && !item.value ? `Отменить загрузку: ${item.name}` : `Удалить: ${item.name}`);
    const handle = node.querySelector('.su-file__handle');
    if (handle) {
      const place = field.items.indexOf(item) + 1;
      handle.hidden = field.items.length < 2;
      handle.setAttribute('aria-label', `Место ${place} из ${field.items.length}: ${item.name}. Стрелки вверх и вниз — переместить`);
      if (cover) cover.hidden = place !== 1;
    } else if (cover) {
      cover.hidden = field.items[0] !== item;
    }
  };
  return { node, item, update };
}

/** isWide — отметка с большими полями: итог, просмотр, папка */
export function badge(style, text = '', isWide = false) {
  return el(`span.su-badge${style ? `.su-badge_${style}` : ''}${isWide ? '.su-badge_wide' : ''}`, {}, text);
}

/** Квадрат 48×48: картинка или обложка, а без неё — значок; поверх — ход загрузки */
export function createThumb() {
  const image = el('img.su-thumb__image', { alt: '', loading: 'lazy', hidden: true });
  const mark = icon('notepad-text');
  const node = el('span.su-thumb', {}, [image, mark]);
  let failed = '';
  image.addEventListener('error', () => {
    failed = image.getAttribute('src');
    image.hidden = true;
    node.classList.remove('has-image');
  });
  const update = (item, isWorking = false) => {
    const source = item.kind === 'image' ? item.preview || item.blob || item.url : item.preview || item.poster;
    if (source && image.getAttribute('src') !== source && failed !== source) image.src = source;
    const hasImage = Boolean(source) && failed !== source;
    image.hidden = !hasImage;
    node.classList.toggle('has-image', hasImage);
    const state = item.state === STATE.ERROR ? 'close' : isWorking ? 'loader' : '';
    node.classList.toggle('has-state', Boolean(state));
    node.classList.toggle('is-error', item.state === STATE.ERROR);
    mark.className = `su-icon su-icon_${state || 'notepad-text'}`;
  };
  return { node, update };
}
