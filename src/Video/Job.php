<?php

namespace Simflex\Uploader\Video;

/**
 * Задача сжатия видео
 */
final class Job
{
    public const PENDING = 'pending';
    public const PROCESSING = 'processing';
    public const DONE = 'done';
    public const FAILED = 'failed';

    /**
     * @param string $original Имя при загрузке; $name после сжатия может стать другим (.mov → .mp4)
     * @param string $ref Ссылка поля для References::rename()
     * @param string $error Причина для журнала, пользователю не показывается
     */
    public function __construct(
        public int $id,
        public string $original,
        public string $name,
        public string $ref = '',
        public string $status = self::PENDING,
        public int $attempts = 0,
        public int $sizeBefore = 0,
        public int $sizeAfter = 0,
        public string $error = '',
        public int $updatedAt = 0,
    ) {
    }

    public function isActive(): bool
    {
        return in_array($this->status, [self::PENDING, self::PROCESSING], true);
    }
}
