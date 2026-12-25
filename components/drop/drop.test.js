import { eq, isShown, makeFile, makeImage, mockServer, mount, mountFake, ok, press, test, until, wait } from '/tests/harness.js';

function drag(target, name, files = []) {
  const data = new DataTransfer();
  files.forEach((file) => data.items.add(file));
  const event = new DragEvent(name, { bubbles: true, cancelable: true, dataTransfer: data });
  target.dispatchEvent(event);
  return event;
}

test('файл можно бросить в любое место поля', async () => {
  const log = mockServer(() => ({ body: { name: 'a.webp', url: '/uf/a.webp' } }));
  const { root, input, $ } = mountFake();
  const file = makeFile('a.png');
  drag($('.su-info'), 'dragenter', [file]);
  ok(root.classList.contains('is-over'));
  ok(drag($('.su-info'), 'dragover', [file]).defaultPrevented);
  drag($('.su-info'), 'dragleave', [file]);
  ok(!root.classList.contains('is-over'));
  drag($('.su-toggle'), 'drop', [file]);
  await until(() => input.value === 'a.webp');
  eq(log.length, 1);
});

test('перетаскивание текста поле не трогает', () => {
  const { root, $ } = mountFake();
  const data = new DataTransfer();
  data.setData('text/plain', 'текст');
  const event = new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: data });
  $('.su-info').dispatchEvent(event);
  ok(!event.defaultPrevented && !root.classList.contains('is-over'));
});

test('нажатие на зону открывает выбор один раз, «Из библиотеки» — окно', async () => {
  mockServer(() => ({ body: { path: '', folders: [], files: [], more: false } }));
  const { $ } = mountFake();
  let clicks = 0;
  $('input[type="file"]').addEventListener('click', (event) => { event.preventDefault(); clicks += 1; });
  $('.su-drop').click();
  $('.su-drop .su-link').click();
  eq(clicks, 2);
  $('.su-drop__text > .su-link').click();
  eq(clicks, 2);
  ok($('dialog[open]'));
});

test('файл, брошенный на открытое окно, в поле не попадает', () => {
  const { root, field, $ } = mountFake({ max: 3, items: [{ value: 'a.webp', name: 'a.webp', url: '/dist/icons/close.svg', own: true }] });
  $('.su-file__name').click();
  const data = new DataTransfer();
  data.items.add(makeFile('b.png'));
  const event = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data });
  $('.su-preview__stage').dispatchEvent(event);
  ok(event.defaultPrevented, 'страница не должна открыть файл');
  eq(field.items.length, 1);
  ok(!root.classList.contains('is-over'));
});
