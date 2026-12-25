<?php

namespace Simflex\Uploader\Tests\Support;

use Simflex\Uploader\Video\Process;

/**
 * Вместо ffmpeg: «сжатое» видео — $output байт, кадр — маленькая картинка
 */
class FakeFfmpeg extends Process
{
    public array $commands = [];
    public bool $fail = false;
    public float $resultDuration = 10;

    public function __construct(public int $output = 10)
    {
    }

    public function run(array $command, int $timeout): array
    {
        $this->commands[] = $command;
        $target = end($command);
        $code = $this->fail ? 1 : 0;

        if ($command[0] === 'ffprobe') {
            $duration = str_ends_with($target, '.part') ? $this->resultDuration : 10;
            return ['code' => $code, 'stderr' => 'сбой', 'stdout' => json_encode([
                'streams' => [['codec_type' => 'video', 'width' => 1280, 'height' => 720], ['codec_type' => 'audio']],
                'format' => ['duration' => (string)$duration],
            ])];
        }
        if ($code === 0) {
            str_ends_with($target, '.png') ? imagepng(imagecreatetruecolor(16, 16), $target) : file_put_contents($target, str_repeat('v', $this->output));
        }

        return ['code' => $code, 'stdout' => '', 'stderr' => 'сбой'];
    }
}
