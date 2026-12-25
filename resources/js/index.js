import { createMain } from '../../components/main/main.js';
import { Field } from './field.js';

// Запуск полей на странице и window.SimflexUploader

const fields = new WeakMap();
const live = new Set();

export function initField(root) {
  const known = fields.get(root);
  if (known) {
    if (!live.has(known)) {
      live.add(known);
      known.resume();
    }
    return known;
  }
  // страница могла скопировать уже запущенное поле вместе с разметкой
  root.querySelectorAll('.su-main').forEach((node) => node.remove());
  const input = root.querySelector('input[type="hidden"]');
  let config;
  try {
    config = JSON.parse(root.dataset.uploader);
  } catch (error) {
    console.error('simflex-uploader: испорчены настройки поля', error, root);
    return null;
  }
  const field = new Field(root, input, config);
  fields.set(root, field);
  live.add(field);
  root.append(createMain(field));
  field.on('settings', () => {
    live.forEach((other) => {
      if (other === field || other.compress === field.compress || !other.config.canCompress) return;
      other.compress = field.compress;
      other.emit('settings');
    });
  });
  return field;
}

export function initAll(scope = document) {
  const roots = [...scope.querySelectorAll('.sf-uploader[data-uploader]')];
  if (scope.matches && scope.matches('.sf-uploader[data-uploader]')) roots.unshift(scope);
  roots.forEach(initField);
}

function pauseRemoved() {
  live.forEach((field) => {
    if (field.root.isConnected) return;
    field.pause();
    live.delete(field);
  });
}

// форма, отправленная до конца загрузки, потеряла бы файл
function guardSubmit(event) {
  const inside = [...live].filter((field) => event.target.contains(field.root));
  const busy = inside.find((field) => field.isBusy);
  const field = busy || inside.find((one) => one.failed);
  if (!field) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  field.showError(busy ? 'Дождитесь окончания загрузки' : `Файл «${field.failed.name}» не загрузился: повторите загрузку или уберите его`);
  field.root.scrollIntoView({ block: 'nearest' });
}

export function start() {
  document.addEventListener('submit', guardSubmit, true);
  const run = () => {
    initAll();
    // поля таблиц и окон появляются после загрузки страницы
    new MutationObserver((changes) => {
      changes.forEach(({ addedNodes }) => addedNodes.forEach((node) => { if (node.nodeType === 1) initAll(node); }));
      if (changes.some(({ removedNodes }) => removedNodes.length)) pauseRemoved();
    }).observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
}

/** Что доступно странице */
export const api = {
  init: initAll,
  /** Поле по корневому элементу: isBusy, failed, items, addFiles(), addUrl(), remove() */
  get: (root) => fields.get(root) || null,
};
