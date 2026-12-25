import { openDialog } from '../../resources/js/dialog.js';
import { el, icon, makeId, setText } from '../../resources/js/dom.js';
import { formatName, formatSize, getExtension, getSavedPercent } from '../../resources/js/format.js';
import { STATE } from '../../resources/js/field.js';
import { createCompressAction } from '../action/action.js';
import { createButton } from '../button/button.js';
import { badge } from '../file/file.js';

const SCALES = [1, 1.5, 2, 3, 4];
const MAX_SCALE = SCALES[SCALES.length - 1];
const SWIPE = 50;

/** Просмотр картинки: листание, масштаб, описание, скачивание, сжатие, удаление */
export function openPreview(field, first) {
  const viewable = () => field.items.filter((item) => item.url || item.blob);
  let item = first;
  let factor = 1;
  let shift = { x: 0, y: 0 };
  const points = new Map();
  let gesture = null;
  if (!viewable().includes(item)) return null;

  const image = el('img.su-preview__image', { alt: '', draggable: 'false' });
  const prev = createButton({ label: 'Предыдущая', iconName: 'prev', onclick: () => step(-1), className: 'su-preview__prev' });
  const next = createButton({ label: 'Следующая', iconName: 'next', onclick: () => step(1), className: 'su-preview__next' });
  const zoomIn = createButton({ label: 'Увеличить', iconName: 'zoom-in', size: 's', onclick: () => zoom(1) });
  const zoomOut = createButton({ label: 'Уменьшить', iconName: 'zoom-out', size: 's', onclick: () => zoom(-1) });
  const close = createButton({ label: 'Закрыть', iconName: 'close', size: 's', onclick: () => dialog.close(), className: 'su-preview__close' });
  const stage = el('div.su-preview__stage', {}, [image, prev, next, close, el('span.su-preview__zoom', {}, [zoomIn, zoomOut])]);

  const name = el('span.su-preview__name');
  const size = badge('', '', true);
  const dimensions = badge('', '', true);
  const saved = badge('success', '', true);
  const altId = makeId('alt');
  const alt = el('input.su-input__control', { id: altId, type: 'text', maxlength: 255, placeholder: 'Опишите, что на картинке', autocomplete: 'off' });
  const altNote = el('span.su-preview__note', { role: 'status' });
  const save = createButton({ text: 'Сохранить', style: 'primary', onclick: () => saveAlt() });
  const altBox = el('div.su-preview__alt', {}, [
    el('span.su-preview__head', {}, [el('label.su-preview__label', { for: altId }, 'Alt-текст'), altNote]),
    el('span.su-preview__row', {}, [el('span.su-input', {}, alt), save]),
  ]);
  const download = el('a.su-btn.su-btn_secondary.su-btn_m', {}, [icon('download'), el('span.su-btn__text', {}, 'Скачать')]);
  const compress = createCompressAction(async () => {
    const isGood = await field.convert(item, { compress: true });
    if (isGood && item.note) setText(altNote, item.note);
    return isGood;
  });
  const remove = createButton({ text: 'Удалить', iconName: 'trash', onclick: () => {
    const list = viewable();
    const index = list.indexOf(item);
    const other = list[index + 1] || list[index - 1];
    field.remove(item);
    if (other) show(other);
    else dialog.close();
  } });

  const place = () => {
    // край картинки не уходит внутрь окна
    const maxX = Math.max(0, (image.offsetWidth * factor - stage.clientWidth) / 2);
    const maxY = Math.max(0, (image.offsetHeight * factor - stage.clientHeight) / 2);
    shift = { x: Math.max(-maxX, Math.min(maxX, shift.x)), y: Math.max(-maxY, Math.min(maxY, shift.y)) };
    image.style.transform = `translate(${shift.x}px, ${shift.y}px) scale(${factor})`;
    stage.classList.toggle('is-zoomed', factor > 1);
    zoomIn.disabled = factor >= MAX_SCALE;
    zoomOut.disabled = factor <= 1;
  };
  const zoom = (direction) => {
    // пальцами можно остановиться между шагами
    factor = (direction > 0 ? SCALES.find((step) => step > factor) : [...SCALES].reverse().find((step) => step < factor)) || factor;
    place();
  };
  const update = () => {
    const source = item.url || item.blob;
    if (image.getAttribute('src') !== source) image.src = source;
    image.alt = item.alt || item.name;
    setText(name, item.name);
    name.title = item.name;
    const percent = getSavedPercent(item.sizeBefore, item.size);
    size.hidden = !item.size;
    setText(size, formatSize(percent ? item.sizeBefore : item.size));
    dimensions.hidden = !item.width;
    setText(dimensions, `${item.width} × ${item.height}`);
    saved.hidden = !percent;
    setText(saved, [formatSize(item.size), `−${percent}%`, item.format && formatName(item.format)].filter(Boolean).join(' · '));
    download.href = source;
    download.setAttribute('download', getDownloadName(item));
    const canChange = item.own && !field.isReadonly;
    altBox.hidden = !field.config.alt || !item.own;
    alt.readOnly = field.isReadonly;
    save.hidden = field.isReadonly;
    compress.hidden = !canChange || (item.state !== STATE.READY && !item.value);
    remove.hidden = field.isReadonly;
    const list = viewable();
    prev.hidden = next.hidden = list.length < 2;
  };
  const show = (target) => {
    item = target;
    factor = 1;
    points.clear();
    shift = { x: 0, y: 0 };
    alt.value = item.alt;
    setText(altNote, '');
    update();
    place();
  };
  const step = (direction) => {
    const list = viewable();
    if (list.length > 1) show(list[(list.indexOf(item) + direction + list.length) % list.length]);
  };
  const saveAlt = async () => {
    if (save.disabled || field.isReadonly) return;
    const target = item;
    save.disabled = true;
    try {
      await field.saveAlt(target, alt.value);
      if (target === item) setText(altNote, 'Сохранено');
    } catch (error) {
      if (target === item) setText(altNote, error.message);
    } finally {
      save.disabled = false;
    }
  };
  alt.addEventListener('input', () => setText(altNote, ''));
  alt.addEventListener('keydown', (event) => { if (event.key === 'Enter') saveAlt(); });

  // один палец двигает увеличенную картинку или листает, два — меняют масштаб; мышь только двигает
  const startGesture = (canSwipe) => {
    gesture = { ...measure([...points.values()], stage), factor, shift, canSwipe };
  };
  stage.addEventListener('pointerdown', (event) => {
    if (event.button || event.target.closest('.su-btn') || (event.pointerType === 'mouse' && factor === 1)) return;
    event.preventDefault();
    stage.setPointerCapture(event.pointerId);
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    startGesture(points.size === 1 && factor === 1);
  });
  stage.addEventListener('pointermove', (event) => {
    if (!points.has(event.pointerId)) return;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const now = measure([...points.values()], stage);
    if (points.size > 1) factor = Math.max(1, Math.min(MAX_SCALE, (gesture.factor * now.distance) / (gesture.distance || 1)));
    if (factor === 1 && points.size === 1) return;
    // точка картинки под пальцами остаётся под ними
    const ratio = factor / gesture.factor;
    shift = { x: now.x - (gesture.x - gesture.shift.x) * ratio, y: now.y - (gesture.y - gesture.shift.y) * ratio };
    place();
  });
  const stopGesture = (event) => {
    if (!points.has(event.pointerId)) return;
    points.delete(event.pointerId);
    if (points.size) {
      startGesture(false);
      return;
    }
    if (event.type !== 'pointerup' || !gesture.canSwipe) return;
    const now = measure([{ x: event.clientX, y: event.clientY }], stage);
    const [dx, dy] = [now.x - gesture.x, now.y - gesture.y];
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  };
  stage.addEventListener('pointerup', stopGesture);
  stage.addEventListener('pointercancel', stopGesture);
  stage.addEventListener('dblclick', (event) => {
    if (event.target.closest('.su-btn')) return;
    factor = factor > 1 ? 1 : 2;
    place();
  });

  const off = field.on('item', (changed) => { if (changed === item) update(); });
  const dialog = openDialog(field.root, {
    label: 'Просмотр картинки',
    className: 'su-preview',
    content: [
      stage,
      el('div.su-preview__info', {}, [name, size, dimensions, saved]),
      altBox,
      el('div.su-actions', {}, [download, compress, remove]),
    ],
    onClose: off,
    onKey: (event) => {
      if (event.target === alt) return;
      if (event.key === 'ArrowLeft') step(-1);
      if (event.key === 'ArrowRight') step(1);
      if (event.key === '+' || event.key === '=') zoom(1);
      if (event.key === '-') zoom(-1);
    },
  });
  show(item);
  close.focus();
  return dialog;
}

/** Середина касаний относительно центра окна и расстояние между первыми двумя */
function measure(points, stage) {
  const box = stage.getBoundingClientRect();
  const [a, b = a] = points;
  return { x: (a.x + b.x) / 2 - box.left - box.width / 2, y: (a.y + b.y) / 2 - box.top - box.height / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
}

/** Имя исходное, а расширение — того файла, который скачивается: картинку могли перевести в WebP */
function getDownloadName({ name, stored }) {
  const extension = getExtension(stored);
  return !extension || getExtension(name) === extension ? name : `${name.replace(/\.[^.]*$/, '')}.${extension}`;
}
