<?php

namespace Simflex\Uploader;

/**
 * Картинки полей: imagesDir/<папка поля>/raw — исходник, рядом папки копий из настройки sizes.
 * Принимает JPG, PNG, GIF, WebP и AVIF по содержимому, а не по имени. SVG не принимается: внутри может быть скрипт
 */
class ImageStore
{
    private const TYPES = [IMAGETYPE_JPEG => 'jpg', IMAGETYPE_PNG => 'png', IMAGETYPE_GIF => 'gif', IMAGETYPE_WEBP => 'webp', IMAGETYPE_AVIF => 'avif'];
    private const NOT_IMAGE = 'Это не изображение. Подойдут JPG, PNG, WebP, AVIF или GIF';
    private const BOX = '2000x10000';
    private const MEMORY = 512 * 1024 * 1024;

    public function __construct(private readonly Settings $settings)
    {
    }

    /**
     * @param bool $compress Уменьшить и сжать; если файл от этого не станет меньше, он останется прежним
     * @param string|null $format Перевести в формат из Settings::formats(); анимация остаётся как есть
     * @return array{name: string, format: string, width: int, height: int, size_before: int, size_after: int, saved_percent: int}
     */
    public function store(string $source, string $dir, bool $compress, ?string $format = null): array
    {
        if ($format !== null && !in_array($format, $this->settings->formats(), true)) {
            throw new UploadException('Этот формат не поддерживается', 400);
        }
        $info = @getimagesize($source);
        $type = self::TYPES[$info[2] ?? 0] ?? throw new UploadException(self::NOT_IMAGE);
        [$width, $height] = $info;
        if ($width < 1 || $height < 1) {
            throw new UploadException(self::NOT_IMAGE);
        }
        if ($width * $height > $this->settings->maxPixels) {
            throw new UploadException("Картинка слишком большая: $width × $height точек");
        }

        $animated = self::isAnimated($source, $type);
        $image = $this->decode($source, $type, $width, $height);
        if (!$image && !$animated) {
            throw new UploadException('Картинка повреждена');
        }

        $sizeBefore = (int)filesize($source);
        $base = Files::makeDir($this->settings->imagesDir . '/' . $dir);
        $id = bin2hex(random_bytes(10));
        $written = [];

        try {
            $raw = null;
            $target = $format ?? ($compress ? 'webp' : $type);
            $forced = $format !== null && $format !== $type;
            $resized = $compress && $image ? $this->resize($image, self::BOX) : $image;
            // WebP и AVIF обычно уже сжаты: повторно — только если картинку есть куда уменьшать
            $useful = $compress && (!in_array($type, ['webp', 'avif'], true) || $resized !== $image);
            if ($image && !$animated && ($forced || $useful)) {
                $raw = Files::makeDir($base . 'raw') . "$id.$target";
                $written[] = $raw;
                $this->encode($resized, $raw, $target);
                if ($forced || filesize($raw) < $sizeBefore) {
                    $type = $target;
                    $image = $resized;
                } else {
                    unlink(array_pop($written));
                    $raw = null;
                }
            }

            $name = "$id.$type";
            if ($raw === null) {
                $raw = Files::makeDir($base . 'raw') . $name;
                $written[] = $raw;
                $this->copy($source, $raw);
            }
            foreach ($this->settings->sizes as $size => $box) {
                $target = Files::makeDir($base . $size) . $name;
                $written[] = $target;
                // покадровую анимацию GD не сохраняет: уменьшать можно только в неподвижную миниатюру
                if (!$image || ($animated && $size !== 'preview')) {
                    $this->copy($source, $target);
                } else {
                    $this->encode($this->resize($image, $box), $target, $type);
                }
            }
        } catch (\Throwable $e) {
            array_map(static fn(string $file) => @unlink($file), $written);
            throw $e;
        }

        $sizeAfter = (int)filesize($raw);

        return [
            'name' => $name,
            'format' => $type,
            'width' => $image ? imagesx($image) : $width,
            'height' => $image ? imagesy($image) : $height,
            'size_before' => $sizeBefore,
            'size_after' => $sizeAfter,
            'saved_percent' => max(0, (int)round(100 - $sizeAfter * 100 / $sizeBefore)),
        ];
    }

    /**
     * Сжатая или переведённая в другой формат копия под новым именем. Прежняя картинка остаётся: на неё ссылается
     * сохранённая запись, пока форму не отправят
     */
    public function convert(string $dir, string $name, bool $compress, ?string $format = null): array
    {
        $file = $this->find($dir, $name);
        $before = Settings::extension($name);
        $result = $this->store($file, $dir, $compress, $format);
        if ($format !== null && $format !== $result['format']) {
            $this->delete($dir, $result['name']);
            throw new UploadException('Анимированную картинку нельзя перевести в другой формат');
        }
        if ($result['size_after'] >= $result['size_before'] && $result['format'] === self::same($before)) {
            $this->delete($dir, $result['name']);
            $result['name'] = $name;
        }

        return $result;
    }

    /**
     * @return array{size: int, width: int, height: int}|null null — картинки нет на диске
     */
    public function info(string $dir, string $name): ?array
    {
        try {
            $file = $this->find($dir, $name);
        } catch (UploadException) {
            return null;
        }
        [$width, $height] = @getimagesize($file) ?: [0, 0];

        return ['size' => (int)filesize($file), 'width' => $width, 'height' => $height];
    }

    /**
     * Полный путь к исходнику; у старых картинок его может не быть, тогда — к самой большой копии
     */
    public function find(string $dir, string $name): string
    {
        new Field(Field::IMAGE, $dir);
        foreach (Files::isPlainName($name) ? ['raw', ...array_keys($this->settings->sizes)] : [] as $size) {
            $file = $this->settings->imagesDir . "/$dir$size/$name";
            if (is_file($file)) {
                return $file;
            }
        }

        throw new UploadException('Картинка не найдена', 404);
    }

    /**
     * Удаляет картинку вместе с копиями. Проверить, что она больше нигде не используется, должен вызывающий
     */
    public function delete(string $dir, string $name): void
    {
        new Field(Field::IMAGE, $dir);
        if (!Files::isPlainName($name)) {
            return;
        }
        foreach (['raw', ...array_keys($this->settings->sizes)] as $size) {
            $file = $this->settings->imagesDir . "/$dir$size/$name";
            is_file($file) && unlink($file);
        }
    }

    public function url(string $dir, string $name, string $size = 'source'): string
    {
        return rtrim($this->settings->imagesUrl, '/') . "/$dir$size/" . rawurlencode($name);
    }

    /**
     * Адрес миниатюры: копия preview, а если сайт её не делает — основная
     */
    public function previewUrl(string $dir, string $name): string
    {
        return $this->url($dir, $name, isset($this->settings->sizes['preview']) ? 'preview' : 'source');
    }

    public function encode(\GdImage $image, string $file, string $type): void
    {
        $tmp = $file . '.tmp';
        $ok = match ($type) {
            'jpg' => imagejpeg(self::flatten($image), $tmp, 88),
            'png' => imagepng($image, $tmp),
            'gif' => imagegif($image, $tmp),
            'webp' => imagewebp($image, $tmp, $this->settings->webpQuality),
            'avif' => imageavif($image, $tmp, $this->settings->avifQuality),
            default => throw new \InvalidArgumentException("Неизвестный формат $type"),
        };
        clearstatcache(true, $tmp);
        if (!$ok || !is_file($tmp) || !filesize($tmp) || !rename($tmp, $file)) {
            @unlink($tmp);
            throw new \RuntimeException("Не удалось сохранить $file");
        }
    }

    private function decode(string $file, string $type, int $width, int $height): ?\GdImage
    {
        $this->reserveMemory($width * $height);
        $image = match ($type) {
            'jpg' => @imagecreatefromjpeg($file),
            'png' => @imagecreatefrompng($file),
            'gif' => @imagecreatefromgif($file),
            'webp' => @imagecreatefromwebp($file),
            'avif' => function_exists('imagecreatefromavif') ? @imagecreatefromavif($file) : null,
            default => null,
        };
        if (!$image) {
            return null;
        }

        imagepalettetotruecolor($image);
        imagealphablending($image, false);
        imagesavealpha($image, true);

        return $type === 'jpg' ? self::orient($image, JpegOrientation::read($file)) : $image;
    }

    private function resize(\GdImage $image, string $box): \GdImage
    {
        [$boxW, $boxH, $crop] = array_map('intval', explode('x', $box)) + [2 => 0];
        $width = $srcW = imagesx($image);
        $height = $srcH = imagesy($image);

        if ($crop) {
            $srcW = max(1, min($width, (int)round($height * $boxW / $boxH)));
            $srcH = max(1, min($height, (int)round($width * $boxH / $boxW)));
            [$newW, $newH] = [$boxW, $boxH];
        } else {
            $scale = min(1, $boxW / $width, $boxH / $height);
            if ($scale >= 1) {
                return $image;
            }
            $newW = max(1, (int)round($width * $scale));
            $newH = max(1, (int)round($height * $scale));
        }

        $result = imagecreatetruecolor($newW, $newH);
        imagealphablending($result, false);
        imagesavealpha($result, true);
        imagecopyresampled($result, $image, 0, 0, intdiv($width - $srcW, 2), intdiv($height - $srcH, 2), $newW, $newH, $srcW, $srcH);

        return $result;
    }

    /**
     * JPG не хранит прозрачность: без подложки она стала бы чёрной
     */
    private static function flatten(\GdImage $image): \GdImage
    {
        $result = imagecreatetruecolor(imagesx($image), imagesy($image));
        imagefill($result, 0, 0, 0xFFFFFF);
        imagecopy($result, $image, 0, 0, 0, 0, imagesx($image), imagesy($image));

        return $result;
    }

    private static function same(string $extension): string
    {
        return $extension === 'jpeg' ? 'jpg' : $extension;
    }

    private static function orient(\GdImage $image, int $orientation): \GdImage
    {
        if (in_array($orientation, [2, 4, 5, 7], true)) {
            imageflip($image, $orientation === 4 ? IMG_FLIP_VERTICAL : IMG_FLIP_HORIZONTAL);
        }
        $angle = match ($orientation) {
            3 => 180,
            6, 7 => -90,
            5, 8 => 90,
            default => 0,
        };

        return $angle ? (imagerotate($image, $angle, 0) ?: $image) : $image;
    }

    private static function isAnimated(string $file, string $type): bool
    {
        if ($type === 'gif') {
            $in = fopen($file, 'rb');
            for ($frames = 0, $tail = ''; $in && $frames < 2 && !feof($in); $tail = substr($data, -9)) {
                $data = $tail . fread($in, 1 << 20);
                $frames += preg_match_all('~\x00\x21\xF9\x04.{4}\x00[\x2C\x21]~s', $data);
            }
            $in && fclose($in);

            return $frames > 1;
        }
        if ($type === 'webp') {
            $head = (string)file_get_contents($file, false, null, 0, 21);

            return substr($head, 12, 4) === 'VP8X' && (ord($head[20] ?? "\0") & 2) !== 0;
        }
        if ($type === 'avif') {
            return file_get_contents($file, false, null, 8, 4) === 'avis';
        }

        return false;
    }

    private function reserveMemory(int $pixels): void
    {
        $limit = Settings::iniBytes((string)ini_get('memory_limit'));
        if ($limit > 0 && $limit < self::MEMORY) {
            ini_set('memory_limit', (string)self::MEMORY);
            $limit = Settings::iniBytes((string)ini_get('memory_limit'));
        }
        // GD держит 4 байта на точку: картинка и её копия при повороте или уменьшении
        if ($limit > 0 && memory_get_usage() + $pixels * 8 * 1.1 > $limit) {
            throw new UploadException('Картинка слишком большая для сервера, уменьшите её');
        }
    }

    private function copy(string $source, string $target): void
    {
        if (!copy($source, $target)) {
            throw new \RuntimeException("Не удалось сохранить $target");
        }
    }
}
