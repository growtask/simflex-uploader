<?php

namespace Simflex\Uploader\Storage;

use Simflex\Uploader\Contract\NameStore;

final class JsonNameStore implements NameStore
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

    public function set(string $dir, string $name, string $original): void
    {
        $this->file->transaction(static function (array &$data) use ($dir, $name, $original): void {
            if ($original === '') {
                unset($data["$dir$name"]);
            } else {
                $data["$dir$name"] = $original;
            }
        });
    }
}
