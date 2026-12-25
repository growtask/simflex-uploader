<?php

namespace Simflex\Uploader\Storage;

use Simflex\Uploader\Contract\JobStore;
use Simflex\Uploader\Video\Job;

final class JsonJobStore implements JobStore
{
    private readonly JsonFile $file;

    public function __construct(string $path)
    {
        $this->file = new JsonFile($path);
    }

    public function save(Job $job): int
    {
        return $this->file->transaction(static function (array &$data) use ($job): int {
            $id = $job->id ?: (int)max([0, ...array_keys($data)]) + 1;
            $data[$id] = ['id' => $id] + get_object_vars($job);

            return $id;
        });
    }

    public function find(int $id): ?Job
    {
        return $this->filter(static fn(Job $job): bool => $job->id === $id)[0] ?? null;
    }

    public function findByName(string $name): ?Job
    {
        return array_reverse($this->filter(static fn(Job $job): bool => in_array($name, [$job->name, $job->original], true)))[0] ?? null;
    }

    public function findByStatus(string $status): array
    {
        return $this->filter(static fn(Job $job): bool => $job->status === $status);
    }

    /**
     * @return Job[]
     */
    private function filter(callable $condition): array
    {
        $rows = $this->file->transaction(static fn(array &$data): array => $data);

        return array_values(array_filter(array_map(static fn(array $row): Job => new Job(...$row), $rows), $condition));
    }
}
