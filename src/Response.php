<?php

namespace Simflex\Uploader;

final class Response
{
    public function __construct(public readonly array $data, public readonly int $status = 200)
    {
    }

    public static function error(string $message, int $status): self
    {
        return new self(['success' => false, 'msg' => $message], $status);
    }

    public function toJson(): string
    {
        return json_encode($this->data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR);
    }
}
