<?php

/**
 * Демо: php bin/demo.php [порт]. Файлы сохраняются в examples/uf, в git не попадают
 */

declare(strict_types=1);

require __DIR__ . '/lib.php';

$data = dirname(__DIR__) . '/examples/uf';
if (!is_dir("$data/public/library")) {
    foreach (['Товары', 'Баннеры', 'Документы', 'Пустая папка'] as $folder) {
        mkdir("$data/public/library/$folder", 0755, true);
    }
    foreach (['Товары/Диван синий.jpg' => 0x3366AA, 'Товары/Диван красный.jpg' => 0xAA3333, 'Баннеры/Весна.png' => 0x66AA55, 'Фото.jpg' => 0xDDAA44] as $file => $color) {
        $image = imagecreatetruecolor(1600, 1200);
        imagefill($image, 0, 0, $color);
        imagefilledellipse($image, 800, 600, 900, 900, 0xFFFFFF);
        str_ends_with($file, 'png') ? imagepng($image, "$data/public/library/$file") : imagejpeg($image, "$data/public/library/$file", 95);
    }
    file_put_contents("$data/public/library/Документы/Инструкция.txt", 'Текст');
}
$port = getFreePort((int)($argv[1] ?? 8190));
$server = startServer($port, 'examples/router.php');
echo "Демо: http://127.0.0.1:$port/ (остановить — Ctrl+C)\n";
while (proc_get_status($server)['running']) {
    sleep(2);
    is_file("$data/tmp/jobs.json") && passthru(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(dirname(__DIR__) . '/examples/router.php'));
}
