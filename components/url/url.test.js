import { eq, isShown, makeFile, makeImage, mockServer, mount, mountFake, ok, press, test, until, wait } from '/tests/harness.js';

test('ссылка: ошибка, Enter добавляет, Esc закрывает и возвращает фокус', async () => {
  const log = mockServer(() => ({ body: { name: 'a.webp', url: '/uf/a.webp' } }));
  const { input, $, $$ } = mountFake();
  const button = $$('.su-actions button')[1];
  button.click();
  const field = $('.su-url input');
  eq(document.activeElement, field);
  for (const bad of ['', 'картинка', 'javascript:alert(1)', 'ftp://a.ru/a.png']) {
    field.value = bad;
    press(field, 'Enter');
    eq($('.su-url__error').textContent, 'Введите корректную ссылку', bad);
  }
  eq(log.length, 0);
  press(field, 'Escape');
  ok(!isShown($('.su-url')));
  eq(document.activeElement, button);
  button.click();
  field.value = 'https://example.com/%D0%BA%D0%BE%D1%82.png?x=1';
  press(field, 'Enter');
  eq(log[0].url, field.value || 'https://example.com/%D0%BA%D0%BE%D1%82.png?x=1');
  eq($('.su-file__name').textContent, 'кот.png');
  await until(() => input.value === 'a.webp');
});

test('внутренний адрес сервер отклоняет', async () => {
  const { field } = await mount();
  field.addUrl('http://127.0.0.1/a.png');
  await until(() => field.items[0] && field.items[0].state === 'error');
  ok(field.items[0].message.length > 0);
});
