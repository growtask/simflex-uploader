# Серверная часть

PHP 8.2+, `ext-gd` с WebP, `ext-mbstring`. Для картинок по ссылке — `ext-curl`, для видео — `ffmpeg` и `proc_open`.

## Подключение

```php
use Simflex\Uploader\{Field, Settings, Uploader};
use Simflex\Uploader\Storage\{JsonAltStore, JsonJobStore};
use Simflex\Uploader\Video\{Compressor, Queue};

$settings = new Settings(
    imagesDir: __DIR__ . '/public/uf/images',
    filesDir: __DIR__ . '/public/uf/files',
    tmpDir: __DIR__ . '/var/uploader',       // недоступна из браузера
    secret: getenv('UPLOADER_SECRET'),       // случайная строка от 16 символов
    libraryDir: __DIR__ . '/public/uf',
);
$queue = new Queue($settings, new JsonJobStore(__DIR__ . '/var/uploader/jobs.json'), new Compressor($settings), $references, $logger);
$uploader = new Uploader($settings, $access, $queue, new JsonAltStore(__DIR__ . '/var/uploader/alt.json'), $logger);

$field = $uploader->sign(new Field(Field::IMAGE, 'news/'));  // при выводе формы
$uploader->respond();                                        // на адресе загрузки
```

Сайт реализует интерфейсы из `src/Contract`:

| Интерфейс | Зачем | Обязателен |
|---|---|---|
| `Access` | вошёл ли пользователь, верен ли CSRF-токен, ключ пользователя | да |
| `Logger` | журнал ошибок | нет |
| `References` | поправить имя видео в записях после `.mov` → `.mp4`; без него сжимается только MP4 | нет |
| `Usage` | используется ли файл библиотеки; без него удалять из неё нельзя | нет |
| `JobStore`, `AltStore`, `NameStore` | хранить задачи, alt и исходные имена в своей базе вместо JSON-файлов | нет |

Исходные имена файлов без `NameStore` лежат в `tmpDir/names.json`: не очищайте его вместе с временными файлами, иначе в поле появятся имена с диска.

`respond()` закрывает сессию PHP после проверки доступа и токена: пишите в неё до этого вызова.

Все настройки и значения по умолчанию — в конструкторе `Settings`. Неизвестный ключ — ошибка.

## Запросы

`POST`, токен — в заголовке `X-CSRF-Token` или поле `token`. Файл — в поле `file`.

| `action` | Поля | Ответ |
|---|---|---|
| `image` | `field`, `compress` (`1`), `format`, `file`, `url` или `library` | `name`, `url`, `preview`, `original`, `format`, `width`, `height`, `size_before`, `size_after`, `saved_percent` |
| `convert` | `field`, `name`, `compress` и (или) `format` | то же, что у `image`, без `original` |
| `alt` | `field`, `name`, `alt` | `alt` |
| `file` | `field`, `compress`, `library` — копия файла из библиотеки | то же, что после последней части |
| `library` | `field`, `path`, `query`, `offset` | `path`, `folders`, `files` (по 100), `more` |
| `library-delete` | `field`, `path` | |
| `chunk` | `field`, `compress`, `upload_id` (16–64 знака hex), `file_name`, `file_size`, `chunk_index`, `chunk_count`, `file` | `done`; после последней части — `name`, `url`, `size`, `poster`, `job`, `skipped` (сжать нельзя) |
| `cancel` | `upload_id` | |
| `video` | `job` | `status`, `name`, `url`, `poster`, `size_before`, `size_after` |

Ответ — JSON с `success`; при ошибке `msg` можно показать пользователю. Коды: 400 — неверный запрос, 403 — нет доступа или форма устарела,
413 — файл велик, 422 — файл не подходит, 500 — сбой (запрос можно повторить), 507 — нет места. Размер части — `Settings::partSize()`.

`convert` создаёт картинку с новым именем и не трогает прежнюю: на неё ссылается сохранённая запись, пока форму не отправят.

## Сохранение записи

- `$uploader->form->values($field, $value, $previous)` — проверяет значение из формы: число файлов (`max` подписан), имена и
  наличие на диске. Без этой проверки в базу попадёт всё, что пришлёт браузер.
- `$uploader->queue->currentName($name)` — вызывать для видео перед записью в базу: пока форма была открыта, `.mov` мог стать `.mp4`.
- `setAlt()`, `getAlt()` — alt картинки.
- `getOriginalName($dir, $name)` — имя, с которым файл загрузили; у файлов `$dir` пустая.
- `deleteImage()`, `deleteFile()` — удаление с копиями и обложкой. Не используется ли файл в других записях, проверяет сайт.
  Загруженное, но не сохранённое в записи, остаётся на диске: чистит его тоже сайт.

## Видео

`Queue::runAll()` вызывает cron сайта или отдельный процесс, который запускает `startWorker`. Одновременно идёт одно сжатие.

ffmpeg ищется по порядку: настройки `ffmpeg` и `ffprobe` → переменные `FFMPEG_BINARY`, `FFPROBE_BINARY` → папка `ffmpegDir`
(по умолчанию `tmpDir/ffmpeg`) → `PATH`. Если на сервере его нет, поставьте один раз, например при деплое:

```bash
vendor/bin/uploader-ffmpeg install var/uploader/ffmpeg
vendor/bin/uploader-ffmpeg check var/uploader/ffmpeg
```

Команда скачивает около 60 МБ сборок [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) для Linux, macOS или Windows и сверяет
SHA-256. Лицензия сборок — GPL-3.0, поэтому в пакет они не входят. Без ffmpeg видео загружаются, но без сжатия и обложки.

## Безопасность

- Папка и ссылка поля подписаны и привязаны к пользователю: изменить их в браузере нельзя.
- Файлы — по белому списку расширений, картинки — по содержимому. SVG, HTML и XML не принимаются.
- По ссылке — только публичные адреса, порты 80 и 443, каждое перенаправление проверяется.
- Папку `uf` закройте от выполнения скриптов и отдавайте с заголовком `X-Content-Type-Options: nosniff`.
- Исходник картинки в `raw` сохраняется без изменений, вместе с данными съёмки; при сжатии в WebP они удаляются.
