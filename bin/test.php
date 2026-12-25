<?php

/**
 * Тесты интерфейса в браузере без окна: php bin/test.php [--only=слово] [--keep]
 *
 * Собирает dist/, запускает свой сервер и Chrome, Chromium или Edge (путь — UPLOADER_BROWSER).
 * Тесты лежат рядом с компонентами: components/<имя>/<имя>.test.js. Тесты сервера — vendor/bin/phpunit.
 */

declare(strict_types=1);

require __DIR__ . '/lib.php';

const GROUPS = 3;

$root = dirname(__DIR__);
$only = (string)(preg_replace('~^--only=~', '', current(preg_grep('~^--only=~', $argv)) ?: ''));
passthru(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg("$root/bin/build.php"), $code);
$code === 0 || exit(1);
$browser = findBrowser() ?? exit("Не найден Chrome, Chromium или Edge: укажите путь в UPLOADER_BROWSER\n");

$names = array_map(static fn(string $file): string => basename($file, '.test.js'), glob("$root/components/*/*.test.js") ?: []);
$groups = [];
foreach ($names as $index => $name) {
    $groups[$index % GROUPS][] = $name;
}

$temp = sys_get_temp_dir() . '/simflex-uploader-test-' . bin2hex(random_bytes(6));
$null = PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null';
$jobs = [];
$isGood = true;
try {
    foreach ($groups as $index => $group) {
        mkdir("$temp/$index/public/library/Папка/Вложенная/Глубже", 0755, true);
        foreach (['Папка/один.jpg', 'Папка/два.jpg', 'Папка/Вложенная/Глубже/глубоко.jpg', 'корень.jpg', 'нужный.jpg'] as $file) {
            $image = imagecreatetruecolor(80, 60);
            imagefill($image, 0, 0, 0x3366AA);
            imagejpeg($image, "$temp/$index/public/library/$file");
        }
        file_put_contents("$temp/$index/public/library/текст.txt", 'текст');
        $port = getFreePort(8200 + $index);
        $server = startServer($port, 'examples/router.php', ['UPLOADER_DEMO_DIR' => "$temp/$index"]);
        $url = "http://127.0.0.1:$port/tests/run.html?" . http_build_query(['files' => implode(',', $group), 'only' => $only]);
        $process = proc_open([
            $browser, '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
            "--user-data-dir=$temp/$index/profile", '--window-size=1200,900', '--virtual-time-budget=300000', '--dump-dom', $url,
        ], [['file', $null, 'r'], ['file', "$temp/$index/dom.html", 'w'], ['file', $null, 'w']], $pipes);
        $jobs[] = [$group, $process, $server, "$temp/$index/dom.html"];
    }
    foreach ($jobs as [$group, $process, , $file]) {
        for ($i = 0; proc_get_status($process)['running'] && $i < 1200; $i++) {
            usleep(100_000);
        }
        $dom = (string)file_get_contents($file);
        preg_match_all('~<li class="(ok|fail)">(.*?)</li>~s', $dom, $rows, PREG_SET_ORDER);
        $failed = array_filter($rows, static fn(array $row): bool => $row[1] === 'fail');
        echo implode(', ', $group) . ': ' . (count($rows) - count($failed)) . ' из ' . count($rows) . "\n";
        foreach ($failed as $row) {
            echo '  ✗ ' . html_entity_decode($row[2]) . "\n";
        }
        if (!str_contains($dom, 'data-done')) {
            echo "  ✗ тесты не дошли до конца\n";
            $isGood = false;
        }
        // при фильтре в группе может не оказаться тестов
        $isGood = $isGood && !$failed && ($rows || $only !== '');
    }
} finally {
    foreach ($jobs as [, $process, $server]) {
        proc_terminate($process);
        proc_terminate($server);
        proc_close($process);
        proc_close($server);
    }
    // --keep оставляет файлы и страницу с итогом для разбора
    in_array('--keep', $argv, true) ? print("Файлы тестов: $temp\n") : removeTree($temp);
}
echo $isGood ? "Все тесты прошли\n" : "Есть ошибки\n";
exit($isGood ? 0 : 1);
