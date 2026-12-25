import { el, icon, makeId, setText } from '../../resources/js/dom.js';
import { createButton } from '../button/button.js';

function isUrl(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Поле «Ссылка на картинку»: Enter добавляет, Esc закрывает; close() возвращает фокус на кнопку */
export function createUrl(field, close) {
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
