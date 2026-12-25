import { eq, isShown, makeFile, makeImage, mockServer, mount, mountFake, ok, press, test, until, wait } from '/tests/harness.js';

const items = (count) => Array.from({ length: count }, (_, index) => ({ value: `${index}.webp`, name: `${index}.webp`, url: `/uf/${index}.webp`, own: true, size: 1024 * 1024 }));

test('после пяти строк список сворачивается', () => {
  const { $, $$ } = mountFake({ max: 10, items: items(7) });
  const shown = () => $$('.su-file').filter(isShown).length;
  eq(shown(), 5);
  eq($('.su-list__total').textContent, '7 файлов · 7 МБ');
  $('.su-list__more').click();
  eq(shown(), 7);
  eq($('.su-list__more').textContent, 'Скрыть');
  eq(isShown(mountFake({ max: 10, items: items(5) }).$('.su-list__more')), false);
});

test('порядок меняется стрелками, фокус остаётся, обложка — первая', () => {
  const { input, $$ } = mountFake({ max: 10, items: items(3) });
  const handle = $$('.su-file__handle')[2];
  handle.focus();
  press(handle, 'ArrowUp');
  press(handle, 'ArrowUp');
  press(handle, 'ArrowUp');
  eq(JSON.parse(input.value), ['2.webp', '0.webp', '1.webp']);
  eq(document.activeElement, handle);
  eq($$('.su-file').map((row) => isShown(row.querySelector('.su-badge_accent'))), [true, false, false]);
});

test('порядок меняется перетаскиванием за ручку', () => {
  const { input, $$ } = mountFake({ max: 10, items: items(3) });
  const [first, , last] = $$('.su-file');
  const handle = first.querySelector('.su-file__handle');
  handle.setPointerCapture = () => {};
  handle.hasPointerCapture = () => true;
  const send = (name, y) => handle.dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, clientY: y, pointerId: 1, button: 0 }));
  const y = last.getBoundingClientRect().bottom;
  send('pointerdown', first.getBoundingClientRect().top);
  send('pointermove', y);
  send('pointermove', y);
  send('pointerup', y);
  eq(JSON.parse(input.value), ['1.webp', '2.webp', '0.webp']);
});

test('после удаления фокус переходит на соседнюю строку', () => {
  const { $$ } = mountFake({ max: 10, items: items(3) });
  $$('.su-file__remove')[1].focus();
  $$('.su-file__remove')[1].click();
  eq(document.activeElement, $$('.su-file__remove')[1]);
  eq($$('.su-file').length, 2);
});

test('экономия считается по сжатым файлам', async () => {
  mockServer(() => ({ body: { name: 'a.webp', url: '/uf/a.webp', size_before: 2097152, size_after: 1048576 } }));
  const { field, input, $ } = mountFake({ max: 10 });
  field.addFiles([makeFile('a.png')]);
  await until(() => input.value);
  eq($('.su-list__summary .su-badge').textContent, 'Экономия 1 МБ · −50%');
});

test('длинное имя и описание не распирают страницу', () => {
  const long = { ...items(1)[0], name: `${'оченьдлинноеимя'.repeat(8)}.jpg`, alt: 'длинное описание '.repeat(20) };
  const { root } = mountFake({ max: 10, items: [long] });
  const box = document.createElement('div');
  box.style.cssText = 'display: grid; width: 343px';
  root.replaceWith(box);
  box.append(root);
  ok(root.scrollWidth <= 343 && root.offsetWidth <= 343, `ширина ${root.offsetWidth}, содержимое ${root.scrollWidth}`);
  const table = document.createElement('table');
  table.style.width = '343px';
  box.replaceWith(table);
  table.insertRow().insertCell().append(root);
  ok(table.offsetWidth <= 343, `таблица ${table.offsetWidth}`);
});
