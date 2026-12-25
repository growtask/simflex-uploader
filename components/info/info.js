import { el, icon, setText } from '../../resources/js/dom.js';
import { formatSize } from '../../resources/js/format.js';

function getHint(field) {
  const { config } = field;
  if (field.isImage) return `Размер файла до ${formatSize(config.maxImage)}`;
  const video = config.extensions.some((extension) => config.videoExtensions.includes(extension));
  return `Размер файла до ${formatSize(config.maxFile)}${video && config.maxVideo !== config.maxFile ? `, видео — до ${formatSize(config.maxVideo)}` : ''}`;
}

/** Подсказка об ограничениях, ошибка поля и счётчик файлов */
export function createInfo(field) {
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
