# simflex uploader — загрузчик файлов для сайтов и CMS

Поле загрузки для форм: картинка с превью и alt-текстом или файл любого размера. Без зависимостей в браузере, сервер — PHP 8.2+.

**Пакет в разработке** по [плану](docs/plan.md): сервер и интерфейс готовы, в CMS ещё не подключён.

**Умеет:** один или несколько файлов, выбор и перетаскивание, большие файлы частями, картинка из библиотеки и по ссылке, перевод
в WebP, AVIF, JPEG и PNG, сжатие видео в MP4 с обложкой, alt-текст, порядок и обложка галереи, просмотр, повтор и отмена загрузки,
управление с клавиатуры, светлая и тёмная тема.

Посмотреть в деле: скачайте репозиторий, выполните `composer install` и `php bin/demo.php`.

## Установка

Нужны PHP 8.2+, `ext-gd` с WebP и `ext-mbstring`. Для картинок по ссылке — `ext-curl`, для сжатия видео — `ffmpeg`
([как поставить](docs/server.md#видео)).

Пакета пока нет на Packagist, поэтому он ставится из репозитория:

```bash
composer config repositories.simflex-uploader vcs https://github.com/growtask/simflex-uploader
composer require simflex/uploader:dev-master
```

Опубликуйте папку `dist/` целиком, вместе со значками, например в `public/assets/uploader/`: `vendor/` не должен быть доступен из
браузера.

## Подключение

**1. Создайте загрузчик.** Кто может загружать файлы, решает сайт — через интерфейс `Access`:

```php
use Simflex\Uploader\{Field, Settings, Uploader};
use Simflex\Uploader\Contract\Access;

$access = new class implements Access {
    public function isAllowed(): bool
    {
        return ($_SESSION['role'] ?? '') === 'admin';
    }

    public function isTokenValid(string $token): bool
    {
        return isset($_SESSION['csrf']) && hash_equals($_SESSION['csrf'], $token);
    }

    public function getOwner(): string
    {
        return (string)$_SESSION['user_id'];     // не session_id(): он меняется, и открытые формы перестали бы работать
    }
};
$uploader = new Uploader(new Settings(
    imagesDir: __DIR__ . '/public/uf/images',   // адрес на сайте — /uf/images, меняется в imagesUrl
    filesDir: __DIR__ . '/public/uf/files',     // /uf/files, меняется в filesUrl
    tmpDir: __DIR__ . '/var/uploader',          // недоступна из браузера
    secret: getenv('UPLOADER_SECRET'),          // случайная строка от 16 символов
), $access);
$field = new Field(Field::IMAGE, 'gallery/', max: 10);
```

Библиотека, alt-тексты, сжатие видео и журнал ошибок включаются отдельно: [docs/server.md](docs/server.md#подключение).

**2. Принимайте файлы** на отдельном адресе, например `/upload`:

```php
$uploader->respond();
```

**3. Выведите поле** в форме:

```php
<link rel="stylesheet" href="/assets/uploader/uploader.css">
<?= $uploader->form->render($field, 'photos', $value, [
    'endpoint' => '/upload', 'token' => $_SESSION['csrf'], 'title' => 'Галерея',
]) ?>
<script src="/assets/uploader/uploader.js"></script>
```

**4. При сохранении проверьте значение.** Без этого в базу попадёт всё, что пришлёт браузер:

```php
$names = $uploader->form->values($field, $_POST['photos'], $value);   // $value — прежнее значение из базы
```

`values()` возвращает список файлов по порядку, а при ошибке бросает `UploadException` с текстом для пользователя. В базу сохраняйте
`$_POST['photos']`: имя файла, а при `max` больше 1 — список в JSON.

## Документация

[Оглавление](docs/README.md) · [поле](docs/field.md) · [сервер](docs/server.md) · [компоненты](components/README.md) · [правила для разработчиков и нейросетей](AGENTS.md)

## Безопасность — коротко

- Вид поля, папка и число файлов подписаны, изменить их в браузере нельзя. Каждый запрос проверяет доступ и CSRF-токен.
- Файлы принимаются по белому списку расширений, картинки проверяются по содержимому. SVG, HTML и XML запрещены.
- Закройте папку `uf` от выполнения скриптов: пакет не может сделать это за сервер.

Подробно — [docs/server.md](docs/server.md#безопасность).

## Разработка

`dist/` руками не правится: её собирает `php bin/build.php`. Проверка — `vendor/bin/phpunit` и `php bin/test.php` (нужен Chrome или Edge).

## Версия и лицензия

Версия — `Uploader::VERSION` и [CHANGELOG.md](CHANGELOG.md). Лицензия — [MIT](LICENSE).
