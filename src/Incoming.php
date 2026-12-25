<?php

namespace Simflex\Uploader;

/**
 * Файл, пришедший в запросе ($_FILES)
 */
class Incoming
{
    final public function __construct(public readonly string $path, public readonly string $name, public readonly int $size)
    {
    }

    public static function fromRequest(mixed $file, int $maxSize): static
    {
        if (!is_array($file) || !is_string($file['tmp_name'] ?? null) || !is_string($file['name'] ?? null)) {
            throw new UploadException('Файл не получен');
        }

        $error = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
        $size = (int)($file['size'] ?? 0);
        if (in_array($error, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) || $size > $maxSize) {
            throw new UploadException('Файл больше ' . Files::megabytes($maxSize), 413);
        }
        if (in_array($error, [UPLOAD_ERR_NO_TMP_DIR, UPLOAD_ERR_CANT_WRITE, UPLOAD_ERR_EXTENSION], true)) {
            throw new \RuntimeException("PHP не принял файл, код $error");
        }
        if ($error !== UPLOAD_ERR_OK || !static::isUploaded($file['tmp_name'])) {
            throw new UploadException('Файл не получен');
        }

        return new static($file['tmp_name'], $file['name'], $size);
    }

    public function moveTo(string $target): void
    {
        if (!$this->move($target)) {
            throw new \RuntimeException("Не удалось сохранить $target");
        }
    }

    protected static function isUploaded(string $path): bool
    {
        return is_uploaded_file($path);
    }

    protected function move(string $target): bool
    {
        return move_uploaded_file($this->path, $target);
    }
}
