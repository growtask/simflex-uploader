# Поле на странице

```php
echo $uploader->form->render(new Field(Field::IMAGE, 'news/', max: 1), 'photo', $value, ['endpoint' => '/upload', 'token' => $csrf]);
```

`Field` подписывается: вид (`IMAGE`, `FILE`), папку, ссылку и `max` в браузере не изменить.

| Настройка | По умолчанию | Что делает |
|---|---|---|
| `endpoint` | — | адрес, на котором вызывается `$uploader->respond()` |
| `token` | — | CSRF-токен для заголовка `X-CSRF-Token` |
| `title`, `text` | пусто | заголовок и пояснение |
| `valueFormat` | `name` | что писать в значение: `name` — имя, `url` — адрес |
| `compress` | `true` | сжимать, пока пользователь не выбрал сам; если сменить настройку, прежний выбор не действует |
| `readonly` | `false` | только просмотр |
| `theme` | пусто | `light` или `dark`; без настройки — по `data-theme` страницы |

**Значение** — скрытое поле формы. При `max: 1` это имя или адрес, иначе список в JSON: `["a.webp","b.webp"]`. Пустое поле — пустая строка.
Прежнее значение на один файл понимает и поле на несколько.

Поля, которые появились на странице позже, запускаются сами.

## События и скрипт

События всплывают от корня `.sf-uploader`: `uploader:change` (`detail.value`), `uploader:error` (`detail.message`). Скрытое поле получает
обычные `input` и `change`.

```js
const field = SimflexUploader.get(document.querySelector('.sf-uploader'));
field.isBusy;            // идёт загрузка: если форма отправляется скриптом, проверьте сами
field.failed;            // файл, который не загрузился, или null: проверьте так же
field.addFiles(files);
```

## Оформление

Шрифт — `--su-font`, по умолчанию Inter: пакет его не подключает, без него на странице будет системный. Цвета — переменные `--su-*` из `resources/css/tokens.css`; если на странице есть переменные Simflex `--color-*`, берутся они.
