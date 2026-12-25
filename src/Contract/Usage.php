<?php

namespace Simflex\Uploader\Contract;

/**
 * Где используется файл библиотеки: сайт знает свои записи, пакет — нет
 */
interface Usage
{
    /**
     * @param string $path Путь от корня библиотеки, через «/»
     */
    public function isUsed(string $path): bool;
}
