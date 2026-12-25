import { eq, isShown, makeFile, makeImage, mockServer, mount, mountFake, ok, press, test, until, wait } from '/tests/harness.js';

const open = async (params) => {
  const page = await mount(params);
  page.$('.su-actions button').click();
  await until(() => page.$('.su-pick'));
  return page;
};
const names = (page) => page.$$('.su-pick__name').map((node) => node.textContent);
const button = (page, text) => page.$$('dialog button').find((node) => node.textContent === text);

test('папки, путь и выбор из разных папок', async () => {
  const page = await open({ max: 5 });
  eq(page.$('.su-folder').textContent, 'Папка2 файла');
  ok(button(page, 'Выбрать').disabled);
  page.$$('.su-pick__input')[0].click();
  page.$('.su-folder button').click();
  await until(() => names(page).includes('один.jpg'));
  eq(names(page), ['два.jpg', 'один.jpg']);
  page.$$('.su-pick__input')[1].click();
  eq(page.$('.su-picker__count').textContent, 'Выбрано: 2');
  button(page, 'Выбрать').click();
  await until(() => !page.$('dialog'));
  await until(() => page.input.value && JSON.parse(page.input.value).length === 2);
  eq(page.$$('.su-file__name').map((node) => node.textContent), ['корень.jpg', 'один.jpg']);
});

test('поиск идёт по вложенным папкам, Enter не отправляет форму', async () => {
  const page = await open({ max: 5 });
  const search = page.$('dialog input[type="search"]');
  search.value = 'ГЛУБ';
  search.dispatchEvent(new Event('input'));
  await until(() => names(page)[0] === 'глубоко.jpg');
  const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  search.dispatchEvent(event);
  ok(event.defaultPrevented);
  search.value = 'такого нет';
  search.dispatchEvent(new Event('input'));
  await until(() => page.$('.su-picker__status').textContent === 'Ничего не найдено');
});

test('в поле на одну картинку выбирается одна', async () => {
  const page = await open({});
  const inputs = page.$$('.su-pick__input');
  inputs[0].click();
  inputs[1].click();
  eq(inputs.map((input) => input.checked), [false, true]);
  eq(page.$('.su-picker__count').textContent, 'Выбрано: 1');
});

test('больше свободного места выбрать нельзя', async () => {
  const page = await open({ max: 2 });
  page.$('.su-folder button').click();
  await until(() => names(page).includes('один.jpg'));
  page.$$('.su-pick__input').forEach((input) => input.click());
  page.$('.su-crumbs button').click();
  await until(() => names(page).includes('корень.jpg'));
  ok(page.$$('.su-pick__input').every((input) => input.disabled));
});

test('удаление спрашивает и не трогает используемый файл', async () => {
  const page = await open({ max: 5 });
  const row = (name) => page.$$('.su-pick').find((node) => node.textContent.includes(name));
  row('нужный').querySelector('.su-file__remove').click();
  const ask = row('нужный').querySelector('.su-pick__ask');
  eq(document.activeElement.textContent, 'Отмена');
  [...ask.querySelectorAll('button')][0].click();
  await until(() => ask.textContent.includes('используется'));

  row('корень').querySelector('.su-file__remove').click();
  [...row('корень').querySelectorAll('.su-pick__ask button')][0].click();
  await until(() => !row('корень'), 'файл не удалился');
  ok(row('нужный'));
});

test('файл из библиотеки в поле файлов', async () => {
  const page = await open({ kind: 'file' });
  ok(names(page).includes('текст.txt'));
  page.$$('.su-pick__input')[names(page).indexOf('текст.txt')].click();
  button(page, 'Выбрать').click();
  await until(() => page.input.value.endsWith('.txt'));
});

test('пустая папка предлагает загрузить, ошибка — повторить', async () => {
  let mode = 'empty';
  mockServer(() => (mode === 'empty' ? { body: { path: '', folders: [], files: [], more: false } } : 'offline'));
  const page = mountFake({ max: 3 });
  page.$('.su-actions button').click();
  await until(() => page.$('.su-picker__status').textContent === 'В папке нет файлов');
  let clicks = 0;
  page.$('input[type="file"]').addEventListener('click', (event) => { event.preventDefault(); clicks += 1; });
  button(page, 'Загрузить файлы').click();
  eq(clicks, 1);
  mode = 'offline';
  page.$('.su-actions button').click();
  await until(() => page.$('.su-picker__status').textContent === 'Нет связи с сервером');
  mode = 'empty';
  button(page, 'Повторить').click();
  await until(() => page.$('.su-picker__status').textContent === 'В папке нет файлов');
});
