<?php

/**
 * Демо и сервер тестов: страница с полями, приём файлов, раздача загруженного. Запуск — php bin/demo.php.
 * Папка с файлами — UPLOADER_DEMO_DIR. Не для сайта: здесь нет входа и настоящего CSRF-токена
 */

declare(strict_types=1);

require dirname(__DIR__) . '/vendor/autoload.php';

use Simflex\Uploader\Contract\{Access, Usage};
use Simflex\Uploader\{Field, Settings, Uploader};
use Simflex\Uploader\Storage\{JsonAltStore, JsonJobStore};
use Simflex\Uploader\Video\{Compressor, Queue};

$root = dirname(__DIR__);
$data = str_replace('\\', '/', (string)(getenv('UPLOADER_DEMO_DIR') ?: "$root/examples/uf"));
$path = rawurldecode((string)parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH));

// раздача файлов: только из dist, исходников и папки демо
foreach (['/uf/' => "$data/public/", '/dist/' => "$root/dist/", '/resources/' => "$root/resources/", '/components/' => "$root/components/", '/tests/' => "$root/tests/browser/", '/theme/' => "$root/examples/"] as $prefix => $dir) {
    if (!str_starts_with($path, $prefix)) {
        continue;
    }
    $file = realpath($dir . substr($path, strlen($prefix)));
    $base = realpath($dir);
    $types = ['js' => 'text/javascript', 'css' => 'text/css', 'svg' => 'image/svg+xml', 'html' => 'text/html', 'json' => 'application/json', 'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'webp' => 'image/webp', 'avif' => 'image/avif', 'gif' => 'image/gif', 'mp4' => 'video/mp4', 'pdf' => 'application/pdf'];
    $type = $file ? $types[strtolower(pathinfo($file, PATHINFO_EXTENSION))] ?? 'application/octet-stream' : '';
    if (!$file || !$base || !str_starts_with($file, $base . DIRECTORY_SEPARATOR) || !is_file($file)) {
        http_response_code(404);
        exit;
    }
    header("Content-Type: $type");
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');
    readfile($file);
    exit;
}

$settings = new Settings(
    imagesDir: "$data/public/images",
    filesDir: "$data/public/files",
    tmpDir: "$data/tmp",
    secret: 'demo-secret-not-for-production',
    libraryDir: "$data/public/library",
    libraryUrl: '/uf/library',
);
$access = new class implements Access {
    public function isAllowed(): bool
    {
        return true;
    }

    public function isTokenValid(string $token): bool
    {
        return $token === 'demo';
    }

    public function getOwner(): string
    {
        return 'demo';
    }
};
$usage = new class implements Usage {
    public function isUsed(string $path): bool
    {
        return str_contains($path, 'нужный');
    }
};
$queue = new Queue($settings, new JsonJobStore("$data/tmp/jobs.json"), new Compressor($settings));
$uploader = new Uploader($settings, $access, $queue, new JsonAltStore("$data/tmp/alt.json"), usage: $usage);

if (PHP_SAPI === 'cli') {
    // так же сайт сжимает видео по cron
    $queue->runAll();
    exit;
}
if ($path === '/upload') {
    $uploader->respond();
}
if ($path === '/render') {
    // поле с нужными настройками — для тестов
    $options = json_decode((string)($_GET['options'] ?? '{}'), true) ?: [];
    $field = new Field($_GET['kind'] ?? 'image', $_GET['dir'] ?? '', max: (int)($_GET['max'] ?? 1));
    header('Content-Type: text/html; charset=utf-8');
    echo $uploader->form->render($field, 'photo', $_GET['value'] ?? '', $options + ['endpoint' => '/upload', 'token' => 'demo']);
    exit;
}
if ($path !== '/') {
    http_response_code(404);
    exit;
}

$fields = [
    'photo' => [new Field(Field::IMAGE, 'photo/'), ['title' => 'Одна картинка', 'text' => 'Главное фото товара']],
    'gallery' => [new Field(Field::IMAGE, 'gallery/', max: 10), ['title' => 'Галерея', 'text' => 'Первая картинка станет обложкой']],
    'file' => [new Field(Field::FILE), ['title' => 'Один файл', 'text' => 'Видео или документ']],
    'files' => [new Field(Field::FILE, max: 10), ['title' => 'Несколько файлов', 'text' => 'Каталоги, инструкции']],
];
$saved = is_file("$data/tmp/form.json") ? json_decode((string)file_get_contents("$data/tmp/form.json"), true) : [];
$message = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        foreach ($fields as $name => [$field]) {
            $value = is_string($_POST[$name] ?? null) ? $_POST[$name] : '';
            $uploader->form->values($field, $value, $saved[$name] ?? '');
            $saved[$name] = $value;
        }
        is_dir("$data/tmp") || mkdir("$data/tmp", 0755, true);
        file_put_contents("$data/tmp/form.json", json_encode($saved));
        $message = 'Сохранено';
    } catch (Simflex\Uploader\UploadException $e) {
        $message = $e->getMessage();
    }
}
$theme = ($_GET['theme'] ?? '') === 'dark' ? 'dark' : 'light';
header('Content-Type: text/html; charset=utf-8');
?>
<!doctype html>
<html lang="ru" data-theme="<?= $theme ?>">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>simflex-uploader — демо</title>
<link rel="stylesheet" href="/dist/uploader.css">
<style>
  body { margin: 0; padding: 24px 16px; font-family: Inter, system-ui, sans-serif; background: #fff; color: #262626; }
  [data-theme="dark"] body { background: #0d0d0d; color: #fff; }
  form { display: grid; gap: 48px; max-width: 700px; margin: 0 auto; }
  nav { max-width: 700px; margin: 0 auto 32px; }
  a { color: #1975f7; }
</style>
</head>
<body>
<nav><a href="/?theme=<?= $theme === 'dark' ? 'light' : 'dark' ?>"><?= $theme === 'dark' ? 'Светлая тема' : 'Тёмная тема' ?></a> <strong><?= htmlspecialchars($message) ?></strong></nav>
<form method="post">
<?php foreach ($fields as $name => [$field, $options]) : ?>
  <?= $uploader->form->render($field, $name, $saved[$name] ?? '', $options + ['endpoint' => '/upload', 'token' => 'demo']) ?>
<?php endforeach ?>
  <button>Сохранить</button>
</form>
<script src="/dist/uploader.js"></script>
</body>
</html>
