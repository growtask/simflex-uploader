<?php

namespace Simflex\Uploader\Tests;

use Simflex\Uploader\Settings;
use Simflex\Uploader\Tests\Support\TestCase;
use Simflex\Uploader\Video\Ffmpeg;
use Simflex\Uploader\Video\Process;

class FfmpegTest extends TestCase
{
    private mixed $server = null;
    private string|false $binary;

    protected function setUp(): void
    {
        parent::setUp();
        $this->binary = getenv('FFMPEG_BINARY');
        putenv('FFMPEG_BINARY');
    }

    protected function tearDown(): void
    {
        putenv('FFMPEG_BINARY' . ($this->binary === false ? '' : '=' . $this->binary));
        if ($this->server) {
            proc_terminate($this->server);
            proc_close($this->server);
        }
        parent::tearDown();
    }

    public function testSearchOrder(): void
    {
        $auto = $this->settings(['ffmpeg' => Settings::AUTO, 'ffmpegDir' => $this->root . '/bin']);
        $this->assertSame('ffmpeg', Ffmpeg::find($auto, 'ffmpeg'));
        $local = $this->put('bin/' . Ffmpeg::fileName('ffmpeg'), 'x');
        $this->assertSame($local, Ffmpeg::find($auto, 'ffmpeg'));
        putenv('FFMPEG_BINARY=/opt/ffmpeg');
        $this->assertSame('/opt/ffmpeg', Ffmpeg::find($auto, 'ffmpeg'));
        $this->assertSame('/own/ffmpeg', Ffmpeg::find($this->settings(['ffmpeg' => '/own/ffmpeg']), 'ffmpeg'));
    }

    private function installer(array $checksums, bool $runs = true): Ffmpeg
    {
        $socket = stream_socket_server('tcp://127.0.0.1:0');
        $port = (int)substr(strrchr(stream_socket_get_name($socket, false), ':'), 1);
        fclose($socket);
        is_dir($this->root . '/www') || mkdir($this->root . '/www');
        $log = ['file', $this->root . '/server.log', 'a'];
        $this->server = proc_open([PHP_BINARY, '-S', "127.0.0.1:$port", '-t', $this->root . '/www'], [1 => $log, 2 => $log], $pipes);
        for ($i = 0; $i < 100 && !@fsockopen('127.0.0.1', $port); $i++) {
            usleep(50_000);
        }

        $process = new class ($runs) extends Process {
            public function __construct(private readonly bool $runs)
            {
            }

            public function run(array $command, int $timeout): array
            {
                return ['code' => $this->runs ? 0 : 126, 'stdout' => 'x version 6.1.1-static Copyright', 'stderr' => ''];
            }
        };
        FakeBuild::$sums = $checksums;

        return new FakeBuild($this->root . '/bin', $process, "http://127.0.0.1:$port");
    }

    private function publish(): array
    {
        $sums = [];
        foreach (Ffmpeg::PROGRAMS as $program) {
            $archive = $this->put("www/$program-test.gz", gzencode("binary $program"));
            $sums["$program-test"] = hash_file('sha256', $archive);
        }

        return $sums;
    }

    public function testInstall(): void
    {
        $messages = [];
        $this->installer($this->publish())->install(function (string $message) use (&$messages): void {
            $messages[] = $message;
        });
        $names = array_map(Ffmpeg::fileName(...), Ffmpeg::PROGRAMS);
        $this->assertSame($names, $this->files('bin'));
        $this->assertSame('binary ffmpeg', file_get_contents($this->root . '/bin/' . $names[0]));
        $this->assertStringContainsString('6.1.1', implode($messages));
    }

    private function assertNotInstalled(Ffmpeg $installer, string $message): void
    {
        try {
            $installer->install(static fn() => null);
            $this->fail('Установлено');
        } catch (\RuntimeException $e) {
            $this->assertStringContainsString($message, $e->getMessage());
            $this->assertSame([], $this->files('bin'));
        }
    }

    public function testChangedArchiveIsRejected(): void
    {
        $sums = $this->publish();
        $this->put('www/ffmpeg-test.gz', gzencode('подменённый файл'));
        $this->assertNotInstalled($this->installer($sums), 'Контрольная сумма');
    }

    public function testMissingArchive(): void
    {
        $this->assertNotInstalled($this->installer(['ffmpeg-test' => str_repeat('0', 64)]), 'Не удалось скачать');
    }

    public function testBuildThatDoesNotRunIsRejected(): void
    {
        $this->assertNotInstalled($this->installer($this->publish(), false), 'не запускается');
    }

    public function testUnknownPlatform(): void
    {
        $this->assertNotInstalled($this->installer([]), 'Готовой сборки');
    }

    public function testEveryPlatformHasBothPrograms(): void
    {
        $sums = (new \ReflectionClassConstant(Ffmpeg::class, 'CHECKSUMS'))->getValue();
        $this->assertCount(10, array_unique($sums));
        foreach (['linux-x64', 'linux-arm64', 'darwin-x64', 'darwin-arm64', 'win32-x64'] as $platform) {
            foreach (Ffmpeg::PROGRAMS as $program) {
                $this->assertMatchesRegularExpression('~^[a-f0-9]{64}$~', $sums["$program-$platform"]);
            }
        }
        $this->assertArrayHasKey('ffmpeg-' . Ffmpeg::platform(), $sums);
    }
}

class FakeBuild extends Ffmpeg
{
    public static array $sums = [];

    public static function platform(): string
    {
        return 'test';
    }

    protected static function checksum(string $build): ?string
    {
        return self::$sums[$build] ?? null;
    }
}
