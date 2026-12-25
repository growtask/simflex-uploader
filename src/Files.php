<?php

namespace Simflex\Uploader;

/**
 * Операции с диском, общие для частей пакета
 */
final class Files
{
    public static function makeDir(string $dir, int $mode = 0755): string
    {
        if (!is_dir($dir) && !@mkdir($dir, $mode, true) && !is_dir($dir)) {
            throw new \RuntimeException("Не удалось создать папку $dir");
        }

        return rtrim($dir, '/\\') . '/';
    }

    public static function removeDir(string $dir): void
    {
        foreach (is_dir($dir) ? array_diff((array)scandir($dir), ['.', '..']) : [] as $name) {
            @unlink("$dir/$name");
        }
        @rmdir($dir);
    }

    public static function randomName(string $extension): string
    {
        return bin2hex(random_bytes(10)) . ($extension !== '' ? '.' . $extension : '');
    }

    /**
     * Имя файла из данных сайта, а не путь
     */
    public static function isPlainName(string $name): bool
    {
        return $name !== '' && $name[0] !== '.' && !preg_match('~[/\\\\\x00]~', $name);
    }

    /**
     * Первая ошибка чтения папки не должна ломать всю библиотеку
     *
     * @return string[] имена без скрытых файлов
     */
    public static function names(string $dir): array
    {
        return array_values(array_filter(
            @scandir($dir) ?: [],
            static fn(string $name): bool => $name[0] !== '.' && !is_link("$dir/$name"),
        ));
    }

    public static function megabytes(int $bytes): string
    {
        $value = $bytes / 1024 / 1024;

        return ($value >= 10 ? (string)round($value) : str_replace('.', ',', (string)round($value, 1))) . ' МБ';
    }
}
