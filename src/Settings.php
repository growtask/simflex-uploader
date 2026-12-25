<?php

namespace Simflex\Uploader;

/**
 * Настройки сервера. Папки — полные пути; $tmpDir должна быть недоступна из браузера
 */
final class Settings
{
    public const AUTO = 'auto';

    public const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mov', 'webm', 'avi', 'mkv', 'flv', 'wmv', '3gp'];

    public const FILE_EXTENSIONS = [
        'jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp',
        'mp3', 'wav', 'ogg', 'flac', 'm4a',
        'pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'xls', 'xlsx', 'csv', 'ods', 'ppt', 'pptx', 'odp',
        'zip', 'rar', '7z', 'tar', 'gz',
        ...self::VIDEO_EXTENSIONS,
    ];

    public const FORMATS = ['webp', 'avif', 'jpg', 'png'];

    /** Эти расширения сервер или браузер могут выполнить, разрешить их нельзя */
    public const FORBIDDEN_EXTENSIONS = [
        'php', 'php3', 'php4', 'php5', 'php7', 'php8', 'phtml', 'pht', 'phps', 'phar', 'inc', 'htaccess', 'htpasswd', 'ini',
        'cgi', 'pl', 'py', 'sh', 'asp', 'aspx', 'jsp', 'shtml', 'exe', 'bat', 'cmd', 'html', 'htm', 'xhtml', 'xml', 'svg', 'js',
    ];

    /**
     * @param string $secret Ключ подписи полей, не короче 16 символов
     * @param string $libraryDir Корень библиотеки файлов, пусто — выбор из библиотеки выключен
     * @param array<string, string> $sizes Папка копии => «ШxВ» (вписать) или «ШxВx1» (обрезать по центру)
     * @param string $libraryUrl Адрес этой же папки на сайте
     * @param int $maxPixels Наибольшая площадь картинки: защита от маленького файла с огромной картинкой
     * @param string[] $fileExtensions Разрешённые расширения файлов
     * @param string $ffmpeg Путь к программе или auto — найти (Video\Ffmpeg)
     * @param string $ffmpegDir Куда её ставит bin/uploader-ffmpeg, по умолчанию — tmpDir/ffmpeg
     * @param string[] $formats В какие форматы можно переводить картинки: часть FORMATS
     */
    public function __construct(
        public readonly string $imagesDir,
        public readonly string $filesDir,
        public readonly string $tmpDir,
        public readonly string $secret,
        public readonly string $imagesUrl = '/uf/images',
        public readonly string $filesUrl = '/uf/files',
        public readonly string $libraryDir = '',
        public readonly bool $remote = true,
        public readonly int $chunkSize = 5 * 1024 * 1024,
        public readonly int $maxImage = 20 * 1024 * 1024,
        public readonly int $maxFile = 50 * 1024 * 1024,
        public readonly int $maxVideo = 500 * 1024 * 1024,
        public readonly int $maxPixels = 60_000_000,
        public readonly array $sizes = ['source' => '2000x10000', 'preview' => '90x90'],
        public readonly int $webpQuality = 88,
        public readonly array $fileExtensions = self::FILE_EXTENSIONS,
        public readonly string $ffmpeg = self::AUTO,
        public readonly string $ffprobe = self::AUTO,
        private readonly string $ffmpegDir = '',
        public readonly string $libraryUrl = '/uf',
        public readonly int $avifQuality = 60,
        private readonly array $formats = self::FORMATS,
    ) {
        foreach (['imagesDir', 'filesDir', 'tmpDir'] as $key) {
            if ($this->$key === '') {
                throw new \InvalidArgumentException("Не задана настройка $key");
            }
        }
        if (strlen($secret) < 16) {
            throw new \InvalidArgumentException('Ключ secret короче 16 символов');
        }
        if ($chunkSize < 1 || $maxImage < 1 || $maxFile < 1 || $maxVideo < 1) {
            throw new \InvalidArgumentException('Размеры должны быть больше нуля');
        }
        if ($bad = array_intersect(array_map('strtolower', $fileExtensions), self::FORBIDDEN_EXTENSIONS)) {
            throw new \InvalidArgumentException('Нельзя разрешить расширения: ' . implode(', ', $bad));
        }
        if ($bad = array_diff($formats, self::FORMATS)) {
            throw new \InvalidArgumentException('Неизвестные форматы: ' . implode(', ', $bad));
        }
        foreach ($sizes as $dir => $size) {
            if (!preg_match('~^[a-z0-9_-]+$~i', (string)$dir) || $dir === 'raw' || !preg_match('~^[1-9]\d*x[1-9]\d*(x1)?$~', $size)) {
                throw new \InvalidArgumentException("Некорректный размер $dir: $size");
            }
        }
    }

    /**
     * Неизвестный ключ — ошибка PHP: защита от опечаток
     */
    public static function fromArray(array $settings): self
    {
        return new self(...$settings);
    }

    public function ffmpegDir(): string
    {
        return $this->ffmpegDir !== '' ? $this->ffmpegDir : $this->tmpDir . '/ffmpeg';
    }

    /**
     * Форматы, в которые этот сервер умеет переводить картинки: AVIF есть не в каждой сборке PHP
     *
     * @return string[]
     */
    public function formats(): array
    {
        $avif = function_exists('imageavif') && !empty(gd_info()['AVIF Support']);

        return array_values(array_filter($this->formats, static fn(string $format): bool => $format !== 'avif' || $avif));
    }

    public static function extension(string $name): string
    {
        return strtolower(pathinfo($name, PATHINFO_EXTENSION));
    }

    public static function isVideo(string $name): bool
    {
        return in_array(self::extension($name), self::VIDEO_EXTENSIONS, true);
    }

    public function maxSizeFor(string $name): int
    {
        return self::isVideo($name) ? $this->maxVideo : $this->maxFile;
    }

    /**
     * Картинка приходит одним запросом: её ограничивает и PHP
     */
    public function maxImageSize(): int
    {
        $limits = array_filter([
            $this->maxImage,
            self::iniBytes((string)ini_get('upload_max_filesize')),
            self::iniBytes((string)ini_get('post_max_size')),
        ], static fn(int $bytes): bool => $bytes > 0);

        return min($limits);
    }

    /**
     * Размер одной части: не больше, чем принимает PHP (запас в post_max_size — на остальные поля запроса)
     */
    public function partSize(): int
    {
        $file = self::iniBytes((string)ini_get('upload_max_filesize'));
        $post = self::iniBytes((string)ini_get('post_max_size'));

        return min($this->chunkSize, $file > 0 ? $file : PHP_INT_MAX, $post > 0 ? max(1, $post - 64 * 1024) : PHP_INT_MAX);
    }

    public static function iniBytes(string $value): int
    {
        $value = trim($value);
        $number = (int)$value;

        return match (strtolower(substr($value, -1))) {
            'g' => $number * 1024 ** 3,
            'm' => $number * 1024 ** 2,
            'k' => $number * 1024,
            default => $number,
        };
    }
}
