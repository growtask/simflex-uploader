<?php

namespace Simflex\Uploader\Contract;

/**
 * Ссылки на файлы в данных сайта. $ref — строка, которую сервер сам задал полю (Uploader::field())
 */
interface References
{
    /**
     * Видео после сжатия сменило имя (.mov → .mp4): поправить его в сохранённых записях
     */
    public function rename(string $ref, string $old, string $new): void;
}
