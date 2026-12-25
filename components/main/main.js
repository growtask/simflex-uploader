import { el, icon, makeId, setText } from '../../resources/js/dom.js';
import { createSource } from '../action/action.js';
import { createButton, createChooseButton } from '../button/button.js';
import { createDrop, listenDrop } from '../drop/drop.js';
import { createFormat } from '../format/format.js';
import { createTile } from '../image/image.js';
import { createInfo } from '../info/info.js';
import { createList } from '../list/list.js';
import { openPicker } from '../picker/picker.js';
import { openPreview } from '../preview/preview.js';
import { createUrl } from '../url/url.js';

/** Собирает поле из компонентов; возвращает узел для корня */
export function createMain(field) {
  const { config, isImage, isReadonly } = field;
  const titleId = makeId('title');
  const preview = (item) => openPreview(field, item);
  const parts = [];

  if (config.title || config.text) {
    parts.push(el('div.su-head', {}, [config.title && el('span.su-head__title', { id: titleId }, config.title), config.text && el('span.su-head__text', {}, config.text)]));
  }
  field.root.setAttribute('role', 'group');
  if (config.title) field.root.setAttribute('aria-labelledby', titleId);
  else field.root.setAttribute('aria-label', isImage ? 'Загрузка картинок' : 'Загрузка файлов');
  if (!isReadonly) parts.push(createInfo(field));

  const tile = isImage && !field.isMultiple ? createTile(field, preview) : null;
  if (tile) {
    field.on('items', tile.update);
    field.on('item', tile.update);
    tile.update();
  }
  if (isReadonly) {
    if (tile) parts.push(tile.node);
  } else {
    parts.push(...createSources(field, tile));
  }
  parts.push(createList(field, preview));
  if (isReadonly && !field.items.length) parts.push(el('span.su-hint', {}, 'Нет файлов'));
  return el('div.su-main', {}, parts);
}

function createSources(field, tile) {
  const { config, isImage } = field;
  const input = el('input.su-hidden', {
    type: 'file', multiple: field.isMultiple, tabindex: '-1', 'aria-hidden': 'true',
    accept: config.extensions.map((extension) => `.${extension}`).join(','),
    onchange: () => {
      // список живой: очистка поля опустошает и его
      field.addFiles([...input.files]);
      input.value = '';
    },
  });
  const choose = () => input.click();
  const pick = config.library ? () => {
    if (field.room) openPicker(field, choose);
    else field.showError(`Можно загрузить не больше ${config.max}`);
  } : null;
  const chooseButton = createChooseButton(field, choose);
  const place = el('div.su-place', {}, [createDrop(field, { choose, openPicker: pick }), chooseButton]);
  const parts = [input, tile ? el('div.su-single', {}, [tile.node, place]) : place];
  listenDrop(field);

  const url = config.remote && createUrl(field, () => showUrl(false));
  const urlButton = url && createSource({ text: 'По ссылке', iconName: 'link', onclick: () => showUrl(url.node.hidden) });
  const showUrl = (isOpen) => {
    url.node.hidden = !isOpen;
    urlButton.setAttribute('aria-expanded', String(isOpen));
    (isOpen ? url.input : urlButton).focus();
  };
  if (url) urlButton.setAttribute('aria-expanded', 'false');
  const library = pick && createSource({ text: 'Из библиотеки', iconName: 'folder', onclick: pick });
  if (library || url) parts.push(el('div.su-actions', {}, [library, urlButton]));
  if (url) parts.push(url.node);
  field.on('focus', () => (place.querySelector('.su-drop').offsetParent ? place.querySelector('.su-link') : chooseButton).focus());

  parts.push(createProgress(field));
  if (isImage && config.formats.length) parts.push(createFormat(field));
  if (config.canCompress) parts.push(createToggle(field));
  return parts;
}

function createProgress(field) {
  const text = el('span.su-progress__text', { role: 'status' });
  const bar = el('span.su-progress__bar');
  const line = el('span.su-progress__line', { role: 'progressbar', 'aria-label': 'Загрузка файлов', 'aria-valuemin': 0, 'aria-valuemax': 100 }, bar);
  const node = el('div.su-progress', { hidden: true }, [
    el('div.su-progress__head', {}, [text, createButton({ text: 'Сбросить', iconName: 'close', size: 's', onclick: () => field.cancelAll() })]),
    line,
  ]);
  field.on('progress', () => {
    const { total, done, percent } = field.progress;
    node.hidden = !field.isBusy;
    setText(text, `Загрузка ${Math.min(done + 1, total)} из ${total}`);
    line.setAttribute('aria-valuenow', percent);
    bar.style.width = `${percent}%`;
  });
  return node;
}

function createToggle(field) {
  const input = el('input.su-toggle__input', { type: 'checkbox', role: 'switch', checked: field.compress, onchange: () => field.setCompress(input.checked) });
  // выбор общий для всех полей страницы
  field.on('settings', () => { input.checked = field.compress; });
  return el('div.su-toggle', {}, [
    el('label.su-toggle__label', {}, [input, el('span.su-toggle__track', {}, el('span.su-toggle__knob', {}, icon('check-s'))), 'Сжимать при загрузке']),
    el('span.su-hint', {}, field.isImage ? 'Картинки сжимаются при загрузке на сервер' : 'Видео сжимаются на сервере после загрузки'),
  ]);
}
