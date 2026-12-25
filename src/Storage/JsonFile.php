<?php

namespace Simflex\Uploader\Storage;

use Simflex\Uploader\Files;

/**
 * Данные в JSON-файле под блокировкой — для сайтов без базы и для демо
 */
final class JsonFile
{
    public function __construct(private readonly string $path)
    {
    }

    /**
     * @param callable(array &$data): mixed $action Меняет данные, его результат возвращается
     */
    public function transaction(callable $action): mixed
    {
        Files::makeDir(dirname($this->path), 0700);
        $file = fopen($this->path, 'c+');
        if (!$file || !flock($file, LOCK_EX)) {
            throw new \RuntimeException("Нет доступа к {$this->path}");
        }

        try {
            $json = (string)stream_get_contents($file);
            $data = $before = $json === '' ? [] : json_decode($json, true, 16, JSON_THROW_ON_ERROR);
            $result = $action($data);
            if ($data !== $before) {
                $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR);
                rewind($file);
                ftruncate($file, 0);
                fwrite($file, $json);
            }

            return $result;
        } finally {
            flock($file, LOCK_UN);
            fclose($file);
        }
    }
}
