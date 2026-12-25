<?php

namespace Simflex\Uploader\Contract;

/**
 * Alt-тексты картинок: $dir — папка поля, $name — имя файла
 */
interface AltStore
{
    public const MAX_LENGTH = 255;

    public function get(string $dir, string $name): string;

    /**
     * Пустой текст удаляет запись
     */
    public function set(string $dir, string $name, string $alt): void;
}
