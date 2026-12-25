<?php

namespace Simflex\Uploader\Contract;

interface Logger
{
    public function error(string $message): void;
}
