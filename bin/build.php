<?php

/**
 * Сборка dist/ без Node.js: php bin/build.php. С --check только сверяет dist/ с исходниками.
 *
 * Правила для исходников: импорты однострочные, экспорт — только перед объявлением, имена верхнего уровня
 * не повторяются между файлами. Порядок модулей сборка находит сама по импортам.
 */

declare(strict_types=1);

$root = str_replace('\\', '/', dirname(__DIR__));
$version = preg_match("/VERSION = '([^']+)'/", (string)file_get_contents("$root/src/Uploader.php"), $match) ? $match[1] : exit('Нет версии');
$banner = "/*! simflex-uploader $version, MIT */\n";

$fail = static function (string $message): never {
    fwrite(STDERR, $message . "\n");
    exit(1);
};

$modules = [];
$names = [];
$add = static function (string $file) use (&$add, &$modules, &$names, $root, $fail): void {
    if (array_key_exists($file, $modules)) {
        $modules[$file] === null && $fail("Модули импортируют друг друга по кругу: $file");
        return;
    }
    $modules[$file] = null;
    $code = str_replace("\r\n", "\n", (string)file_get_contents("$root/$file"));
    preg_match_all("~^import\s+\{([^}\n]+)\}\s+from\s+'(\.{1,2}/[^']+)';\n~m", $code, $imports, PREG_SET_ORDER);
    $code = preg_replace("~^import\s+\{[^}\n]+\}\s+from\s+'[^']+';\n~m", '', $code);
    preg_match('~^\s*import\b~m', $code) && $fail("$file: импорт не разобран");
    foreach ($imports as [, $list, $path]) {
        $target = realpath("$root/" . dirname($file) . "/$path") ?: $fail("$file: нет модуля $path");
        $target = substr(str_replace('\\', '/', $target), strlen($root) + 1);
        $add($target);
        foreach (array_map('trim', explode(',', $list)) as $name) {
            ($names[$name] ?? '') === $target || $fail("$file: $target не экспортирует $name");
        }
    }
    preg_match_all('~^(export\s+)?(?:async\s+)?(?:const|let|function|class)\s+([\w$]+)~m', $code, $found, PREG_SET_ORDER);
    foreach ($found as [, , $name]) {
        isset($names[$name]) && $fail("Имя $name есть в $file и в {$names[$name]}");
        $names[$name] = $file;
    }
    // место в сборке — после зависимостей, а не там, где модуль встретился впервые
    unset($modules[$file]);
    $modules[$file] = "// $file\n" . trim(preg_replace('~^export\s+~m', '', $code)) . "\n";
};
$add('resources/js/entry.js');
$script = $banner . "(() => {\n'use strict';\n\n" . implode("\n", $modules) . "})();\n";

$icons = array_map(static fn(string $path): string => basename($path, '.svg'), glob("$root/resources/icons/*.svg") ?: []);
$iconRules = implode("\n", array_map(static fn(string $name): string => ".sf-uploader .su-icon_$name { -webkit-mask-image: url(icons/$name.svg); mask-image: url(icons/$name.svg); }", $icons));
// button раньше остальных: компоненты уточняют его размеры
$styles = ["$root/resources/css/tokens.css", "$root/resources/css/base.css", "$root/components/button/button.css"];
$styles = array_unique([...$styles, ...(glob("$root/components/*/*.css") ?: [])]);
$style = $banner . implode("\n", array_map(static fn(string $file): string => trim(str_replace("\r\n", "\n", (string)file_get_contents($file))), $styles)) . "\n";
$style = str_replace('@@icons', $iconRules, $style);

$files = ['uploader.js' => $script, 'uploader.css' => $style];
foreach ($icons as $name) {
    $files["icons/$name.svg"] = str_replace("\r\n", "\n", (string)file_get_contents("$root/resources/icons/$name.svg"));
}

$old = [];
foreach (['*', 'icons/*'] as $mask) {
    foreach (array_filter(glob("$root/dist/$mask") ?: [], 'is_file') as $path) {
        $old[substr($path, strlen("$root/dist/"))] = str_replace("\r\n", "\n", (string)file_get_contents($path));
    }
}
ksort($old);
ksort($files);
if (in_array('--check', $argv, true)) {
    $old === $files || $fail('dist/ не совпадает с исходниками: запустите php bin/build.php');
    echo "dist/ совпадает с исходниками\n";
    exit;
}
is_dir("$root/dist/icons") || mkdir("$root/dist/icons", 0755, true);
foreach (array_keys(array_diff_key($old, $files)) as $name) {
    unlink("$root/dist/$name");
}
foreach ($files as $name => $content) {
    file_put_contents("$root/dist/$name", $content);
}
printf("dist/: uploader.js %d КБ, uploader.css %d КБ, значков %d\n", strlen($script) / 1024, strlen($style) / 1024, count($icons));
