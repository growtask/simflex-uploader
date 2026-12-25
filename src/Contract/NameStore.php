<?php

namespace Simflex\Uploader\Contract;

/**
 * Имена, с которыми файлы загрузил пользователь: на диске имена случайные. $dir — папка поля, у файлов пустая
 */
interface NameStore
{
    public const MAX_LENGTH = 255;

    public function get(string $dir, string $name): string;

    /**
     * Пустое имя удаляет запись
     */
    public function set(string $dir, string $name, string $original): void;
}
