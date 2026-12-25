<?php

namespace Simflex\Uploader\Tests\Support;

use Simflex\Uploader\Contract\Logger;

class MemoryLogger implements Logger
{
    public array $messages = [];

    public function error(string $message): void
    {
        $this->messages[] = $message;
    }
}
