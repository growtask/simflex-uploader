<?php

namespace Simflex\Uploader;

/**
 * Поле в форме сайта: вывод и проверка того, что пришло при сохранении.
 *
 * Значение поля на один файл — имя (или адрес при valueFormat = url), на несколько — такой же список в JSON
 */
final class Form
{
    /** Настройки поля: ключ => значение по умолчанию */
    private const OPTIONS = [
        'endpoint' => '',
        'token' => '',
        'title' => '',
        'text' => '',
        'valueFormat' => 'name',
        'compress' => true,
        'readonly' => false,
        'theme' => '',
    ];

    public function __construct(private readonly Uploader $uploader)
    {
    }

    /**
     * Разметку внутри строит скрипт: здесь только данные и поле формы
     *
     * @param string $name Имя поля формы
     * @param array<string, mixed> $options Ключи — OPTIONS; неизвестный ключ — ошибка
     */
    public function render(Field $field, string $name, string $value = '', array $options = []): string
    {
        if ($unknown = array_diff_key($options, self::OPTIONS)) {
            throw new \InvalidArgumentException('Неизвестные настройки поля: ' . implode(', ', array_keys($unknown)));
        }
        $options += self::OPTIONS;
        if (!in_array($options['valueFormat'], ['name', 'url'], true)) {
            throw new \InvalidArgumentException('valueFormat — name или url');
        }

        $theme = $options['theme'] === '' ? '' : ' data-theme="' . self::escape((string)$options['theme']) . '"';
        unset($options['theme']);
        $config = $options + $this->config($field, $value);

        return '<div class="sf-uploader" data-uploader="' . self::escape(json_encode($config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)) . '"' . $theme . '>'
            . '<input type="hidden" name="' . self::escape($name) . '" value="' . self::escape($value) . '">'
            . '</div>';
    }

    /**
     * Проверяет значение из формы: число файлов, имена и то, что файлы есть на диске
     *
     * @param string $previous Прежнее значение из базы: то, что в нём было, принимается без проверки
     * @return string[] значения по порядку; их имена — name()
     */
    public function values(Field $field, string $value, string $previous = ''): array
    {
        $values = self::split($field, $value);
        if (count($values) > $field->max) {
            throw new UploadException("Можно загрузить не больше {$field->max}");
        }
        $known = self::split($field, $previous);
        foreach ($values as $item) {
            if (!in_array($item, $known, true) && $this->path($field, $item) === null) {
                throw new UploadException('Файл не найден, загрузите его ещё раз');
            }
        }

        return $values;
    }

    /**
     * Имя файла по значению поля; null — файл не из папки этого поля
     */
    public function name(Field $field, string $value): ?string
    {
        if (Files::isPlainName($value)) {
            return $value;
        }
        $settings = $this->uploader->settings;
        $prefix = $field->kind === Field::IMAGE
            ? rtrim($settings->imagesUrl, '/') . "/{$field->dir}source/"
            : rtrim($settings->filesUrl, '/') . '/';
        $name = str_starts_with($value, $prefix) ? rawurldecode(substr($value, strlen($prefix))) : '';

        return Files::isPlainName($name) ? $name : null;
    }

    /**
     * @return string[]
     */
    public static function split(Field $field, string $value): array
    {
        $value = trim($value);
        if ($value === '') {
            return [];
        }
        // поле могли расширить с одного файла до нескольких: прежнее значение — просто имя
        if ($field->max === 1 || $value[0] !== '[') {
            return [$value];
        }
        $items = json_decode($value, true);
        if (!is_array($items) || array_filter($items, static fn(mixed $item): bool => !is_string($item) || $item === '')) {
            throw new UploadException('Некорректный список файлов', 400);
        }

        return array_values(array_unique($items));
    }

    private function config(Field $field, string $value): array
    {
        $settings = $this->uploader->settings;
        $isImage = $field->kind === Field::IMAGE;
        $library = $this->uploader->library;

        return [
            'field' => $this->uploader->sign($field),
            'kind' => $field->kind,
            'max' => $field->max,
            'items' => array_map(fn(string $item): array => $this->item($field, $item), self::split($field, $value)),
            'maxImage' => $settings->maxImageSize(),
            'maxFile' => $settings->maxFile,
            'maxVideo' => $settings->maxVideo,
            'partSize' => $settings->partSize(),
            'extensions' => $isImage ? ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'] : $settings->fileExtensions,
            'videoExtensions' => Settings::VIDEO_EXTENSIONS,
            'formats' => $isImage ? $settings->formats() : [],
            'library' => $library->isEnabled(),
            'libraryDelete' => $library->canDelete(),
            'remote' => $isImage && $settings->remote,
            'alt' => $isImage && $this->uploader->hasAlt(),
            'canCompress' => $isImage || $this->uploader->queue !== null,
        ];
    }

    private function item(Field $field, string $value): array
    {
        $settings = $this->uploader->settings;
        $name = $this->name($field, $value);
        $path = $this->path($field, $value);
        $job = $path !== null && $field->kind === Field::FILE && Settings::isVideo($name) ? $this->uploader->queue?->findByName($name) : null;
        $dir = $field->kind === Field::IMAGE ? $field->dir : '';
        $original = $path === null ? '' : ($this->uploader->getOriginalName($dir, $name) ?: $this->uploader->getOriginalName($dir, $job->original ?? ''));
        $item = [
            'value' => $value,
            'name' => $original !== '' ? $original : ($name ?? rawurldecode(basename($value))),
            'stored' => $path === null ? '' : $name,
            'own' => $path !== null,
            'url' => $name === null ? $value : null,
            'size' => $path === null ? 0 : (int)filesize($path),
        ];
        if ($name === null) {
            return $item;
        }
        if ($field->kind === Field::IMAGE) {
            return [
                'url' => $this->uploader->images->url($field->dir, $name),
                'preview' => $this->uploader->images->previewUrl($field->dir, $name),
                'alt' => $this->uploader->getAlt($field->dir, $name),
            ] + ($this->uploader->images->info($field->dir, $name) ?? []) + $item;
        }

        return [
            'url' => rtrim($settings->filesUrl, '/') . '/' . rawurlencode($name),
            'poster' => Settings::isVideo($name) ? $this->uploader->queue?->posterUrl($name) : null,
            'job' => $job?->isActive() ? $job->id : null,
        ] + $item;
    }

    private function path(Field $field, string $value): ?string
    {
        $name = $this->name($field, $value);
        if ($name === null) {
            return null;
        }
        if ($field->kind === Field::IMAGE) {
            try {
                return $this->uploader->images->find($field->dir, $name);
            } catch (UploadException) {
                return null;
            }
        }
        $path = $this->uploader->settings->filesDir . '/' . $name;

        return is_file($path) ? $path : null;
    }

    private static function escape(string $text): string
    {
        return htmlspecialchars($text, ENT_QUOTES);
    }
}
