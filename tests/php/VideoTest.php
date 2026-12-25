<?php

namespace Simflex\Uploader\Tests;

use Simflex\Uploader\Settings;
use Simflex\Uploader\Tests\Support\TestCase;
use Simflex\Uploader\Video\Compressor;
use Simflex\Uploader\Video\Ffmpeg;
use Simflex\Uploader\Video\Process;

/**
 * Настоящий ffmpeg: из FFMPEG_BINARY и FFPROBE_BINARY или PATH, без него пропускается
 */
class VideoTest extends TestCase
{
    private Settings $real;
    private Compressor $compressor;

    protected function setUp(): void
    {
        parent::setUp();
        $this->real = $this->settings(['ffmpeg' => Settings::AUTO, 'ffprobe' => Settings::AUTO]);
        foreach (Ffmpeg::PROGRAMS as $program) {
            if ((new Ffmpeg(''))->version(Ffmpeg::find($this->real, $program)) === null) {
                $this->markTestSkipped("$program не найден");
            }
        }
        $this->compressor = new Compressor($this->real);
    }

    private function video(string $name, string $size, int $seconds, bool $audio): string
    {
        $file = $this->put($name, '');
        $sound = $audio ? ['-f', 'lavfi', '-i', "sine=duration=$seconds"] : [];
        $result = (new Process())->run([
            Ffmpeg::find($this->real, 'ffmpeg'), '-v', 'error', '-y', '-f', 'lavfi', '-i', "testsrc2=size=$size:rate=10:duration=$seconds",
            ...$sound, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '1', $file,
        ], 40);
        $this->assertSame(0, $result['code'], $result['stderr']);

        return $file;
    }

    public function testCompressesAndScalesDown(): void
    {
        $source = $this->video('big.mov', '2560x1440', 2, true);
        $size = $this->compressor->compress($source, $this->root . '/out.mp4');
        $this->assertSame(filesize($this->root . '/out.mp4'), $size);
        $this->assertLessThan(filesize($source), $size);
        $info = $this->compressor->probe($this->root . '/out.mp4');
        $this->assertSame([1920, 1080, true], [$info['width'], $info['height'], $info['audio']]);
    }

    public function testPortraitWithoutSound(): void
    {
        $this->compressor->compress($this->video('tall.mov', '1440x2560', 1, false), $this->root . '/out.mp4');
        $info = $this->compressor->probe($this->root . '/out.mp4');
        $this->assertSame([1080, 1920, false], [$info['width'], $info['height'], $info['audio']]);
    }

    public function testPhoneVideoIsTurned(): void
    {
        // телефон пишет кадр лёжа и отметку о повороте
        $flat = $this->video('flat.mp4', '1280x720', 1, false);
        $phone = $this->put('phone.mov', '');
        $result = (new Process())->run([
            Ffmpeg::find($this->real, 'ffmpeg'), '-v', 'error', '-y', '-display_rotation', '90', '-i', $flat, '-c', 'copy', $phone,
        ], 40);
        $this->assertSame(0, $result['code'], $result['stderr']);
        $info = $this->compressor->probe($phone);
        $this->assertSame([720, 1280], [$info['width'], $info['height']]);

        $this->compressor->compress($phone, $this->root . '/out.mp4');
        $info = $this->compressor->probe($this->root . '/out.mp4');
        $this->assertSame([720, 1280], [$info['width'], $info['height']]);
        $this->compressor->makePoster($phone, $this->root . '/poster.webp');
        $this->assertGreaterThan(getimagesize($this->root . '/poster.webp')[0], getimagesize($this->root . '/poster.webp')[1]);
    }

    public function testPoster(): void
    {
        $this->compressor->makePoster($this->video('short.mp4', '320x240', 1, false), $this->root . '/poster.webp');
        $this->assertSame([320, 240, IMAGETYPE_WEBP], array_slice(getimagesize($this->root . '/poster.webp'), 0, 3));
    }

    public function testNotVideo(): void
    {
        $this->expectException(\RuntimeException::class);
        $this->compressor->probe($this->put('a.mp4', 'не видео'));
    }
}
