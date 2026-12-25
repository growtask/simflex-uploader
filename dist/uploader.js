/*! simflex-uploader 0.3.0, MIT */
(() => {
'use strict';

// resources/js/dom.js
// Создание элементов: разметка поля описана только в скриптах компонентов

/**
 * el('button.su-btn', { type: 'button', onclick }, ['текст', элемент])
 * Текст вставляется как текст, а не как HTML: имена файлов приходят от пользователя
 */
function el(selector, props = {}, children = []) {
  const [tag, ...classes] = selector.split('.');
  const node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'hidden' || key === 'disabled' || key === 'checked' || key === 'multiple' || key === 'value') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...[children].flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

function icon(name) {
  return el(`span.su-icon.su-icon_${name}`, { 'aria-hidden': 'true' });
}

let lastId = 0;

function makeId(prefix) {
  lastId += 1;
  return `su-${prefix}-${lastId}`;
}

/** Меняет текст, только если он другой: иначе программа чтения с экрана повторяет его */
function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

// components/button/button.js
/** Сколько кнопка показывает «Готово» и «Сжато» */
const DONE_TIME = 2000;

/**
 * Кнопка из макета: style — primary (чёрная), secondary (серая), accent (синяя); size — m, s, xs
 */
function createButton({ text = '', label = '', iconName = '', iconRight = '', style = 'secondary', size = 'm', onclick, className = '' }) {
  const button = el(`button.su-btn.su-btn_${style}.su-btn_${size}`, { type: 'button', 'aria-label': label, title: text ? '' : label, onclick }, [
    iconName && icon(iconName),
    text && el('span.su-btn__text', {}, text),
    iconRight && icon(iconRight),
  ]);
  if (!text) button.classList.add('su-btn_square');
  if (className) button.classList.add(className);
  return button;
}

/** Меняет подпись и значок; loading не даёт нажать, но оставляет фокус на кнопке; done — зелёная, «Готово» */
function setButton(button, { text, iconName, loading = false, done = false }) {
  const label = button.querySelector('.su-btn__text');
  if (label && text !== undefined && label.textContent !== text) label.textContent = text;
  const mark = button.querySelector('.su-icon');
  if (mark && iconName) mark.className = `su-icon su-icon_${iconName}`;
  button.classList.toggle('is-loading', loading);
  button.classList.toggle('is-done', done);
  button.setAttribute('aria-disabled', String(loading));
}

/** «Выбрать файлы» — вместо зоны перетаскивания на телефоне и планшете */
function createChooseButton(field, choose) {
  const text = field.isMultiple ? 'Выбрать файлы' : 'Выбрать файл';
  const button = createButton({ text, iconName: 'paperclip', style: 'primary', className: 'su-choose', onclick: () => {
    if (!button.classList.contains('is-loading')) choose();
  } });
  field.on('progress', () => {
    // в поле на несколько файлов можно добавлять ещё, пока грузятся первые
    const loading = field.isBusy && !field.isMultiple;
    setButton(button, loading ? { text: 'Загрузка', iconName: 'dots', loading } : { text, iconName: 'paperclip' });
  });
  return button;
}

// components/action/action.js
/** Кнопки «Из библиотеки» и «По ссылке» */
function createSource({ text, iconName, onclick, size = 'm' }) {
  return createButton({ text, iconName, size, onclick });
}

/**
 * Кнопка с ходом работы: «Сжать» → «Сжатие…» → «Сжато». run() возвращает, получилось ли
 */
function createCompressAction(run, size = 'm') {
  let timer = 0;
  const button = createButton({
    text: 'Сжать',
    iconName: 'minimize',
    style: 'primary',
    size,
    onclick: async () => {
      if (button.classList.contains('is-loading')) return;
      clearTimeout(timer);
      setButton(button, { text: 'Сжатие…', iconName: 'loader', loading: true });
      const isGood = await run();
      setButton(button, isGood ? { text: 'Сжато', iconName: 'check', done: true } : { text: 'Сжать', iconName: 'minimize' });
      timer = setTimeout(() => setButton(button, { text: 'Сжать', iconName: 'minimize' }), DONE_TIME);
    },
  });
  return button;
}

// components/drop/drop.js
/** Зона «Выбрать файлы или перетащите сюда · Из библиотеки» */
function createDrop(field, { choose, openPicker }) {
  const link = el('button.su-link', { type: 'button', onclick: (event) => { event.stopPropagation(); choose(); } }, field.isMultiple ? 'Выбрать файлы' : 'Выбрать файл');
  const library = openPicker && el('button.su-link', { type: 'button', onclick: (event) => { event.stopPropagation(); openPicker(); } }, 'Из библиотеки');
  const idle = el('span.su-drop__idle', {}, [link, ' или перетащите сюда']);
  const loading = el('span.su-drop__loading', { hidden: true }, 'Загрузка');
  const mark = icon('paperclip');
  const node = el('div.su-drop', { onclick: choose }, [mark, el('span.su-drop__text', {}, [idle, loading, library && ' · ', library])]);
  field.on('progress', () => {
    const { isBusy } = field;
    // в поле на несколько файлов можно добавлять ещё, пока грузятся первые
    const isWaiting = isBusy && !field.isMultiple;
    idle.hidden = isWaiting;
    loading.hidden = !isWaiting;
    mark.className = `su-icon su-icon_${isWaiting ? 'loader' : 'paperclip'}`;
    node.classList.toggle('is-loading', isWaiting);
  });
  return node;
}

/**
 * Файлы можно бросить в любое место поля. Перехват на фазе захвата: у страницы может быть свой обработчик
 */
function listenDrop(field) {
  const { root } = field;
  let depth = 0;
  const hasFiles = (event) => Boolean(event.dataTransfer) && [...event.dataTransfer.types].includes('Files');
  const light = (isOver) => root.classList.toggle('is-over', isOver);
  const on = (name, handler) => root.addEventListener(name, (event) => {
    if (!hasFiles(event) || field.isReadonly) return;
    event.preventDefault();
    event.stopPropagation();
    // поверх поля открыто окно: файл, брошенный на него, не добавляем и страницу не меняем
    if (event.target.closest('.su-dialog')) {
      event.dataTransfer.dropEffect = 'none';
      return;
    }
    handler(event);
  }, true);
  on('dragenter', () => { depth += 1; light(true); });
  on('dragover', (event) => { event.dataTransfer.dropEffect = 'copy'; });
  on('dragleave', () => { depth = Math.max(0, depth - 1); light(depth > 0); });
  on('drop', (event) => {
    depth = 0;
    light(false);
    field.addFiles(event.dataTransfer.files);
  });
}

// resources/js/format.js
// Размеры, числа и имена файлов для показа

function formatSize(bytes) {
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit > 1 && value < 10 ? 1 : 0;
  return `${value.toFixed(digits).replace(/\.0$/, '').replace('.', ',')} ${units[unit]}`;
}

/** plural(5, ['файл', 'файла', 'файлов']) → «5 файлов» */
function plural(count, forms) {
  const tens = count % 100;
  const ones = count % 10;
  const form = tens > 10 && tens < 20 ? 2 : ones === 1 ? 0 : ones > 1 && ones < 5 ? 1 : 2;
  return `${count} ${forms[form]}`;
}

const countFiles = (count) => plural(count, ['файл', 'файла', 'файлов']);

function getExtension(name) {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

function getSavedPercent(before, after) {
  return before > after && before > 0 ? Math.round(100 - (after * 100) / before) : 0;
}

const FORMAT_NAMES = { webp: 'WebP', avif: 'AVIF', jpg: 'JPEG', jpeg: 'JPEG', png: 'PNG', gif: 'GIF' };

const formatName = (format) => FORMAT_NAMES[format] || String(format || '').toUpperCase();

// components/format/format.js
/** Кнопка «В формат WebP» со списком форматов: переводит загруженные картинки и задаёт формат новым */
function createFormat(field) {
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

// resources/js/request.js
// Запросы к серверу. Ошибка — RequestError: message можно показать, retry — есть смысл повторить

class RequestError extends Error {
  constructor(message, { status = 0, retry = false, aborted = false } = {}) {
    super(message);
    this.status = status;
    this.retry = retry;
    this.aborted = aborted;
  }
}

/** Столько сервер может молчать: сжатие большой картинки идёт до двух минут */
const SILENCE = 130000;

/**
 * @param {object} config настройки поля: endpoint, token, field
 * @param {object} data поля запроса; Blob отправляется файлом
 * @param {{signal?: AbortSignal, onProgress?: (loaded: number) => void}} options
 */
function send(config, data, { signal, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
      reject(new RequestError('Загрузка отменена', { aborted: true }));
      return;
    }
    const body = new FormData();
    for (const [key, value] of Object.entries({ field: config.field, ...data })) {
      if (value === undefined || value === null) continue;
      if (value instanceof Blob) body.append(key, value, value.name || 'blob');
      else body.append(key, value);
    }

    const xhr = new XMLHttpRequest();
    let timer = 0;
    let silent = false;
    const watch = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { silent = true; xhr.abort(); }, SILENCE);
    };
    const abort = () => xhr.abort();
    const finish = (settle, value) => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', abort);
      settle(value);
    };

    xhr.open('POST', config.endpoint);
    xhr.setRequestHeader('X-CSRF-Token', config.token || '');
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    xhr.upload.addEventListener('progress', (event) => {
      watch();
      if (onProgress) onProgress(event.loaded);
    });
    xhr.addEventListener('load', () => {
      const answer = parse(xhr.responseText);
      if (xhr.status >= 200 && xhr.status < 300 && answer && answer.success) {
        finish(resolve, answer);
        return;
      }
      if (!answer) console.error('simflex-uploader: ответ не JSON', xhr.status, xhr.responseText.slice(0, 2000));
      finish(reject, new RequestError((answer && answer.msg) || 'Ошибка на сервере', { status: xhr.status, retry: xhr.status >= 500 && xhr.status !== 507 }));
    });
    xhr.addEventListener('error', () => finish(reject, new RequestError('Нет связи с сервером', { retry: true })));
    xhr.addEventListener('abort', () => finish(reject, silent
      ? new RequestError('Сервер не отвечает', { retry: true })
      : new RequestError('Загрузка отменена', { aborted: true })));
    if (signal) signal.addEventListener('abort', abort);
    watch();
    xhr.send(body);
  });
}

function parse(text) {
  try {
    const answer = JSON.parse(text);
    return answer && typeof answer === 'object' ? answer : null;
  } catch {
    return null;
  }
}

// resources/js/chunks.js
const ATTEMPTS = 3;
const chunkTiming = { delay: 1000 };

function makeUploadId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new RequestError('Загрузка отменена', { aborted: true }));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

/** Удаляет на сервере принятые части */
function cancelChunks(config, upload) {
  if (!upload.id) return;
  send(config, { action: 'cancel', upload_id: upload.id }).catch(() => {});
  Object.assign(upload, { id: '', index: 0 });
}

/**
 * Файл частями: часть при сбое связи отправляется до трёх раз. upload — { id, index }: после сбоя по нему можно продолжить
 * с непринятой части; при отмене и отказе сервера загруженное удаляется
 */
async function sendChunks(config, file, { signal, compress, onProgress, upload = { id: '', index: 0 } }) {
  const isResumed = upload.id !== '';
  if (!isResumed) upload.id = makeUploadId();
  const size = config.partSize;
  const count = Math.max(1, Math.ceil(file.size / size));
  try {
    for (let { index } = upload; index < count; index += 1) {
      upload.index = index;
      const start = index * size;
      const answer = await sendPart(config, {
        action: 'chunk',
        upload_id: upload.id,
        file_name: file.name,
        file_size: file.size,
        chunk_index: index,
        chunk_count: count,
        compress: compress ? '1' : '0',
        file: file.slice(start, start + size),
      }, signal, (loaded) => onProgress(Math.min(start + loaded, file.size)));
      if (answer.done) return answer;
    }
    cancelChunks(config, upload);
    // пока ждали «Повторить», сервер мог удалить старые части: начинаем заново
    if (isResumed) return await sendChunks(config, file, { signal, compress, onProgress, upload });
    throw new RequestError('Файл загружен не полностью, попробуйте ещё раз', { retry: true });
  } catch (error) {
    if (!error.retry) cancelChunks(config, upload);
    throw error;
  }
}

async function sendPart(config, data, signal, onProgress) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await send(config, data, { signal, onProgress });
    } catch (error) {
      if (!error.retry || attempt >= ATTEMPTS) throw error;
      await pause(chunkTiming.delay * attempt, signal);
    }
  }
}

// resources/js/field.js
// Состояние одного поля: файлы, загрузки, значение для формы. Компоненты читают его и подписываются на события

const PARALLEL = 2;
const COMPRESS_KEY = 'simflex-uploader-compress';
const videoTiming = { interval: 8000 };

/** Состояния файла */
const STATE = { READY: 'ready', WAIT: 'wait', UPLOAD: 'upload', WORK: 'work', ERROR: 'error' };

let lastItem = 0;

// выбор запоминается отдельно для каждой настройки сервера: сменилась она — прежний выбор не действует
const compressKey = (fallback) => `${COMPRESS_KEY}-${fallback ? 'on' : 'off'}`;

function readCompress(fallback) {
  try {
    const saved = localStorage.getItem(compressKey(fallback));
    return saved === null ? fallback : saved === '1';
  } catch {
    return fallback;
  }
}

class Field {
  #root;
  #input;
  #handlers = new Map();
  #active = 0;
  #batch = [];

  constructor(root, input, config) {
    this.#root = root;
    this.#input = input;
    this.config = config;
    this.isImage = config.kind === 'image';
    this.isMultiple = config.max > 1;
    this.isReadonly = Boolean(config.readonly);
    this.compress = config.canCompress && readCompress(Boolean(config.compress));
    /** Формат, который выбрал пользователь; пусто — решает сервер */
    this.format = '';
    this.items = config.items.map((data) => this.#createItem({ ...data, state: STATE.READY }));
    // страницу открыли заново, а видео ещё сжимается
    this.resume();
  }

  get root() { return this.#root; }

  /** Возвращает отписку. Внутренние события: items — состав списка, item — изменился файл, info — сообщение, settings — сжатие и формат */
  on(name, handler) {
    if (!this.#handlers.has(name)) this.#handlers.set(name, []);
    this.#handlers.get(name).push(handler);
    return () => this.#handlers.set(name, this.#handlers.get(name).filter((one) => one !== handler));
  }

  emit(name, detail) {
    (this.#handlers.get(name) || []).forEach((handler) => handler(detail));
  }

  /** Событие для страницы: uploader:change, uploader:error */
  #publish(name, detail) {
    this.#root.dispatchEvent(new CustomEvent(`uploader:${name}`, { bubbles: true, detail }));
  }

  showError(message) {
    this.emit('info', message);
    if (message) this.#publish('error', { message });
  }

  // ---------- состав ----------

  #createItem(data) {
    lastItem += 1;
    const video = this.config.videoExtensions.includes(getExtension(data.name || ''));
    return {
      id: lastItem, name: '', stored: data.own ? data.name : '', value: '', url: '', preview: '', poster: null, own: false,
      size: 0, sizeBefore: 0, width: 0, height: 0, alt: '', progress: 0, message: '', note: '', canRetry: true,
      kind: this.isImage ? 'image' : video ? 'video' : 'file',
      ...data,
    };
  }

  get ready() { return this.items.filter((item) => item.value !== ''); }

  get isBusy() { return this.items.some((item) => [STATE.WAIT, STATE.UPLOAD, STATE.WORK].includes(item.state) && !item.value); }

  /** Файл, который не загрузился: форма без него отправиться не должна */
  get failed() { return this.items.find((item) => item.state === STATE.ERROR && !item.value) || null; }

  /** Сколько файлов ещё можно добавить; поле на один файл заменяет его */
  get room() { return this.isMultiple ? Math.max(0, this.config.max - this.items.length) : 1; }

  /** Сколько загружено из начатых за один раз */
  get progress() {
    const batch = this.#batch;
    const done = batch.filter((item) => item.value).length;
    const sum = batch.reduce((total, item) => total + (item.value ? 100 : item.progress), 0);
    return { total: batch.length, done, percent: batch.length ? Math.round(sum / batch.length) : 0 };
  }

  #save() {
    const values = this.items.map((item) => item.value || (item.replaced ? item.replaced.value : '')).filter(Boolean);
    const value = this.isMultiple ? (values.length ? JSON.stringify(values) : '') : values[0] || '';
    if (value === this.#input.value) return;
    this.#input.value = value;
    this.#input.dispatchEvent(new Event('input', { bubbles: true }));
    this.#input.dispatchEvent(new Event('change', { bubbles: true }));
    this.#publish('change', { value });
  }

  #update(item, data) {
    Object.assign(item, data);
    this.emit('item', item);
  }

  /** Записывает ответ сервера в файл списка */
  #apply(item, answer) {
    const size = answer.size_after || answer.size || item.size;
    const before = answer.size_before || size;
    this.#update(item, {
      stored: answer.name,
      value: this.config.valueFormat === 'url' ? answer.url : answer.name,
      url: answer.url,
      preview: answer.preview || (this.isImage ? answer.url : ''),
      poster: answer.poster || null,
      own: true,
      size,
      sizeBefore: getSavedPercent(before, size) ? before : 0,
      format: answer.format || '',
      width: answer.width || 0,
      height: answer.height || 0,
      state: STATE.READY,
      message: '',
      progress: 100,
    });
    if (item.blob) URL.revokeObjectURL(item.blob);
    item.blob = '';
  }

  // ---------- добавление ----------

  #check(file) {
    const extension = getExtension(file.name);
    if (!this.config.extensions.includes(extension)) {
      return this.isImage ? 'Подойдут JPG, PNG, WebP, AVIF или GIF' : extension ? `Файлы .${extension} загружать нельзя` : 'У файла нет расширения';
    }
    if (!file.size) return 'Файл пустой';
    const video = this.config.videoExtensions.includes(extension);
    const limit = this.isImage ? this.config.maxImage : video ? this.config.maxVideo : this.config.maxFile;
    return file.size > limit ? `Файл больше ${formatSize(limit)}` : '';
  }

  addFiles(files) {
    const list = [...files];
    if (this.isReadonly || !list.length) return;
    const errors = [];
    const good = list.filter((file) => {
      const error = this.#check(file);
      if (error) errors.push(list.length > 1 ? `${file.name}: ${error}` : error);
      return !error;
    });
    this.#add(good.map((file) => ({
      name: file.name,
      size: file.size,
      source: { file, upload: { id: '', index: 0 } },
      blob: this.isImage ? URL.createObjectURL(file) : '',
    })), errors);
  }

  addUrl(url) {
    let name = 'Картинка по ссылке';
    try {
      name = decodeURIComponent(new URL(url).pathname.split('/').pop()) || name;
    } catch {
      // имя не получилось: останется общее
    }
    return this.#add([{ name, source: { url } }])[0];
  }

  /** @param {{name: string, path: string, size: number, url: string, image: boolean}[]} files */
  addFromLibrary(files) {
    this.#add(files.map((file) => ({
      name: file.name,
      size: file.size,
      source: { library: file.path },
      preview: file.image ? file.url : '',
    })));
  }

  #add(list, errors = []) {
    if (this.isReadonly) return [];
    const room = this.room;
    if (list.length > room) {
      errors.push(this.isMultiple ? `Можно загрузить не больше ${this.config.max}` : 'Можно загрузить только один файл');
    }
    const items = list.slice(0, room).map((data) => this.#createItem({ ...data, state: STATE.WAIT }));
    this.showError(errors.join('. '));
    if (!items.length) return [];

    if (this.isMultiple) {
      this.items.push(...items);
    } else {
      // прежний файл остаётся в значении, пока новый не загрузится
      const [current] = this.items;
      if (current) {
        items[0].replaced = current.value ? current : current.replaced;
        this.#stop(current);
      }
      this.items = items;
    }
    if (!this.#active) this.#batch = [];
    this.#batch.push(...items);
    this.emit('items');
    this.#next();
    return items;
  }

  // ---------- загрузка ----------

  #next() {
    while (this.#active < PARALLEL) {
      const item = this.items.find((one) => one.state === STATE.WAIT);
      if (!item) break;
      this.#active += 1;
      this.#upload(item).finally(() => {
        this.#active -= 1;
        this.#next();
      });
    }
    this.emit('progress');
  }

  async #upload(item) {
    item.abort = new AbortController();
    const { signal } = item.abort;
    const { file, url, library } = item.source;
    const compress = this.compress;
    this.#update(item, { state: STATE.UPLOAD, progress: 0, message: '' });
    const onProgress = (loaded) => {
      if (signal.aborted) return;
      const progress = Math.min(99, Math.round((loaded * 100) / (file.size || 1)));
      const isSent = this.isImage && loaded >= file.size;
      this.#update(item, { progress, state: isSent ? STATE.WORK : STATE.UPLOAD });
      this.emit('progress');
    };

    try {
      const flag = compress ? '1' : '0';
      let answer;
      if (this.isImage) {
        const isLocal = Boolean(file);
        if (!isLocal) this.#update(item, { state: STATE.WORK });
        answer = await send(this.config, { action: 'image', compress: flag, format: this.format, file, url, library }, { signal, onProgress: isLocal ? onProgress : undefined });
      } else if (library) {
        answer = await send(this.config, { action: 'file', compress: flag, library }, { signal });
      } else {
        answer = await sendChunks(this.config, file, { signal, compress, onProgress, upload: item.source.upload });
      }
      if (signal.aborted) return;
      this.#apply(item, answer);
      item.replaced = null;
      item.source = null;
      if (answer.skipped) this.#update(item, { note: 'Без сжатия: сжимаются только видео MP4' });
      if (answer.job) this.#watchVideo(item, answer.job);
      this.#save();
    } catch (error) {
      if (signal.aborted || error.aborted) return;
      if (!(error instanceof Error) || error.status === undefined) console.error(error);
      this.#update(item, { state: STATE.ERROR, message: error.status === undefined ? 'Не удалось загрузить файл' : error.message, progress: 0 });
      this.#publish('error', { message: item.message, name: item.name });
    } finally {
      this.emit('progress');
      this.emit('summary');
    }
  }

  retry(item) {
    if (item.state !== STATE.ERROR || !item.source) return;
    this.#update(item, { state: STATE.WAIT, message: '' });
    if (!this.#active) this.#batch = [];
    if (!this.#batch.includes(item)) this.#batch.push(item);
    this.#next();
  }

  /** Прерывает всё, что ещё не загрузилось */
  cancelAll() {
    this.items.filter((item) => [STATE.WAIT, STATE.UPLOAD, STATE.WORK].includes(item.state) && !item.value).forEach((item) => this.remove(item));
  }

  #stop(item) {
    if (item.abort) item.abort.abort();
    clearTimeout(item.timer);
    // части, которые ждали «Повторить», больше не нужны; идущую загрузку отменяет abort
    if (item.state !== STATE.UPLOAD && item.source && item.source.upload) cancelChunks(this.config, item.source.upload);
    item.removed = true;
    if (item.blob) URL.revokeObjectURL(item.blob);
    item.blob = '';
    this.#batch = this.#batch.filter((one) => one !== item);
  }

  /** Убирает файл из поля. С диска его удаляет сайт при сохранении записи */
  remove(item) {
    const index = this.items.indexOf(item);
    if (index < 0 || this.isReadonly) return;
    this.#stop(item);
    if (item.replaced && !item.value) {
      item.replaced.removed = false;
      this.items.splice(index, 1, item.replaced);
      if (item.replaced.job) this.#watchVideo(item.replaced, item.replaced.job);
    } else {
      this.items.splice(index, 1);
    }
    this.showError('');
    this.emit('items', { removedAt: index });
    this.emit('progress');
    this.#save();
  }

  move(item, index) {
    const from = this.items.indexOf(item);
    const to = Math.max(0, Math.min(this.items.length - 1, index));
    if (from < 0 || from === to) return false;
    this.items.splice(from, 1);
    this.items.splice(to, 0, item);
    this.emit('items');
    this.#save();
    return true;
  }

  // ---------- сжатие, формат, alt ----------

  setCompress(value) {
    this.compress = value;
    try {
      localStorage.setItem(compressKey(Boolean(this.config.compress)), value ? '1' : '0');
    } catch {
      // хранилище закрыто: выбор действует до перезагрузки
    }
    this.emit('settings');
  }

  /** Новые картинки загружаются в этом формате, уже загруженные переводятся в него; возвращает, у всех ли получилось */
  async setFormat(format) {
    this.format = format;
    this.emit('settings');
    const extension = (item) => getExtension(item.stored).replace('jpeg', 'jpg');
    let isGood = true;
    for (const item of this.items.filter((one) => one.own && one.state === STATE.READY && extension(one) !== format)) {
      isGood = (await this.convert(item, { format })) && isGood;
    }
    return isGood;
  }

  /** Сжимает картинку или переводит в формат; новая получает новое имя, прежняя остаётся до сохранения формы */
  async convert(item, { compress = false, format = '' } = {}) {
    if (this.isReadonly || !item.own || item.state !== STATE.READY || !this.items.includes(item)) return false;
    const before = item.sizeBefore || item.size;
    this.#update(item, { state: STATE.WORK, message: '', note: '' });
    try {
      const answer = await send(this.config, { action: 'convert', name: item.stored, compress: compress ? '1' : '0', format });
      const isSame = answer.name === item.stored;
      if (isSame) {
        this.#update(item, { state: STATE.READY, note: compress ? 'Уже сжато' : '' });
      } else {
        this.#apply(item, { ...answer, size_before: before });
      }
      if (this.items.includes(item)) this.#save();
      return true;
    } catch (error) {
      this.#update(item, { state: STATE.READY, note: '' });
      this.showError(error.message);
      return false;
    } finally {
      this.emit('summary');
    }
  }

  async saveAlt(item, alt) {
    const answer = await send(this.config, { action: 'alt', name: item.stored, alt });
    this.#update(item, { alt: answer.alt });
  }

  #watchVideo(item, job) {
    item.job = job;
    this.#update(item, { state: STATE.WORK });
    const check = async () => {
      if (item.removed) return;
      let answer = null;
      try {
        answer = await send(this.config, { action: 'video', job });
      } catch (error) {
        if (!error.retry) answer = { status: 'failed' };
      }
      if (item.removed) return;
      if (!answer || !['done', 'failed'].includes(answer.status)) {
        item.timer = setTimeout(check, videoTiming.interval);
        return;
      }
      item.job = null;
      if (answer.name) {
        this.#apply(item, answer);
        this.#save();
      }
      this.#update(item, {
        state: STATE.READY,
        note: answer.status === 'failed' ? 'Не удалось сжать видео, оставлен исходник'
          : answer.size_after < answer.size_before ? 'Видео сжато' : 'Видео уже оптимально',
      });
      this.emit('summary');
    };
    item.timer = setTimeout(check, videoTiming.interval);
  }

  /** Поле убрали со страницы: недогруженное отменяется, опрос видео останавливается */
  pause() {
    this.cancelAll();
    this.items.forEach((item) => clearTimeout(item.timer));
  }

  /** Поле вернули на страницу */
  resume() {
    if (this.isReadonly) return;
    this.items.filter((item) => item.job).forEach((item) => this.#watchVideo(item, item.job));
  }
}

// components/file/file.js
/** Строка файла: значок или обложка, имя, размеры, сообщение, «Повторить», удаление */
function createFileRow(field, item, { extra = [], onOpen = null } = {}) {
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
function badge(style, text = '', isWide = false) {
  return el(`span.su-badge${style ? `.su-badge_${style}` : ''}${isWide ? '.su-badge_wide' : ''}`, {}, text);
}

/** Квадрат 48×48: картинка или обложка, а без неё — значок; поверх — ход загрузки */
function createThumb() {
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

// components/image/image.js
/** Строка картинки: строка файла и описание (alt) с правкой на месте */
function createImageRow(field, item, openPreview) {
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
function createTile(field, openPreview) {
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

// components/info/info.js
function getHint(field) {
  const { config } = field;
  if (field.isImage) return `Размер файла до ${formatSize(config.maxImage)}`;
  const video = config.extensions.some((extension) => config.videoExtensions.includes(extension));
  return `Размер файла до ${formatSize(config.maxFile)}${video && config.maxVideo !== config.maxFile ? `, видео — до ${formatSize(config.maxVideo)}` : ''}`;
}

/** Подсказка об ограничениях, ошибка поля и счётчик файлов */
function createInfo(field) {
  const hint = getHint(field);
  const text = el('span.su-info__text', { role: 'status' }, hint);
  const counter = field.isMultiple ? el('span.su-info__counter') : null;
  const mark = icon('info');
  const node = el('div.su-info', {}, [mark, text, counter]);
  const count = () => {
    if (!counter) return;
    setText(counter, `${field.items.length} / ${field.config.max}`);
    counter.setAttribute('aria-label', `Файлов: ${field.items.length} из ${field.config.max}`);
  };
  field.on('info', (message) => {
    node.classList.toggle('is-error', Boolean(message));
    mark.className = `su-icon su-icon_${message ? 'alert' : 'info'}`;
    setText(text, message || hint);
  });
  field.on('items', count);
  count();
  return node;
}

// components/list/list.js
const COLLAPSED = 5;

/** Итог, строки файлов, порядок и «Показать» / «Скрыть» */
function createList(field, openPreview) {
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

// resources/js/dialog.js
/**
 * Окно на <dialog>: фокус внутри, Esc и нажатие мимо закрывают, после закрытия фокус возвращается.
 * Лежит внутри поля, поэтому берёт его тему
 */
function openDialog(root, { label, className, content, onClose, onKey }) {
  const box = el(`div.su-dialog__box.${className}`, {}, content);
  const dialog = el('dialog.su-dialog', { 'aria-label': label }, box);
  const previous = document.activeElement;
  let pressed = null;
  dialog.addEventListener('pointerdown', (event) => { pressed = event.target; });
  dialog.addEventListener('click', (event) => {
    // выделение текста, законченное мимо окна, его не закрывает
    if (event.target === dialog && pressed === dialog) dialog.close();
  });
  dialog.addEventListener('keydown', (event) => {
    // окно лежит в форме страницы: Enter в поле поиска не должен её отправить
    if (event.key === 'Enter' && event.target.matches('input')) event.preventDefault();
    if (onKey) onKey(event);
    event.stopPropagation();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    document.documentElement.classList.toggle('su-locked', Boolean(document.querySelector('.su-dialog[open]')));
    if (previous && previous.isConnected) previous.focus();
    if (onClose) onClose();
  });
  root.append(dialog);
  dialog.showModal();
  document.documentElement.classList.add('su-locked');
  return dialog;
}

// components/folder/folder.js
/** Строка папки в библиотеке */
function createFolder(folder, onOpen) {
  return el('li.su-folder', {}, el('button.su-folder__open', { type: 'button', onclick: () => onOpen(folder.path) }, [
    el('span.su-thumb', {}, icon('folder')),
    el('span.su-folder__name', { title: folder.path }, folder.name),
    badge('', countFiles(folder.count), true),
    icon('chevron-right'),
  ]));
}

// components/picker/picker.js
const SEARCH_DELAY = 300;

/** Окно библиотеки: папки, поиск, выбор файлов. upload открывает выбор файлов с компьютера */
function openPicker(field, upload) {
  const { config } = field;
  const selected = new Map();
  const limit = field.room;
  let path = '';
  let request = null;
  let timer = 0;

  const crumbs = el('nav.su-crumbs', { 'aria-label': 'Папки' });
  const search = el('input.su-input__control', { type: 'search', placeholder: 'Поиск в библиотеке', 'aria-label': 'Поиск в библиотеке', autocomplete: 'off' });
  const list = el('ul.su-picker__items');
  const status = el('p.su-picker__status', { role: 'status' });
  const statusAction = el('div.su-picker__action');
  const more = createButton({ text: 'Показать ещё', size: 's', className: 'su-list__more', onclick: () => load(list.querySelectorAll('.su-pick').length) });
  const counter = el('span.su-picker__count', { role: 'status' });
  const startUpload = () => { dialog.close(); upload(); };
  const submit = createButton({ text: 'Выбрать', style: 'accent', onclick: () => {
    const files = [...selected.values()];
    dialog.close();
    field.addFromLibrary(files);
  } });

  const updateCount = () => {
    setText(counter, `Выбрано: ${selected.size}`);
    submit.disabled = !selected.size;
    list.querySelectorAll('.su-pick input').forEach((input) => {
      input.disabled = limit > 1 && !input.checked && selected.size >= limit;
    });
  };
  const showStatus = (text, button = null) => {
    setText(status, text);
    status.hidden = !text;
    statusAction.replaceChildren(...(button ? [button] : []));
    statusAction.hidden = !button;
  };

  const renderCrumbs = () => {
    const parts = path ? path.split('/') : [];
    const home = createButton({ label: 'Вся библиотека', iconName: 'home', size: 'xs', onclick: () => go('') });
    const links = parts.map((name, index) => {
      const target = parts.slice(0, index + 1).join('/');
      const isLast = index === parts.length - 1;
      const link = el('button.su-crumbs__link', { type: 'button', 'aria-current': isLast ? 'location' : null, onclick: () => go(target) }, name);
      return el(`span.su-crumbs__item${!isLast && index < parts.length - 2 ? '.is-middle' : ''}`, {}, link);
    });
    // на телефоне начало длинного пути сворачивается в «…», ведущее на папку выше видимых
    const short = parts.length > 2 && el('span.su-crumbs__item.su-crumbs__short', {}, el('button.su-crumbs__link', { type: 'button', 'aria-label': 'Папка выше', onclick: () => go(parts.slice(0, -2).join('/')) }, '…'));
    crumbs.replaceChildren(home, ...[short, ...links].filter(Boolean));
  };

  const createPick = (file) => {
    const input = el('input.su-pick__input', { type: limit === 1 ? 'radio' : 'checkbox', name: limit === 1 ? 'su-pick' : null, form: 'su-none', checked: selected.has(file.path), onchange: () => {
      if (limit === 1) selected.clear();
      if (input.checked) selected.set(file.path, file);
      else selected.delete(file.path);
      updateCount();
    } });
    const thumb = createThumb();
    thumb.update({ kind: file.image ? 'image' : 'file', preview: file.image ? file.url : '' });
    const label = el('label.su-pick__label', {}, [input, el('span.su-pick__check'), thumb.node, el('span.su-pick__name', { title: file.path }, file.name), badge('', formatSize(file.size))]);
    const row = el('li.su-pick', {}, label);
    if (config.libraryDelete) row.append(createDelete(file, row));
    return row;
  };

  // удаление из библиотеки необратимо: спрашиваем в той же строке
  const createDelete = (file, row) => {
    const remove = el('button.su-file__remove', { type: 'button', 'aria-label': `Удалить из библиотеки: ${file.name}`, onclick: () => {
      const text = el('span.su-pick__question', { role: 'alert' }, `Удалить «${file.name}» навсегда?`);
      const cancel = createButton({ text: 'Отмена', size: 'xs', onclick: () => { question.remove(); row.classList.remove('is-asking'); remove.focus(); } });
      const agree = createButton({ text: 'Удалить', size: 'xs', style: 'primary', onclick: async () => {
        if (agree.disabled) return;
        agree.disabled = true;
        try {
          await send(config, { action: 'library-delete', path: file.path });
          selected.delete(file.path);
          row.remove();
          updateCount();
          search.focus();
        } catch (error) {
          agree.disabled = false;
          setText(text, error.message);
        }
      } });
      const question = el('div.su-pick__ask', {}, [text, agree, cancel]);
      row.append(question);
      row.classList.add('is-asking');
      cancel.focus();
    } }, icon('close'));
    return remove;
  };

  const load = async (offset = 0) => {
    if (request) request.abort();
    request = new AbortController();
    const { signal } = request;
    const query = search.value.trim();
    if (!offset) {
      list.replaceChildren();
      showStatus('Загрузка…');
    }
    more.hidden = true;
    try {
      const answer = await send(config, { action: 'library', path, query, offset }, { signal });
      path = answer.path;
      renderCrumbs();
      list.append(...answer.folders.map((folder) => createFolder(folder, go)), ...answer.files.map(createPick));
      more.hidden = !answer.more;
      const isEmpty = !list.children.length;
      showStatus(!isEmpty ? '' : query ? 'Ничего не найдено' : 'В папке нет файлов',
        isEmpty && !query ? createButton({ text: 'Загрузить файлы', iconName: 'upload', onclick: startUpload }) : null);
      updateCount();
    } catch (error) {
      if (error.aborted) return;
      showStatus(error.message, createButton({ text: 'Повторить', iconName: 'refresh', size: 'xs', onclick: () => load(offset) }));
    }
  };

  const go = (target) => {
    path = target;
    search.value = '';
    clearTimeout(timer);
    renderCrumbs();
    load();
    search.focus({ preventScroll: true });
  };

  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => load(), SEARCH_DELAY);
  });

  const dialog = openDialog(field.root, {
    label: 'Библиотека файлов',
    className: 'su-picker',
    content: [
      crumbs,
      el('div.su-picker__top', {}, [el('span.su-input.su-input_m', {}, [icon('search'), search]), createButton({ text: 'Загрузить', iconName: 'upload', size: 's', className: 'su-picker__upload', label: 'Загрузить с компьютера', onclick: startUpload })]),
      el('div.su-picker__body', {}, [list, status, statusAction, more]),
      el('div.su-picker__bottom', {}, [counter, createButton({ text: 'Отмена', onclick: () => dialog.close() }), submit]),
    ],
    onClose: () => {
      clearTimeout(timer);
      if (request) request.abort();
    },
  });
  search.focus();
  updateCount();
  renderCrumbs();
  load();
  return dialog;
}

// components/preview/preview.js
const SCALES = [1, 1.5, 2, 3, 4];
const MAX_SCALE = SCALES[SCALES.length - 1];
const SWIPE = 50;

/** Просмотр картинки: листание, масштаб, описание, скачивание, сжатие, удаление */
function openPreview(field, first) {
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

// components/url/url.js
function isUrl(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Поле «Ссылка на картинку»: Enter добавляет, Esc закрывает; close() возвращает фокус на кнопку */
function createUrl(field, close) {
  const errorId = makeId('url');
  const input = el('input.su-input__control', { type: 'url', inputmode: 'url', autocomplete: 'off', placeholder: 'Ссылка на картинку', 'aria-label': 'Ссылка на картинку', 'aria-describedby': errorId });
  const error = el('span.su-url__error', { id: errorId, role: 'alert', hidden: true });
  const box = el('span.su-input', {}, [icon('link'), input]);
  const setError = (message) => {
    box.classList.toggle('is-error', Boolean(message));
    input.setAttribute('aria-invalid', String(Boolean(message)));
    error.hidden = !message;
    setText(error, message);
  };
  const add = () => {
    const value = input.value.trim();
    if (!isUrl(value)) {
      setError('Введите корректную ссылку');
      input.focus();
      return;
    }
    if (!field.addUrl(value)) return;
    input.value = '';
    setError('');
    close();
  };
  input.addEventListener('input', () => setError(''));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      add();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setError('');
      close();
    }
  });
  const node = el('div.su-url', { hidden: true }, [el('span.su-url__field', {}, [box, error]), createButton({ text: 'Добавить', style: 'primary', onclick: add })]);
  return { node, input };
}

// components/main/main.js
/** Собирает поле из компонентов; возвращает узел для корня */
function createMain(field) {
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

// resources/js/index.js
// Запуск полей на странице и window.SimflexUploader

const fields = new WeakMap();
const live = new Set();

function initField(root) {
  const known = fields.get(root);
  if (known) {
    if (!live.has(known)) {
      live.add(known);
      known.resume();
    }
    return known;
  }
  // страница могла скопировать уже запущенное поле вместе с разметкой
  root.querySelectorAll('.su-main').forEach((node) => node.remove());
  const input = root.querySelector('input[type="hidden"]');
  let config;
  try {
    config = JSON.parse(root.dataset.uploader);
  } catch (error) {
    console.error('simflex-uploader: испорчены настройки поля', error, root);
    return null;
  }
  const field = new Field(root, input, config);
  fields.set(root, field);
  live.add(field);
  root.append(createMain(field));
  field.on('settings', () => {
    live.forEach((other) => {
      if (other === field || other.compress === field.compress || !other.config.canCompress) return;
      other.compress = field.compress;
      other.emit('settings');
    });
  });
  return field;
}

function initAll(scope = document) {
  const roots = [...scope.querySelectorAll('.sf-uploader[data-uploader]')];
  if (scope.matches && scope.matches('.sf-uploader[data-uploader]')) roots.unshift(scope);
  roots.forEach(initField);
}

function pauseRemoved() {
  live.forEach((field) => {
    if (field.root.isConnected) return;
    field.pause();
    live.delete(field);
  });
}

// форма, отправленная до конца загрузки, потеряла бы файл
function guardSubmit(event) {
  const inside = [...live].filter((field) => event.target.contains(field.root));
  const busy = inside.find((field) => field.isBusy);
  const field = busy || inside.find((one) => one.failed);
  if (!field) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  field.showError(busy ? 'Дождитесь окончания загрузки' : `Файл «${field.failed.name}» не загрузился: повторите загрузку или уберите его`);
  field.root.scrollIntoView({ block: 'nearest' });
}

function start() {
  document.addEventListener('submit', guardSubmit, true);
  const run = () => {
    initAll();
    // поля таблиц и окон появляются после загрузки страницы
    new MutationObserver((changes) => {
      changes.forEach(({ addedNodes }) => addedNodes.forEach((node) => { if (node.nodeType === 1) initAll(node); }));
      if (changes.some(({ removedNodes }) => removedNodes.length)) pauseRemoved();
    }).observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
}

/** Что доступно странице */
const api = {
  init: initAll,
  /** Поле по корневому элементу: isBusy, failed, items, addFiles(), addUrl(), remove() */
  get: (root) => fields.get(root) || null,
};

// resources/js/entry.js
window.SimflexUploader = api;
start();
})();
