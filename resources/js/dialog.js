import { el } from './dom.js';

/**
 * Окно на <dialog>: фокус внутри, Esc и нажатие мимо закрывают, после закрытия фокус возвращается.
 * Лежит внутри поля, поэтому берёт его тему
 */
export function openDialog(root, { label, className, content, onClose, onKey }) {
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
