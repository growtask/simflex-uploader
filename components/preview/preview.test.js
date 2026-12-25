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
  localStorage.setItem('simflex-uploader-compress', '0');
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
