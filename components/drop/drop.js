import { el, icon } from '../../resources/js/dom.js';

/** Зона «Выбрать файлы или перетащите сюда · Из библиотеки» */
export function createDrop(field, { choose, openPicker }) {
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
export function listenDrop(field) {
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
