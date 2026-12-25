<?php

namespace Simflex\Uploader\Video;

use Simflex\Uploader\Files;
use Simflex\Uploader\Settings;

/**
 * Где лежат ffmpeg и ffprobe и как их поставить, если на сервере их нет.
 * Порядок поиска: настройка → переменные FFMPEG_BINARY и FFPROBE_BINARY → папка ffmpegDir → PATH
 */
class Ffmpeg
{
    public const PROGRAMS = ['ffmpeg', 'ffprobe'];
    public const BUILD = 'b6.1.1';
    public const SOURCE = 'https://github.com/eugeneware/ffmpeg-static/releases/download/' . self::BUILD;

    /** SHA-256 архивов: обновляются вместе с BUILD */
    protected const CHECKSUMS = [
        'ffmpeg-linux-x64' => 'bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa',
        'ffprobe-linux-x64' => '25d9b6ccb05e3d9de9e04e31e2506d8dd7f9f0418981965ac6df12e8d3afd067',
        'ffmpeg-linux-arm64' => '754a678672298bc68156adff58aa7385a592c2b30b1d0ae8750c45c915c4bac0',
        'ffprobe-linux-arm64' => '2ab6aba60ee84412dff9188720703376cb4e7aaf7e0b5e43aa8249f2acae5bf8',
        'ffmpeg-darwin-x64' => '929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106',
        'ffprobe-darwin-x64' => 'd4da574d6e2e197bd259b47d69cf262df9e312af24ad960444f6d806d3d4c186',
        'ffmpeg-darwin-arm64' => '8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa',
        'ffprobe-darwin-arm64' => 'd986a8ec7b030899fe66a8a288ed809a3543338705a3ce178cfb85869c5d80be',
        'ffmpeg-win32-x64' => '8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77',
        'ffprobe-win32-x64' => 'f309e6223ad89d2fe54bccd420a7709b66fd27540674e92309578ed491a43c8d',
    ];

    public function __construct(
        private readonly string $dir,
        private readonly Process $process = new Process(),
        private readonly string $source = self::SOURCE,
    ) {
    }

    public static function find(Settings $settings, string $program): string
    {
        $setting = $settings->$program;
        if ($setting !== Settings::AUTO) {
            return $setting;
        }

        $local = $settings->ffmpegDir() . '/' . self::fileName($program);

        return getenv(strtoupper($program) . '_BINARY') ?: (is_file($local) ? $local : $program);
    }

    /**
     * Версия программы, null — не запускается
     */
    public function version(string $program): ?string
    {
        $result = $this->process->run([$program, '-version'], 20);

        return $result['code'] === 0 && preg_match('~version (\S+)~', $result['stdout'], $match) ? $match[1] : null;
    }

    /**
     * Скачивает ffmpeg и ffprobe для этой системы, сверяет контрольную сумму и пробует запустить
     *
     * @param callable(string $message): void $report
     */
    public function install(callable $report): void
    {
        $platform = static::platform();
        foreach (['curl_init', 'gzopen', 'proc_open'] as $function) {
            if (!function_exists($function)) {
                throw new \RuntimeException("В PHP недоступна функция $function");
            }
        }

        $dir = Files::makeDir($this->dir);
        foreach (self::PROGRAMS as $program) {
            $checksum = static::checksum("$program-$platform") ?? throw new \RuntimeException("Готовой сборки для $platform нет, поставьте ffmpeg средствами системы");
            $target = $dir . self::fileName($program);
            $archive = "$target.gz.tmp";
            // Windows запускает только файлы с расширением .exe
            $unpacked = $dir . 'new-' . self::fileName($program);

            try {
                $report("Скачиваю $program для $platform");
                $this->download("{$this->source}/$program-$platform.gz", $archive);
                if (!hash_equals($checksum, (string)hash_file('sha256', $archive))) {
                    throw new \RuntimeException("Контрольная сумма $program не совпала, файл не установлен");
                }
                self::unpack($archive, $unpacked);
                chmod($unpacked, 0755);
                $version = $this->version($unpacked) ?? throw new \RuntimeException("$program скачан, но не запускается на этом сервере");
                if (!rename($unpacked, $target)) {
                    throw new \RuntimeException("Не удалось сохранить $target");
                }
                $report("$program $version: $target");
            } finally {
                foreach ([$archive, $unpacked] as $file) {
                    is_file($file) && unlink($file);
                }
            }
        }
    }

    public static function fileName(string $program): string
    {
        return $program . (PHP_OS_FAMILY === 'Windows' ? '.exe' : '');
    }

    public static function platform(): string
    {
        $system = match (PHP_OS_FAMILY) {
            'Windows' => 'win32',
            'Darwin' => 'darwin',
            default => strtolower(PHP_OS_FAMILY),
        };
        $machine = strtolower(php_uname('m'));

        return $system . '-' . match ($machine) {
            'x86_64', 'amd64' => 'x64',
            'aarch64', 'arm64' => 'arm64',
            default => $machine,
        };
    }

    protected static function checksum(string $build): ?string
    {
        return self::CHECKSUMS[$build] ?? null;
    }

    private function download(string $url, string $target): void
    {
        $file = fopen($target, 'wb') ?: throw new \RuntimeException("Нет доступа к $target");
        $curl = curl_init($url);
        $protocol = str_starts_with($this->source, 'https:') ? CURLPROTO_HTTPS : CURLPROTO_HTTP;
        curl_setopt_array($curl, [
            CURLOPT_FILE => $file,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 5,
            CURLOPT_PROTOCOLS => $protocol,
            CURLOPT_REDIR_PROTOCOLS => $protocol,
            CURLOPT_FAILONERROR => true,
            CURLOPT_CONNECTTIMEOUT => 15,
            CURLOPT_TIMEOUT => 900,
            CURLOPT_USERAGENT => 'SimflexUploader',
        ]);
        $ok = curl_exec($curl);
        $error = curl_error($curl);
        fclose($file);
        if (!$ok) {
            throw new \RuntimeException("Не удалось скачать $url: $error");
        }
    }

    private static function unpack(string $archive, string $target): void
    {
        $in = gzopen($archive, 'rb');
        $out = fopen($target, 'wb');
        if (!$in || !$out) {
            throw new \RuntimeException("Не удалось распаковать $archive");
        }
        $ok = stream_copy_to_stream($in, $out);
        gzclose($in);
        if (!fclose($out) || !$ok) {
            throw new \RuntimeException("Не удалось распаковать $archive");
        }
    }
}
