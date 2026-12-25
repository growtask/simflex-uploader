<?php

namespace Simflex\Uploader\Tests\Support;

use Simflex\Uploader\Settings;

abstract class TestCase extends \PHPUnit\Framework\TestCase
{
    protected string $root;

    protected function setUp(): void
    {
        $this->root = sys_get_temp_dir() . '/simflex-uploader-' . bin2hex(random_bytes(6));
        mkdir($this->root);
    }

    protected function tearDown(): void
    {
        self::remove($this->root);
    }

    protected function settings(array $extra = []): Settings
    {
        return Settings::fromArray($extra + [
            'imagesDir' => $this->root . '/uf/images',
            'filesDir' => $this->root . '/uf/files',
            'tmpDir' => $this->root . '/tmp',
            'secret' => 'test-secret-0123456789',
            'ffmpeg' => 'ffmpeg',
            'ffprobe' => 'ffprobe',
        ]);
    }

    protected function put(string $path, string $content): string
    {
        $file = $this->root . '/' . $path;
        is_dir(dirname($file)) || mkdir(dirname($file), 0755, true);
        file_put_contents($file, $content);

        return $file;
    }

    /**
     * Картинка из четырёх цветных четвертей: красная, зелёная / синяя, белая
     */
    protected function image(string $path, string $type = 'png', int $width = 200, int $height = 100): string
    {
        $file = $this->put($path, '');
        $image = imagecreatetruecolor($width, $height);
        $halfW = intdiv($width, 2);
        $halfH = intdiv($height, 2);
        imagefilledrectangle($image, 0, 0, $halfW - 1, $halfH - 1, 0xFF0000);
        imagefilledrectangle($image, $halfW, 0, $width, $halfH - 1, 0x00FF00);
        imagefilledrectangle($image, 0, $halfH, $halfW - 1, $height, 0x0000FF);
        imagefilledrectangle($image, $halfW, $halfH, $width, $height, 0xFFFFFF);
        match ($type) {
            'png' => imagepng($image, $file),
            'jpg' => imagejpeg($image, $file, 95),
            'gif' => imagegif($image, $file),
            'webp' => imagewebp($image, $file, 90),
        };

        return $file;
    }

    /**
     * @return string[] пути файлов внутри $dir
     */
    protected function files(string $dir): array
    {
        if (!is_dir("{$this->root}/$dir")) {
            return [];
        }
        $files = [];
        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator("{$this->root}/$dir", \FilesystemIterator::SKIP_DOTS)) as $file) {
            $files[] = str_replace('\\', '/', substr($file->getPathname(), strlen("{$this->root}/$dir") + 1));
        }
        sort($files);

        return $files;
    }

    private static function remove(string $dir): void
    {
        foreach (array_diff(scandir($dir), ['.', '..']) as $name) {
            is_dir("$dir/$name") ? self::remove("$dir/$name") : unlink("$dir/$name");
        }
        rmdir($dir);
    }
}
