// Запросы к серверу. Ошибка — RequestError: message можно показать, retry — есть смысл повторить

export class RequestError extends Error {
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
export function send(config, data, { signal, onProgress } = {}) {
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
