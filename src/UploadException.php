<?php

namespace Simflex\Uploader;

/**
 * Ошибка, текст которой можно показать пользователю; причина для журнала — в $previous
 */
class UploadException extends \RuntimeException
{
    public function __construct(string $message, public readonly int $status = 422, ?\Throwable $previous = null)
    {
        parent::__construct($message, 0, $previous);
    }
}
