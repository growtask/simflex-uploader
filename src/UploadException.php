<?php

namespace Simflex\Uploader;

/**
 * Ошибка, текст которой можно показать пользователю
 */
class UploadException extends \RuntimeException
{
    public function __construct(string $message, public readonly int $status = 422)
    {
        parent::__construct($message);
    }
}
