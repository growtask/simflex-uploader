import { eq, isShown, makeFile, makeImage, mockServer, mount, mountFake, ok, press, test, until, wait } from '/tests/harness.js';
import { initAll } from '/resources/js/index.js';
import { videoTiming } from '/resources/js/field.js';
import { chunkTiming } from '/resources/js/chunks.js';

const answer = (name, more = {}) => ({ body: { name, url: `/uf/${name}`, preview: `/uf/${name}`, size_before: 100, size_after: 40, format: 'webp', width: 10, height: 10, ...more } });

test('картинка загружается на настоящий сервер и попадает в значение', async () => {
  const { field, input, $ } = await mount();
  field.addFiles([await makeImage('фото.png', 600, 400)]);
  await until(() => input.value);
  ok(/^[0-9a-f]{20}\.webp$/.test(input.value), input.value);
  ok(isShown($('.su-tile')));
  eq(field.items[0].width, 600);
  await until(() => $('.su-tile__image').naturalWidth === 600, 'картинка не открылась');
});

test('новая картинка заменяет прежнюю только после загрузки', async () => {
  mockServer(async () => { await wait(50); return answer('new.webp'); });
  const { field, input, $ } = mountFake({ items: [{ value: 'old.webp', name: 'old.webp', url: '/uf/old.webp', own: true }] });
  input.value = 'old.webp';
  field.addFiles([makeFile('a.png')]);
  eq(input.value, 'old.webp');
  eq(field.items.length, 1);
  await until(() => input.value === 'new.webp');
  ok($('.su-progress').hidden);
});

test('отмена загрузки возвращает прежнюю картинку', async () => {
  mockServer(() => new Promise(() => {}));
  const { field, input, $ } = mountFake({ items: [{ value: 'old.webp', name: 'old.webp', url: '/uf/old.webp', own: true }] });
  input.value = 'old.webp';
  field.addFiles([makeFile('a.png')]);
  ok(!$('.su-progress').hidden);
  $('.su-progress button').click();
  eq(field.items.map((item) => item.value), ['old.webp']);
  eq(input.value, 'old.webp');
  ok($('.su-progress').hidden);
});

test('две замены подряд: прежняя картинка не теряется', async () => {
  mockServer(() => new Promise(() => {}));
  const { field } = mountFake({ items: [{ value: 'old.webp', name: 'old.webp', url: '/uf/old.webp', own: true }] });
  field.addFiles([makeFile('a.png')]);
  field.addFiles([makeFile('b.png')]);
  field.cancelAll();
  eq(field.items.map((item) => item.value), ['old.webp']);
});

test('несколько файлов: значение — список в JSON, лишние не принимаются', async () => {
  let number = 0;
  mockServer(() => { number += 1; return answer(`${number}.webp`); });
  const { root, field, input, $ } = mountFake({ max: 3 });
  const errors = [];
  root.addEventListener('uploader:error', (event) => errors.push(event.detail.message));
  field.addFiles(['a.png', 'b.png', 'c.png', 'd.png'].map((name) => makeFile(name)));
  await until(() => input.value && JSON.parse(input.value).length === 3);
  eq(JSON.parse(input.value), ['1.webp', '2.webp', '3.webp']);
  eq(errors, ['Можно загрузить не больше 3']);
  ok($('.su-info').classList.contains('is-error'));
  field.items.slice().forEach((item) => field.remove(item));
  eq(input.value, '');
});

test('valueFormat url: в значении адрес', async () => {
  mockServer(() => answer('a.webp'));
  const { field, input } = mountFake({ valueFormat: 'url' });
  field.addFiles([makeFile('a.png')]);
  await until(() => input.value);
  eq(input.value, '/uf/a.webp');
});

test('неподходящие файлы не отправляются', () => {
  const log = mockServer(() => answer('a.webp'));
  const { field, $ } = mountFake({ extensions: ['png'], maxImage: 100, max: 5 });
  for (const [file, text] of [[makeFile('a.php'), 'JPG'], [makeFile('a.png', 200), 'больше'], [makeFile('a.png', 0), 'пустой']]) {
    field.addFiles([file]);
    ok($('.su-info__text').textContent.includes(text), $('.su-info__text').textContent);
  }
  eq(log.length, 0);
  eq(field.items.length, 0);
});

test('файл частями: сбой связи повторяется, ошибка сервера 4xx — нет', async () => {
  chunkTiming.delay = 1;
  const log = mockServer((data, number) => (number === 2 ? 'offline' : { body: { done: data.chunk_index === '2', name: 'v.mp4', url: '/uf/v.mp4', size: 250 } }));
  const { field, input } = mountFake({ kind: 'file' });
  field.addFiles([makeFile('v.mp4', 250)]);
  await until(() => input.value === 'v.mp4');
  eq(log.map((data) => data.chunk_index), ['0', '1', '1', '2']);
  eq(log.map((data) => data.file.size), [100, 100, 100, 50]);

  const bad = mockServer((data) => (data.action === 'cancel' ? { body: {} } : { status: 422, body: { msg: 'Нет' } }));
  field.addFiles([makeFile('w.mp4', 250)]);
  await until(() => field.items[0].state === 'error');
  await until(() => bad.length === 2);
  eq(bad.map((data) => data.action), ['chunk', 'cancel']);
  eq(input.value, 'v.mp4', 'прежний файл остаётся');
});

test('файл частями на настоящий сервер', async () => {
  const { field, input } = await mount({ kind: 'file' });
  field.config.partSize = 2 * 1024 * 1024;
  field.addFiles([makeFile('документ.pdf', 5 * 1024 * 1024)]);
  await until(() => input.value, 'файл не загрузился');
  const blob = await (await fetch(field.items[0].url)).blob();
  eq(blob.size, 5 * 1024 * 1024);
});

test('видео: опрос меняет имя .mov на .mp4', async () => {
  videoTiming.interval = 5;
  let polls = 0;
  mockServer((data) => {
    if (data.action === 'chunk') return { body: { done: true, name: 'v.mov', url: '/uf/v.mov', size: 90, job: 7 } };
    polls += 1;
    return { body: polls < 3 ? { status: 'processing', name: 'v.mov' } : { status: 'done', name: 'v.mp4', url: '/uf/v.mp4', size_before: 90, size_after: 30, poster: '/dist/icons/close.svg' } };
  });
  const { field, input, $ } = mountFake({ kind: 'file' });
  field.addFiles([makeFile('v.mov', 90)]);
  await until(() => input.value === 'v.mov');
  ok(!field.isBusy, 'форму можно отправить, пока видео сжимается');
  await until(() => input.value === 'v.mp4');
  eq($('.su-file__status').textContent, 'Видео сжато');
  eq(field.items[0].size, 30);
  eq($('.su-thumb__image').getAttribute('src'), '/dist/icons/close.svg', 'обложка видео');
  ok(isShown($('.su-thumb__image')));
});

test('форма не отправляется, пока идёт загрузка', async () => {
  let finish;
  mockServer(() => new Promise((resolve) => { finish = () => resolve(answer('a.webp')); }));
  const { root, field } = mountFake();
  const form = document.createElement('form');
  root.replaceWith(form);
  form.append(root);
  let sent = 0;
  form.addEventListener('submit', (event) => { event.preventDefault(); sent += 1; });
  field.addFiles([makeFile('a.png')]);
  await until(() => finish);
  form.requestSubmit();
  eq(sent, 0);
  finish();
  await until(() => !field.isBusy);
  form.requestSubmit();
  eq(sent, 1);
});

test('ответ не JSON — понятная ошибка и «Повторить»', async () => {
  let isBroken = true;
  mockServer(() => (isBroken ? { status: 500, body: '<b>Fatal</b>' } : answer('a.webp')));
  const { field, input, $ } = mountFake();
  field.addFiles([makeFile('a.png')]);
  await until(() => field.items[0].state === 'error');
  eq($('.su-file__message[role="alert"]:not([hidden])').textContent, 'Ошибка на сервере');
  isBroken = false;
  $('.su-file__retry').click();
  await until(() => input.value === 'a.webp');
  ok(!isShown($('.su-file__retry')));
});

test('выбор сжатия общий и запоминается', async () => {
  const log = mockServer(() => answer('a.webp'));
  const one = mountFake();
  const two = mountFake();
  one.$('.su-toggle__input').click();
  eq(two.$('.su-toggle__input').checked, false);
  eq(mountFake().field.compress, false);
  two.field.addFiles([makeFile('a.png')]);
  await until(() => log.length);
  eq(log[0].compress, '0');
});

test('только чтение: ничего нельзя изменить', async () => {
  const { field, $, $$ } = mountFake({ readonly: true, max: 5, items: [{ value: 'a.webp', name: 'a.webp', url: '/uf/a.webp', own: true, alt: 'Кот' }] });
  eq($$('.su-place, .su-toggle, .su-format, .su-file__remove, .su-file__handle').length, 0);
  ok(!isShown($('.su-alt__edit')));
  field.addFiles([makeFile('a.png')]);
  eq(field.items.length, 1);
});

test('поле, добавленное позже, и копия поля работают', async () => {
  const { root } = mountFake({ title: 'Фото' });
  const copy = root.cloneNode(true);
  root.after(copy);
  initAll(copy.parentNode);
  eq(copy.querySelectorAll('.su-main').length, 1);
  copy.querySelector('.su-actions button:last-child').click();
  ok(isShown(copy.querySelector('.su-url')));
});

test('имя файла показывается текстом, а не разметкой', async () => {
  const { $ } = mountFake({ kind: 'file', items: [{ value: 'x', name: '<img src=x onerror=alert(1)>.pdf', url: '/uf/x', own: true }] });
  eq($('.su-file__name').children.length, 0);
  ok($('.su-file__name').textContent.startsWith('<img'));
});

test('форма не отправляется с файлом, который не загрузился', async () => {
  mockServer(() => ({ status: 422, body: { msg: 'Нет' } }));
  const { root, field, $ } = mountFake({ max: 3 });
  const form = document.createElement('form');
  root.replaceWith(form);
  form.append(root);
  let sent = 0;
  form.addEventListener('submit', (event) => { event.preventDefault(); sent += 1; });
  field.addFiles([makeFile('a.png')]);
  await until(() => field.failed);
  form.requestSubmit();
  eq(sent, 0);
  ok($('.su-info__text').textContent.includes('a.png'));
  ok($('.su-info .su-icon_alert'), 'значок ошибки');
  field.remove(field.items[0]);
  form.requestSubmit();
  eq(sent, 1);
});

test('«Повторить» продолжает большой файл с непринятой части', async () => {
  chunkTiming.delay = 1;
  let isDown = true;
  const log = mockServer((data) => (data.chunk_index === '2' && isDown ? 'offline' : { body: { done: data.chunk_index === '3', name: 'a.pdf', url: '/uf/a.pdf', size: 400 } }));
  const { field, input } = mountFake({ kind: 'file' });
  field.addFiles([makeFile('a.pdf', 400)]);
  await until(() => field.failed);
  isDown = false;
  field.retry(field.items[0]);
  await until(() => input.value === 'a.pdf');
  eq(log.map((data) => data.chunk_index || data.action), ['0', '1', '2', '2', '2', '2', '3']);
  eq(new Set(log.map((data) => data.upload_id)).size, 1);
});

test('части пропали на сервере — загрузка идёт заново; убранный файл удаляет свои части', async () => {
  chunkTiming.delay = 1;
  let isDown = true;
  const got = {};
  const log = mockServer((data) => {
    if (data.action === 'cancel') return { body: {} };
    if (data.chunk_index === '1' && isDown) return 'offline';
    (got[data.upload_id] ||= new Set()).add(data.chunk_index);
    return { body: { done: got[data.upload_id].size === 3, name: 'a.pdf', url: '/uf/a.pdf', size: 300 } };
  });
  const { field, input } = mountFake({ kind: 'file' });
  field.addFiles([makeFile('a.pdf', 300)]);
  await until(() => field.failed);
  Object.values(got)[0].clear();
  isDown = false;
  field.retry(field.items[0]);
  await until(() => input.value === 'a.pdf');

  isDown = true;
  field.addFiles([makeFile('b.pdf', 300)]);
  await until(() => field.failed);
  const id = log.at(-1).upload_id;
  field.remove(field.items[0]);
  await until(() => log.at(-1).action === 'cancel');
  eq(log.at(-1).upload_id, id);
  eq(input.value, 'a.pdf');
});

test('после перезагрузки страницы видно, что видео ещё сжимается', async () => {
  videoTiming.interval = 5;
  let isDone = false;
  mockServer(() => ({ body: isDone ? { status: 'done', name: 'v.mp4', url: '/uf/v.mp4', size_before: 90, size_after: 30 } : { status: 'processing', name: 'v.mp4' } }));
  const { field, $ } = mountFake({ kind: 'file', items: [{ value: 'v.mp4', name: 'v.mp4', url: '/uf/v.mp4', own: true, size: 90, job: 3 }] });
  eq($('.su-file__status').textContent, 'Сжатие…');
  ok(!field.isBusy, 'форму можно отправить');
  isDone = true;
  await until(() => $('.su-file__status').textContent === 'Видео сжато');
});

test('видео не в MP4 без сжатия: сообщение не обещает лишнего', async () => {
  mockServer(() => ({ body: { done: true, name: 'v.mov', url: '/uf/v.mov', size: 90, job: null, skipped: true } }));
  const { input, field, $ } = mountFake({ kind: 'file' });
  field.addFiles([makeFile('v.mov', 90)]);
  await until(() => input.value);
  await until(() => $('.su-file__status').textContent.includes('только видео MP4'));
});

test('выбор сжатия не действует, если сервер сменил настройку', () => {
  mountFake({ compress: true }).$('.su-toggle__input').click();
  eq(mountFake({ compress: true }).field.compress, false);
  localStorage.setItem('simflex-uploader-compress-on', '1');
  eq(mountFake({ compress: false }).field.compress, false);
});

test('кнопка «Выбрать файл» во время загрузки показывает ход и не нажимается', async () => {
  let finish;
  mockServer(() => new Promise((resolve) => { finish = () => resolve(answer('a.webp')); }));
  const { field, $ } = mountFake();
  field.addFiles([makeFile('a.png')]);
  await until(() => finish);
  eq($('.su-choose').textContent, 'Загрузка');
  eq($('.su-choose').getAttribute('aria-disabled'), 'true');
  finish();
  await until(() => $('.su-choose').textContent === 'Выбрать файл');
});
