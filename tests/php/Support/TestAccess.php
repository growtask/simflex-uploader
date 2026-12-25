<?php

namespace Simflex\Uploader\Tests\Support;

use Simflex\Uploader\Contract\Access;

class TestAccess implements Access
{
    public function __construct(public bool $allowed = true, public string $owner = 'user-1')
    {
    }

    public function isAllowed(): bool
    {
        return $this->allowed;
    }

    public function isTokenValid(string $token): bool
    {
        return $token === 'csrf';
    }

    public function getOwner(): string
    {
        return $this->owner;
    }
}
