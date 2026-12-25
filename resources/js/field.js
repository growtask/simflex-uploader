import { cancelChunks, sendChunks } from './chunks.js';
import { formatSize, getExtension, getSavedPercent } from './format.js';
import { send } from './request.js';

// Состояние одного поля: файлы, загрузки, значение для формы. Компоненты читают его и подписываются на события

const PARALLEL = 2;
const COMPRESS_KEY = 'simflex-uploader-compress';
export const videoTiming = { interval: 8000 };

/** Состояния файла */
export const STATE = { READY: 'ready', WAIT: 'wait', UPLOAD: 'upload', WORK: 'work', ERROR: 'error' };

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

export class Field {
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
