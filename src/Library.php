<?php

namespace Simflex\Uploader;

use Simflex\Uploader\Contract\Usage;

/**
 * Файлы, уже загруженные на сервер (файловый менеджер). Скрытые файлы и ссылки на другие папки не показываются
 */
final class Library
{
    public const PAGE = 100;
    private const IMAGES = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'];
    /** Сколько файлов и папок просмотреть за один поиск: ответ не должен зависеть от размера диска */
    private const SCAN = 20000;

    public function __construct(private readonly Settings $settings, private readonly ?Usage $usage = null)
    {
    }

    public function isEnabled(): bool
    {
        return $this->settings->libraryDir !== '';
    }

    public function canDelete(): bool
    {
        return $this->isEnabled() && $this->usage !== null;
    }

    /**
     * @param string $path Путь от корня библиотеки
     * @return string Полный путь к файлу
     */
    public function find(string $path): string
    {
        $file = $this->resolve($path);
        if ($file === null || !is_file($file)) {
            throw new UploadException('Файл в библиотеке не найден');
        }

        return $file;
    }

    /**
     * Папка библиотеки, а с $query — поиск по имени в ней и во вложенных
     *
     * @return array{path: string, folders: array<array{name: string, path: string, count: int}>,
     *     files: array<array{name: string, path: string, size: int, url: string, image: bool}>, more: bool}
     */
    public function list(string $path, bool $imagesOnly, string $query = '', int $offset = 0): array
    {
        $dir = $this->resolve($path);
        if ($dir === null || !is_dir($dir)) {
            throw new UploadException('Папка не найдена', 404);
        }

        $path = trim(str_replace('\\', '/', substr($dir, strlen($this->root()))), '/');
        $query = mb_strtolower(trim($query));
        [$folders, $files] = $query === '' ? $this->read($dir, $path) : $this->search($dir, $path, $query);
        $files = array_values(array_filter($files, fn(string $file): bool => $this->isSuitable($file, $imagesOnly)));

        return [
            'path' => $path,
            'folders' => $offset > 0 ? [] : array_map(fn(string $folder): array => [
                'name' => basename($folder),
                'path' => $folder,
                'count' => count(array_filter(
                    $this->read($this->root() . '/' . $folder, $folder)[1],
                    fn(string $file): bool => $this->isSuitable($file, $imagesOnly),
                )),
            ], $folders),
            'files' => array_map($this->describe(...), array_slice($files, $offset, self::PAGE)),
            'more' => count($files) > $offset + self::PAGE,
        ];
    }

    public function delete(string $path): void
    {
        if (!$this->canDelete()) {
            throw new UploadException('Удалять файлы из библиотеки нельзя', 403);
        }
        $file = $this->find($path);
        // сайту нужен настоящий путь: в запросе могли прийти «..» или другой регистр букв
        if ($this->usage?->isUsed(trim(str_replace('\\', '/', substr($file, strlen($this->root()))), '/'))) {
            throw new UploadException('Файл используется на сайте, удалить его нельзя');
        }
        if (!unlink($file)) {
            throw new \RuntimeException("Не удалось удалить $file");
        }
    }

    private function root(): string
    {
        $root = $this->isEnabled() ? realpath($this->settings->libraryDir) : false;

        return $root ? rtrim($root, '/\\') : throw new UploadException('Библиотека файлов отключена');
    }

    private function resolve(string $path): ?string
    {
        $root = $this->root();
        if (str_contains($path, "\0") || preg_match('~(^|[/\\\\])\.~', $path)) {
            return null;
        }
        $file = realpath($root . '/' . ltrim($path, '/\\'));

        return $file && ($file === $root || str_starts_with($file, $root . DIRECTORY_SEPARATOR)) ? $file : null;
    }

    /**
     * @return array{0: string[], 1: string[]} пути папок и файлов от корня
     */
    private function read(string $dir, string $path): array
    {
        $result = [[], []];
        $names = Files::names($dir);
        natcasesort($names);
        foreach ($names as $name) {
            $result[is_dir("$dir/$name") ? 0 : 1][] = ltrim("$path/$name", '/');
        }

        return $result;
    }

    /**
     * @return array{0: string[], 1: string[]}
     */
    private function search(string $dir, string $path, string $query): array
    {
        $found = [[], []];
        $queue = [[$dir, $path]];
        for ($seen = 0; $queue && $seen < self::SCAN;) {
            [$dir, $path] = array_shift($queue);
            foreach ($this->read($dir, $path) as $type => $items) {
                foreach ($items as $item) {
                    $seen++;
                    if (str_contains(mb_strtolower(basename($item)), $query)) {
                        $found[$type][] = $item;
                    }
                    $type === 0 && $queue[] = [$this->root() . '/' . $item, $item];
                }
            }
        }

        return $found;
    }

    private function isSuitable(string $file, bool $imagesOnly): bool
    {
        return in_array(Settings::extension($file), $imagesOnly ? self::IMAGES : $this->settings->fileExtensions, true);
    }

    private function describe(string $path): array
    {
        return [
            'name' => basename($path),
            'path' => $path,
            'size' => (int)@filesize($this->root() . '/' . $path),
            'url' => rtrim($this->settings->libraryUrl, '/') . '/' . implode('/', array_map('rawurlencode', explode('/', $path))),
            'image' => in_array(Settings::extension($path), self::IMAGES, true),
        ];
    }
}
