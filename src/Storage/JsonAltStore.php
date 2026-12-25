<?php

namespace Simflex\Uploader\Storage;

use Simflex\Uploader\Contract\AltStore;

final class JsonAltStore implements AltStore
{
    private readonly JsonFile $file;

    public function __construct(string $path)
    {
        $this->file = new JsonFile($path);
    }

    public function get(string $dir, string $name): string
    {
        return $this->file->transaction(static fn(array &$data): string => $data["$dir$name"] ?? '');
    }

    public function set(string $dir, string $name, string $alt): void
    {
        $this->file->transaction(static function (array &$data) use ($dir, $name, $alt): void {
            if ($alt === '') {
                unset($data["$dir$name"]);
            } else {
                $data["$dir$name"] = $alt;
            }
        });
    }
}
