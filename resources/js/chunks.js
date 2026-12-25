import { RequestError, send } from './request.js';

const ATTEMPTS = 3;
export const chunkTiming = { delay: 1000 };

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
export function cancelChunks(config, upload) {
  if (!upload.id) return;
  send(config, { action: 'cancel', upload_id: upload.id }).catch(() => {});
  Object.assign(upload, { id: '', index: 0 });
}

/**
 * Файл частями: часть при сбое связи отправляется до трёх раз. upload — { id, index }: после сбоя по нему можно продолжить
 * с непринятой части; при отмене и отказе сервера загруженное удаляется
 */
export async function sendChunks(config, file, { signal, compress, onProgress, upload = { id: '', index: 0 } }) {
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
