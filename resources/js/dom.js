// Создание элементов: разметка поля описана только в скриптах компонентов

/**
 * el('button.su-btn', { type: 'button', onclick }, ['текст', элемент])
 * Текст вставляется как текст, а не как HTML: имена файлов приходят от пользователя
 */
export function el(selector, props = {}, children = []) {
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

export function icon(name) {
  return el(`span.su-icon.su-icon_${name}`, { 'aria-hidden': 'true' });
}

let lastId = 0;

export function makeId(prefix) {
  lastId += 1;
  return `su-${prefix}-${lastId}`;
}

/** Меняет текст, только если он другой: иначе программа чтения с экрана повторяет его */
export function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}
