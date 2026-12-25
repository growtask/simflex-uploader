<?php

namespace Simflex\Uploader\Video;

use Simflex\Uploader\Contract\JobStore;
use Simflex\Uploader\Contract\Logger;
use Simflex\Uploader\Contract\References;
use Simflex\Uploader\Files;
use Simflex\Uploader\Settings;

/**
 * Очередь сжатия видео. Загрузка ставит задачу, фоновый процесс или cron сайта вызывает runAll().
 * Одновременно идёт одно перекодирование
 */
class Queue
{
    public const MAX_ATTEMPTS = 3;
    /** Задача в работе дольше этого — процесс упал */
    public const STALE_SECONDS = 7200;

    /**
     * @param References|null $references Без него видео не в MP4 не сжимаются: новое имя некуда записать
     */
    public function __construct(
        private readonly Settings $settings,
        private readonly JobStore $jobs,
        private readonly Compressor $compressor,
        private readonly ?References $references = null,
        private readonly ?Logger $logger = null,
    ) {
    }

    public static function posterName(string $video): string
    {
        return pathinfo($video, PATHINFO_FILENAME) . '_poster.webp';
    }

    public function makePoster(string $name): bool
    {
        try {
            $this->compressor->makePoster($this->path($name), $this->path(self::posterName($name)));
            return true;
        } catch (\Throwable $e) {
            $this->logger?->error("Обложка $name: " . $e->getMessage());
            return false;
        }
    }

    public function posterUrl(string $name): ?string
    {
        $poster = self::posterName($name);

        return is_file($this->path($poster))
            ? rtrim($this->settings->filesUrl, '/') . '/' . rawurlencode($poster) . '?v=' . filemtime($this->path($poster))
            : null;
    }

    /**
     * Можно ли сжать: у видео не в MP4 меняется имя, и его должно быть где поправить
     */
    public function canCompress(string $name, string $ref = ''): bool
    {
        return Settings::extension($name) === 'mp4' || ($this->references && $ref !== '');
    }

    public function enqueue(string $name, string $ref = ''): Job
    {
        $job = new Job(0, $name, $name, $ref, sizeBefore: (int)filesize($this->path($name)), updatedAt: time());
        $job->id = $this->jobs->save($job);

        return $job;
    }

    public function find(int $id): ?Job
    {
        return $this->jobs->find($id);
    }

    public function findByName(string $name): ?Job
    {
        return $this->jobs->findByName($name);
    }

    /**
     * Нынешнее имя файла. Вызывайте при сохранении формы: пока она открыта, видео могло стать .mp4
     */
    public function currentName(string $name): string
    {
        return $this->jobs->findByName($name)->name ?? $name;
    }

    /**
     * @return int Сколько задач обработано
     */
    public function runAll(int $seconds = 3000): int
    {
        $deadline = time() + $seconds;
        for ($count = 0; time() < $deadline && $this->runNext(); $count++) {
        }

        return $count;
    }

    /**
     * @return Job|null Обработанная задача, null — делать нечего или уже работает другой процесс
     */
    public function runNext(): ?Job
    {
        $lock = fopen(Files::makeDir($this->settings->tmpDir, 0700) . 'video.lock', 'c');
        if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
            return null;
        }

        try {
            $this->releaseStale();
            $job = $this->jobs->findByStatus(Job::PENDING)[0] ?? null;
            if (!$job) {
                return null;
            }

            $job->attempts++;
            $this->update($job, Job::PROCESSING);
            try {
                $this->process($job);
            } catch (\Throwable $e) {
                $this->logger?->error("Сжатие {$job->name}: " . $e->getMessage());
                $this->update($job, $job->attempts >= self::MAX_ATTEMPTS ? Job::FAILED : Job::PENDING, $e->getMessage());
            }

            return $job;
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    private function process(Job $job): void
    {
        $source = $this->path($job->name);
        if (!is_file($source)) {
            $job->attempts = self::MAX_ATTEMPTS;
            throw new \RuntimeException('файл не найден');
        }

        $isMp4 = Settings::extension($job->name) === 'mp4';
        $job->sizeBefore = $job->sizeAfter = (int)filesize($source);
        if (!$this->canCompress($job->name, $job->ref)) {
            $this->update($job, Job::DONE, 'Пропущено: не MP4, и неизвестно, где поправить имя');
            return;
        }

        $name = $isMp4 ? $job->name : Files::randomName('mp4');
        $size = $this->compressor->compress($source, $this->path($name));
        if ($size === null) {
            $this->update($job, Job::DONE, 'Сжатие не дало выигрыша');
            return;
        }

        $job->sizeAfter = $size;
        if (!$isMp4) {
            $old = $job->name;
            try {
                $this->references->rename($job->ref, $old, $name);
            } catch (\Throwable $e) {
                unlink($this->path($name));
                throw $e;
            }
            $job->name = $name;
            $poster = $this->path(self::posterName($old));
            is_file($poster) && rename($poster, $this->path(self::posterName($name)));
            $this->update($job, Job::DONE);
            @unlink($source);
            return;
        }
        $this->update($job, Job::DONE);
    }

    private function releaseStale(): void
    {
        foreach ($this->jobs->findByStatus(Job::PROCESSING) as $job) {
            if ($job->updatedAt < time() - self::STALE_SECONDS) {
                $this->update($job, $job->attempts >= self::MAX_ATTEMPTS ? Job::FAILED : Job::PENDING, 'Процесс прервался');
            }
        }
    }

    private function update(Job $job, string $status, string $error = ''): void
    {
        $job->status = $status;
        $job->error = $error;
        $job->updatedAt = time();
        $this->jobs->save($job);
    }

    private function path(string $name): string
    {
        return $this->settings->filesDir . '/' . $name;
    }
}
