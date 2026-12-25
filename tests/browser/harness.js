// Тесты интерфейса без зависимостей: страница run.html, запуск — php bin/test.php

import { initField, start } from '/resources/js/index.js';

start();

const tests = [];

export function test(name, run) { tests.push({ name, run }); }

export function ok(value, message = 'условие не выполнено') {
  if (!value) throw new Error(message);
}

export function eq(actual, expected, message = '') {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== b) throw new Error(`${message ? `${message}: ` : ''}ожидалось ${b}, получено ${a}`);
}

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function until(check, message = 'не дождались', limit = 15000) {
  const start = Date.now();
  while (Date.now() - start < limit) {
    const value = check();
    if (value) return value;
    await wait(20);
  }
  throw new Error(message);
}

const stand = document.getElementById('stand');

/** Поле с настоящего сервера: { root, field, input, $ , $$ } */
export async function mount(params = {}, options = {}) {
  const query = new URLSearchParams({ ...params, options: JSON.stringify(options) });
  const html = await (await fetch(`/render?${query}`)).text();
  const box = document.createElement('div');
  box.innerHTML = html;
  stand.append(box);
  return wrap(box.firstElementChild);
}

/** Поле с настройками теста, без сервера: вместе с mockServer() */
export function mountFake(config = {}) {
  const root = document.createElement('div');
  root.className = 'sf-uploader';
  root.dataset.uploader = JSON.stringify({
    endpoint: '/fake', token: 't', title: '', text: '', valueFormat: 'name', compress: true, readonly: false, field: 'signed', kind: 'image', max: 1,
    items: [], maxImage: 1e6, maxFile: 1e6, maxVideo: 1e7, partSize: 100, extensions: ['jpg', 'png', 'webp', 'mp4', 'mov', 'pdf'], videoExtensions: ['mp4', 'mov'],
    formats: ['webp', 'avif', 'jpg', 'png'], library: true, libraryDelete: false, remote: true, alt: true, canCompress: true, ...config,
  });
  root.innerHTML = '<input type="hidden" name="photo">';
  stand.append(root);
  return wrap(root);
}

function wrap(root) {
  const field = initField(root);
  return { root, field, input: root.querySelector('input[type="hidden"]'), $: (selector) => root.querySelector(selector), $$: (selector) => [...root.querySelectorAll(selector)] };
}

const RealRequest = window.XMLHttpRequest;

/** handler(data) возвращает {status, body} или обещание; 'offline' — обрыв связи. Возвращает журнал запросов */
export function mockServer(handler) {
  const log = [];
  window.XMLHttpRequest = class {
    #on = {};
    upload = { addEventListener: (name, run) => { this.#on[`upload-${name}`] = run; } };
    open() {}
    setRequestHeader() {}
    addEventListener(name, run) { this.#on[name] = run; }
    abort() {
      if (this.over) return;
      this.over = true;
      this.#on.abort();
    }
    async send(form) {
      const data = Object.fromEntries(form);
      log.push(data);
      const answer = await handler(data, log.length);
      if (this.over) return;
      if (data.file && this.#on['upload-progress']) this.#on['upload-progress']({ loaded: data.file.size });
      this.over = true;
      if (answer === 'offline') {
        this.#on.error();
        return;
      }
      this.status = answer.status || 200;
      this.responseText = typeof answer.body === 'string' ? answer.body : JSON.stringify({ success: this.status === 200, ...answer.body });
      this.#on.load();
    }
  };
  return log;
}

export function makeFile(name, size = 10, type = '') {
  return new File([new Uint8Array(size)], name, { type });
}

export function makeImage(name, width = 60, height = 40, color = '#36a') {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = color;
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width / 2, height / 2);
  const type = name.endsWith('jpg') ? 'image/jpeg' : 'image/png';
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(new File([blob], name, { type })), type));
}

export function press(node, key) {
  node.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

export const isShown = (node) => Boolean(node) && node.getClientRects().length > 0;

export async function run(only) {
  const results = [];
  for (const item of tests.filter(({ name }) => !only || name.toLowerCase().includes(only.toLowerCase()))) {
    localStorage.clear();
    try {
      await item.run();
      results.push({ name: item.name, error: '' });
    } catch (error) {
      results.push({ name: item.name, error: error.message || String(error) });
    }
    window.XMLHttpRequest = RealRequest;
    document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
    stand.replaceChildren();
  }
  return results;
}
