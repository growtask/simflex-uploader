import { eq, isShown, makeFile, makeImage, mockServer, mount, mountFake, ok, press, test, until, wait } from '/tests/harness.js';

const button = (page, text) => page.$$('dialog button').find((node) => node.textContent === text || node.getAttribute('aria-label') === text);
const item = (name, more = {}) => ({ value: name, name, url: '/dist/icons/close.svg', own: true, size: 2048, width: 20, height: 10, alt: '', ...more });

test('листание, масштаб и закрытие с возвратом фокуса', async () => {
  const page = mountFake({ max: 3, items: [item('a.webp'), item('b.webp', { alt: 'Кот' })] });
  const name = page.$('.su-file__name');
  name.focus();
  name.click();
  eq(page.$('.su-preview__name').textContent, 'a.webp');
  eq(page.$$('.su-preview__info .su-badge').filter(isShown).map((node) => node.textContent), ['2 КБ', '20 × 10']);
  press(page.$('dialog'), 'ArrowRight');
  eq(page.$('.su-preview__name').textContent, 'b.webp');
  eq(page.$('.su-preview__alt input').value, 'Кот');
  press(page.$('.su-preview__alt input'), 'ArrowRight');
  eq(page.$('.su-preview__name').textContent, 'b.webp', 'стрелки в поле не листают');
  ok(button(page, 'Уменьшить').disabled);
  button(page, 'Увеличить').click();
  ok(page.$('.su-preview__image').style.transform.includes('scale(1.5)'));
  button(page, 'Закрыть').click();
  await until(() => !page.$('dialog'));
  eq(document.activeElement, name);
  ok(!document.documentElement.classList.contains('su-locked'));
});

test('сжатие и описание на настоящем сервере', async () => {
  localStorage.setItem('simflex-uploader-compress-on', '0');
  const page = await mount();
  page.field.addFiles([await makeImage('a.png', 900, 700)]);
  await until(() => page.input.value.endsWith('.png'));
  page.$('.su-tile__open').click();
  page.$('.su-preview__alt input').value = 'Описание';
  button(page, 'Сохранить').click();
  await until(() => page.$('.su-preview__note').textContent === 'Сохранено');
  button(page, 'Сжать').click();
  await until(() => page.input.value.endsWith('.webp'), 'не сжалось');
  ok(isShown(page.$('.su-preview__info .su-badge_success')));
  eq(page.field.items[0].alt, 'Описание');
  const again = await mount({ value: page.input.value });
  eq(again.field.items[0].alt, 'Описание');
});

test('удаление открывает соседнюю картинку, последней — закрывает окно', async () => {
  const page = mountFake({ max: 3, items: [item('a.webp'), item('b.webp')] });
  page.$('.su-file__name').click();
  button(page, 'Удалить').click();
  eq(page.$('.su-preview__name').textContent, 'b.webp');
  button(page, 'Удалить').click();
  await until(() => !page.$('dialog'));
  eq(page.input.value, '');
});

test('пальцами: листание, масштаб двумя, сдвиг без листания', () => {
  const page = mountFake({ max: 3, items: [item('a.webp'), item('b.webp')] });
  page.$('.su-file__name').click();
  const stage = page.$('.su-preview__stage');
  stage.setPointerCapture = () => {};
  const box = stage.getBoundingClientRect();
  const touch = (type, pointerId, x, y = 100) => stage.dispatchEvent(new PointerEvent(type, { pointerId, pointerType: 'touch', clientX: box.left + x, clientY: box.top + y, bubbles: true, cancelable: true }));
  const name = () => page.$('.su-preview__name').textContent;
  touch('pointerdown', 1, 200);
  touch('pointermove', 1, 100);
  touch('pointerup', 1, 100);
  eq(name(), 'b.webp');
  touch('pointerdown', 1, 100);
  touch('pointerup', 1, 120);
  eq(name(), 'b.webp', 'короткое движение не листает');

  touch('pointerdown', 1, 150);
  touch('pointerdown', 2, 250);
  touch('pointermove', 1, 100);
  touch('pointermove', 2, 300);
  ok(page.$('.su-preview__image').style.transform.includes('scale(2)'), page.$('.su-preview__image').style.transform);
  touch('pointerup', 2, 300);
  touch('pointermove', 1, 250);
  touch('pointerup', 1, 250);
  eq(name(), 'b.webp', 'увеличенная не листается');
  button(page, 'Увеличить').click();
  ok(page.$('.su-preview__image').style.transform.includes('scale(3)'));
});

test('скачивается файл с исходным именем и расширением настоящего файла', () => {
  const page = mountFake({ max: 3, items: [item('фото.png', { stored: 'abc.webp' })] });
  page.$('.su-file__name').click();
  eq(page.$('a[download]').getAttribute('download'), 'фото.webp');
});
