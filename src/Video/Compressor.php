<?php

namespace Simflex\Uploader\Video;

use Simflex\Uploader\Files;
use Simflex\Uploader\ImageStore;
use Simflex\Uploader\Settings;

/**
 * ffmpeg: сжатие в MP4 (H.264, не больше 1080p, AAC) и обложка. Сжатие долгое, вызывается только из очереди
 */
class Compressor
{
    private const CRF = 26;
    private const LONG_SIDE = 1920;
    private const SHORT_SIDE = 1080;
    private const THREADS = 2;
    private const TIMEOUT = 3600;

    public function __construct(private readonly Settings $settings, private readonly Process $process = new Process())
    {
    }

    /**
     * @return array{width: int, height: int, duration: float, audio: bool} Размеры с учётом поворота
     */
    public function probe(string $file): array
    {
        $data = json_decode($this->exec([
            Ffmpeg::find($this->settings, 'ffprobe'), '-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', $file,
        ], 60), true);

        $video = null;
        $audio = false;
        foreach ($data['streams'] ?? [] as $stream) {
            $type = $stream['codec_type'] ?? '';
            if ($type === 'video' && !$video && empty($stream['disposition']['attached_pic'])) {
                $video = $stream;
            }
            $audio = $audio || $type === 'audio';
        }
        if (empty($video['width']) || empty($video['height'])) {
            throw new \RuntimeException("В файле нет видео: $file");
        }

        $rotation = (int)($video['tags']['rotate'] ?? 0);
        foreach ($video['side_data_list'] ?? [] as $side) {
            $rotation = (int)($side['rotation'] ?? $rotation);
        }
        $size = [(int)$video['width'], (int)$video['height']];
        [$width, $height] = abs($rotation) % 180 === 90 ? array_reverse($size) : $size;

        return [
            'width' => $width,
            'height' => $height,
            'duration' => (float)($data['format']['duration'] ?? $video['duration'] ?? 0),
            'audio' => $audio,
        ];
    }

    /**
     * Сжимает $source в $target. Исходник заменяется, только если результат меньше и не обрезан
     *
     * @return int|null Новый размер, null — сжатие не дало выигрыша, $target не создан
     */
    public function compress(string $source, string $target): ?int
    {
        $info = $this->probe($source);
        $tmp = $target . '.' . bin2hex(random_bytes(4)) . '.part';

        try {
            $this->exec($this->command($source, $tmp, $info), self::TIMEOUT);
            $result = $this->probe($tmp);
            if ($info['duration'] > 0 && abs($result['duration'] - $info['duration']) > max(1.0, $info['duration'] * 0.02)) {
                throw new \RuntimeException("Длительность не совпала: {$result['duration']} вместо {$info['duration']} с");
            }

            clearstatcache();
            $size = (int)filesize($tmp);
            if ($size >= filesize($source)) {
                return null;
            }
            if (!rename($tmp, $target)) {
                throw new \RuntimeException("Не удалось сохранить $target");
            }

            return $size;
        } finally {
            is_file($tmp) && unlink($tmp);
        }
    }

    /**
     * Обложка: кадр на первой секунде, у коротких роликов — в середине
     */
    public function makePoster(string $video, string $poster): void
    {
        $duration = $this->probe($video)['duration'];
        $second = $duration > 0 && $duration < 2 ? $duration / 2 : 1;
        $frame = Files::makeDir($this->settings->tmpDir . '/frames', 0700) . Files::randomName('png');

        try {
            $this->exec([
                Ffmpeg::find($this->settings, 'ffmpeg'), '-v', 'error', '-nostdin', '-y', '-ss', sprintf('%.3F', $second), '-i', $video,
                '-frames:v', '1', '-vf', $this->scale(false), $frame,
            ], 60);
            $image = @imagecreatefrompng($frame) ?: throw new \RuntimeException("Не удалось прочитать кадр $video");
            (new ImageStore($this->settings))->encode($image, $poster, 'webp');
        } finally {
            is_file($frame) && unlink($frame);
        }
    }

    private function command(string $source, string $target, array $info): array
    {
        $audio = $info['audio'];

        return [
            Ffmpeg::find($this->settings, 'ffmpeg'), '-v', 'error', '-nostdin', '-y', '-i', $source,
            '-map', '0:v:0', ...($audio ? ['-map', '0:a:0'] : []),
            '-vf', $this->scale($info['height'] > $info['width']),
            '-c:v', 'libx264', '-preset', 'medium', '-crf', (string)self::CRF, '-pix_fmt', 'yuv420p', '-threads', (string)self::THREADS,
            ...($audio ? ['-c:a', 'aac', '-b:a', '128k'] : []),
            '-movflags', '+faststart', '-f', 'mp4', $target,
        ];
    }

    /**
     * Вписать без увеличения; стороны чётные — требование H.264
     */
    private function scale(bool $portrait): string
    {
        [$width, $height] = $portrait ? [self::SHORT_SIDE, self::LONG_SIDE] : [self::LONG_SIDE, self::SHORT_SIDE];

        return "scale=w='min($width,iw)':h='min($height,ih)':force_original_aspect_ratio=decrease,"
            . "scale='max(2,trunc(iw/2)*2)':'max(2,trunc(ih/2)*2)'";
    }

    private function exec(array $command, int $timeout): string
    {
        $result = $this->process->run($command, $timeout);
        if ($result['code'] !== 0) {
            throw new \RuntimeException(basename($command[0]) . ": код {$result['code']}, {$result['stderr']}");
        }

        return $result['stdout'];
    }
}
