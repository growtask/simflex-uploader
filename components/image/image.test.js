import { eq, isShown, makeFile, makeImage, mockServer, mount, mountFake, ok, press, test, until, wait } from '/tests/harness.js';

test('описание сохраняется на сервере и остаётся после перезагрузки', async () => {
  const { field, input, $ } = await mount({ max: 3 });
  field.addFiles([await makeImage('a.png')]);
  await until(() => input.value);
  ok(isShown($('.su-badge_error')), 'нет отметки «Нет описания»');
  $('.su-alt__edit').click();
  const alt = $('.su-alt input');
  eq(document.activeElement, alt);
  alt.value = '  Красный диван  ';
  press(alt, 'Enter');
  await until(() => field.items[0].alt);
  eq($('.su-alt__text').textContent, 'Красный диван');
  await until(() => document.activeElement === $('.su-alt__edit'));

  $('.su-alt__edit').click();
  alt.value = 'другое';
  press(alt, 'Escape');
  eq($('.su-alt__text').textContent, 'Красный диван');

  const again = await mount({ max: 3, value: input.value });
  eq(again.$('.su-alt__text').textContent, 'Красный диван');
  ok(again.field.items[0].width === 60);
});

test('плитка: отметки, открытие просмотра и удаление', () => {
  const { input, $ } = mountFake({ items: [{ value: 'a.webp', name: 'a.webp', url: '/dist/icons/close.svg', own: true, alt: '' }] });
  input.value = 'a.webp';
  ok(isShown($('.su-tile .su-badge_error')));
  $('.su-tile__open').click();
  ok($('dialog[open]'));
  $('dialog').close();
  $('.su-tile__remove').click();
  eq(input.value, '');
  ok(!isShown($('.su-tile')));
});

test('картинка из другой папки показывается, но не правится', () => {
  const { $ } = mountFake({ max: 2, items: [{ value: '/old/a.jpg', name: 'a.jpg', url: '/old/a.jpg', own: false }] });
  ok(isShown($('.su-file__name')));
  ok(!isShown($('.su-alt')));
});

test('картинка не открылась: плитка остаётся со значком, её можно удалить', async () => {
  const { input, $ } = mountFake({ items: [{ value: 'a.webp', name: 'a.webp', url: '/uf/нет.webp', own: true }] });
  input.value = 'a.webp';
  await until(() => isShown($('.su-tile .su-icon_notepad-text')));
  ok(isShown($('.su-tile')));
  ok(!isShown($('.su-tile__image')));
  $('.su-tile__remove').click();
  eq(input.value, '');
});
