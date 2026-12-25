<?php

namespace Simflex\Uploader\Contract;

use Simflex\Uploader\Video\Job;

/**
 * Хранилище задач сжатия видео
 */
interface JobStore
{
    /**
     * Сохраняет новую задачу (id = 0) или изменения существующей, возвращает id
     */
    public function save(Job $job): int;

    public function find(int $id): ?Job;

    /**
     * Последняя задача файла: $name — исходное или новое имя
     */
    public function findByName(string $name): ?Job;

    /**
     * @return Job[] задачи со статусом $status, старые первыми
     */
    public function findByStatus(string $status): array;
}
