<?php

// Сервер для HttpTest: загрузка настоящим запросом, файлы — в папке UPLOADER_ROOT

require dirname(__DIR__, 2) . '/vendor/autoload.php';

use Simflex\Uploader\Incoming;
use Simflex\Uploader\RemoteFile;
use Simflex\Uploader\Settings;
use Simflex\Uploader\Tests\Support\TestAccess;
use Simflex\Uploader\Uploader;

$root = (string)getenv('UPLOADER_ROOT');
$path = rawurldecode((string)parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));

if ($path === '/redirect') {
    header('Location: ' . $_GET['to'], true, 302);
    exit;
}
if ($path !== '/upload') {
    $file = $root . '/remote' . $path;
    is_file($file) ? readfile($file) : http_response_code(404);
    exit;
}

$settings = Settings::fromArray([
    'imagesDir' => $root . '/uf/images', 'filesDir' => $root . '/uf/files', 'tmpDir' => $root . '/tmp',
    'secret' => 'test-secret-0123456789', 'maxImage' => 100_000,
]);
$uploader = new class ($settings, new TestAccess()) extends Uploader {
    protected function incoming(mixed $file, int $maxSize): Incoming
    {
        file_put_contents(getenv('UPLOADER_ROOT') . '/session-status', session_status());
        return parent::incoming($file, $maxSize);
    }

    protected function remote(): RemoteFile
    {
        return new class ($this->settings) extends RemoteFile {
            // второй сервер теста разрешён, остальные внутренние адреса — нет
            protected function isAllowed(string $ip, int $port): bool
            {
                return $port === (int)getenv('REMOTE_PORT') || parent::isAllowed($ip, $port);
            }
        };
    }
};
if (isset($_GET['session'])) {
    session_save_path($root);
    session_start();
}
if (isset($_GET['warning'])) {
    ini_set('display_errors', '1');
    ob_start();
    trigger_error('предупреждение перед ответом', E_USER_WARNING);
}
$uploader->respond();
