import { eq, isShown, makeFile, makeImage, mockServer, mount, mountFake, ok, press, test, until, wait } from '/tests/harness.js';

test('выбор формата переводит картинки на сервере', async () => {
  const { field, input, $, $$ } = await mount({ max: 3 });
  field.addFiles([await makeImage('a.png'), await makeImage('b.png')]);
  await until(() => input.value && JSON.parse(input.value).length === 2 && !field.isBusy);
  const before = JSON.parse(input.value);
  $('.su-format > button').click();
  eq($$('.su-format__item').map((item) => item.textContent), ['WebP', 'AVIF', 'JPEG', 'PNG'].slice(0, $$('.su-format__item').length));
  $$('.su-format__item').find((item) => item.textContent === 'JPEG').click();
  await until(() => JSON.parse(input.value).every((name) => name.endsWith('.jpg')), 'формат не сменился');
  ok(!JSON.parse(input.value).some((name) => before.includes(name)));
  await until(() => $('.su-format .su-btn__text').textContent === 'Готово');
  await until(() => $('.su-format .su-btn__text').textContent === 'В формат JPEG');
});

test('список форматов: стрелки, Esc, нажатие мимо', () => {
  const { $, $$ } = mountFake();
  const button = $('.su-format > button');
  button.click();
  eq(document.activeElement, $$('.su-format__item')[0]);
  press(document.activeElement, 'ArrowUp');
  eq(document.activeElement, $$('.su-format__item')[3]);
  press(document.activeElement, 'Escape');
  ok(!isShown($('.su-format__menu')));
  eq(document.activeElement, button);
  button.click();
  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  ok(!isShown($('.su-format__menu')));
});

test('ошибка перевода видна, картинка остаётся', async () => {
  mockServer(() => ({ status: 422, body: { msg: 'Анимацию нельзя' } }));
  const { field, input, $, $$ } = mountFake({ items: [{ value: 'a.gif', name: 'a.gif', url: '/uf/a.gif', own: true }] });
  input.value = 'a.gif';
  $('.su-format > button').click();
  $$('.su-format__item')[0].click();
  await until(() => $('.su-info__text').textContent === 'Анимацию нельзя');
  eq(input.value, 'a.gif');
  eq(field.items[0].state, 'ready');
});

test('кнопка не обещает WebP, когда формат решает сама картинка', () => {
  const { $, $$ } = mountFake();
  const text = () => $('.su-format .su-btn__text').textContent;
  eq(text(), 'В формат WebP');
  $('.su-toggle__input').click();
  eq(text(), 'Выбрать формат');
  $('.su-format > button').click();
  eq($$('.su-format__item.is-active').length, 0);
});

test('ход и итог перевода видны цветом кнопки', async () => {
  let finish;
  mockServer(() => new Promise((resolve) => { finish = () => resolve({ body: { name: 'b.webp', url: '/uf/b.webp' } }); }));
  const { $, $$ } = mountFake({ items: [{ value: 'a.jpg', name: 'a.jpg', url: '/uf/a.jpg', own: true }] });
  const button = $('.su-format > button');
  // в фоновой вкладке плавная смена цвета не идёт
  button.style.transition = 'none';
  button.click();
  $$('.su-format__item')[0].click();
  await until(() => finish);
  await until(() => getComputedStyle(button).backgroundColor === 'rgb(210, 226, 247)', 'цвет хода');
  finish();
  await until(() => getComputedStyle(button).backgroundColor === 'rgb(195, 229, 195)', 'цвет итога');
  eq(button.textContent, 'Готово');
});
