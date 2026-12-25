import { openDialog } from '../../resources/js/dialog.js';
import { el, icon, setText } from '../../resources/js/dom.js';
import { formatSize } from '../../resources/js/format.js';
import { send } from '../../resources/js/request.js';
import { createButton } from '../button/button.js';
import { badge, createThumb } from '../file/file.js';
import { createFolder } from '../folder/folder.js';

const SEARCH_DELAY = 300;

/** Окно библиотеки: папки, поиск, выбор файлов. upload открывает выбор файлов с компьютера */
export function openPicker(field, upload) {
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
