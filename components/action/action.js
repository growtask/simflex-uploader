import { DONE_TIME, createButton, setButton } from '../button/button.js';

/** Кнопки «Из библиотеки» и «По ссылке» */
export function createSource({ text, iconName, onclick, size = 'm' }) {
  return createButton({ text, iconName, size, onclick });
}

/**
 * Кнопка с ходом работы: «Сжать» → «Сжатие…» → «Сжато». run() возвращает, получилось ли
 */
export function createCompressAction(run, size = 'm') {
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
