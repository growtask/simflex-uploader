<?php

namespace Simflex\Uploader;

/**
 * Загрузка частями: файл больше лимита PHP приходит кусками по partSize(), после последнего собирается в filesDir.
 * Части лежат в tmpDir/chunks/<ключ пользователя и загрузки>; повтор уже принятой части безопасен
 */
class ChunkUpload
{
    public const STALE_SECONDS = 86400;
    private const FREE_SPACE_RESERVE = 100 * 1024 * 1024;

    public function __construct(private readonly Settings $settings)
    {
    }

    /**
     * @param array $post upload_id, file_name, file_size, chunk_index, chunk_count
     * @param callable(string $name, int $size): array $onDone Вызывается один раз, результат отдаётся и при повторе запроса
     * @return array|null Результат $onDone, null — пришли ещё не все части
     */
    public function accept(string $owner, array $post, Incoming $part, callable $onDone): ?array
    {
        $dir = $this->dir($owner, $post['upload_id'] ?? null);
        $meta = $this->readMeta($post);
        $index = self::number($post['chunk_index'] ?? null);

        if ($index >= $meta['count']) {
            throw new UploadException('Некорректная часть файла');
        }
        $expected = $index < $meta['count'] - 1
            ? $this->settings->partSize()
            : $meta['size'] - $this->settings->partSize() * ($meta['count'] - 1);
        if ($part->size !== $expected) {
            throw new UploadException('Часть файла повреждена, загрузите файл ещё раз');
        }

        if (!is_dir($dir)) {
            $this->cleanup();
            $this->checkFreeSpace($meta['size']);
            Files::makeDir($dir, 0700);
        }

        $lock = fopen("$dir/lock", 'c');
        if (!$lock || !flock($lock, LOCK_EX)) {
            throw new \RuntimeException("Нет доступа к $dir");
        }

        try {
            if (is_file("$dir/done.json")) {
                return json_decode((string)file_get_contents("$dir/done.json"), true, 8, JSON_THROW_ON_ERROR);
            }

            $json = json_encode($meta, JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE);
            if (!is_file("$dir/meta.json")) {
                file_put_contents("$dir/meta.json", $json);
            } elseif (file_get_contents("$dir/meta.json") !== $json) {
                throw new UploadException('Некорректная часть файла');
            }

            $part->moveTo("$dir/$index.part");
            touch($dir);
            for ($i = 0; $i < $meta['count']; $i++) {
                if (!is_file("$dir/$i.part")) {
                    return null;
                }
            }

            $name = $this->assemble($dir, $meta);
            $result = $onDone($name, $meta['size']);
            file_put_contents("$dir/done.json", json_encode($result, JSON_THROW_ON_ERROR));

            return $result;
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    public function cancel(string $owner, mixed $id): void
    {
        Files::removeDir($this->dir($owner, $id));
    }

    /**
     * Удаляет загрузки, к которым не обращались сутки
     */
    public function cleanup(): void
    {
        foreach (glob($this->settings->tmpDir . '/chunks/*', GLOB_ONLYDIR) ?: [] as $dir) {
            if ((int)@filemtime($dir) < time() - self::STALE_SECONDS) {
                Files::removeDir($dir);
            }
        }
    }

    private function readMeta(array $post): array
    {
        $name = is_string($post['file_name'] ?? null) ? trim($post['file_name']) : '';
        $extension = Settings::extension($name);
        if (!in_array($extension, $this->settings->fileExtensions, true)) {
            throw new UploadException($extension === '' ? 'У файла нет расширения' : "Файлы .$extension загружать нельзя");
        }

        $size = self::number($post['file_size'] ?? null);
        $max = $this->settings->maxSizeFor($name);
        if ($size < 1) {
            throw new UploadException('Файл пустой');
        }
        if ($size > $max) {
            throw new UploadException('Файл больше ' . Files::megabytes($max), 413);
        }

        $count = self::number($post['chunk_count'] ?? null);
        if ($count !== (int)ceil($size / $this->settings->partSize())) {
            throw new UploadException('Некорректная часть файла');
        }

        return ['extension' => $extension, 'size' => $size, 'count' => $count];
    }

    private function assemble(string $dir, array $meta): string
    {
        $name = Files::randomName($meta['extension']);
        $target = Files::makeDir($this->settings->filesDir) . $name;
        $tmp = $target . '.part';
        $out = fopen($tmp, 'xb');
        if (!$out) {
            throw new \RuntimeException("Не удалось создать $tmp");
        }

        $written = 0;
        for ($i = 0; $i < $meta['count']; $i++) {
            $in = fopen("$dir/$i.part", 'rb');
            $written += $in ? (int)stream_copy_to_stream($in, $out) : 0;
            $in && fclose($in);
        }

        if (!fclose($out) || $written !== $meta['size'] || !rename($tmp, $target)) {
            @unlink($tmp);
            throw new \RuntimeException("Файл собрался с ошибкой: $written из {$meta['size']} байт");
        }
        for ($i = 0; $i < $meta['count']; $i++) {
            @unlink("$dir/$i.part");
        }

        return $name;
    }

    private function checkFreeSpace(int $size): void
    {
        $free = @disk_free_space(Files::makeDir($this->settings->filesDir));
        // место и на части, и на собранный файл
        if ($free !== false && $free < $size * 2 + self::FREE_SPACE_RESERVE) {
            throw new UploadException('На сервере не хватает места', 507);
        }
    }

    private function dir(string $owner, mixed $id): string
    {
        if (!is_string($id) || !preg_match('~^[a-f0-9]{16,64}$~D', $id)) {
            throw new UploadException('Некорректная загрузка');
        }

        return $this->settings->tmpDir . '/chunks/' . hash('sha256', $owner . "\0" . $id);
    }

    private static function number(mixed $value): int
    {
        if (is_int($value) && $value >= 0) {
            return $value;
        }
        if (!is_string($value) || !preg_match('~^\d{1,15}$~D', $value)) {
            throw new UploadException('Некорректная часть файла');
        }

        return (int)$value;
    }
}
