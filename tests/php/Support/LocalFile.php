<?php

namespace Simflex\Uploader\Tests\Support;

use Simflex\Uploader\Incoming;

/**
 * Файл с диска вместо загруженного по HTTP
 */
class LocalFile extends Incoming
{
    protected static function isUploaded(string $path): bool
    {
        return is_file($path);
    }

    protected function move(string $target): bool
    {
        return copy($this->path, $target);
    }
}
