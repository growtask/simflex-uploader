<?php

namespace Simflex\Uploader\Tests;

use Simflex\Uploader\Field;
use Simflex\Uploader\Tests\Support\TestCase;

/**
 * Настоящие HTTP-запросы к встроенному серверу PHP
 */
class HttpTest extends TestCase
{
    private mixed $server;
    private mixed $remote = null;
    private int $port;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->server, $this->port] = $this->serve();
    }

    protected function tearDown(): void
    {
        foreach (array_filter([$this->server, $this->remote]) as $process) {
            proc_terminate($process);
            proc_close($process);
        }
        parent::tearDown();
    }

    /**
     * @return array{0: resource, 1: int}
     */
    private function serve(array $env = []): array
    {
        $socket = stream_socket_server('tcp://127.0.0.1:0');
        $port = (int)substr(strrchr(stream_socket_get_name($socket, false), ':'), 1);
        fclose($socket);
        $log = ['file', "{$this->root}/server-$port.log", 'a'];
        $process = proc_open(
            [PHP_BINARY, '-d', 'upload_max_filesize=1M', '-d', 'post_max_size=2M', '-S', "127.0.0.1:$port", dirname(__DIR__) . '/server/router.php'],
            [1 => $log, 2 => $log],
            $pipes,
            null,
            $env + ['UPLOADER_ROOT' => $this->root] + getenv(),
        );
        for ($i = 0; $i < 100 && !($probe = @fsockopen('127.0.0.1', $port)); $i++) {
            usleep(50_000);
        }
        fclose($probe);

        return [$process, $port];
    }

    private function send(array $post, string $query = ''): array
    {
        $curl = curl_init("http://127.0.0.1:{$this->port}/upload$query");
        curl_setopt_array($curl, [
            CURLOPT_POSTFIELDS => $post, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_PROXY => '',
            CURLOPT_HTTPHEADER => ['X-CSRF-Token: csrf'],
        ]);
        $body = curl_exec($curl);

        return [curl_getinfo($curl, CURLINFO_RESPONSE_CODE), json_decode((string)$body, true), $body];
    }

    private function field(string $kind): string
    {
        return (new Field($kind, $kind === Field::IMAGE ? 'news/' : ''))->sign('test-secret-0123456789', 'user-1');
    }

    public function testImageUpload(): void
    {
        [$status, $data] = $this->send(['action' => 'image', 'field' => $this->field(Field::IMAGE), 'compress' => '1', 'file' => new \CURLFile($this->image('a.png'))]);
        $this->assertSame(200, $status);
        $this->assertFileExists($this->root . $data['url']);
    }

    public function testSessionIsReleasedBeforeUpload(): void
    {
        $this->send(['action' => 'image', 'field' => $this->field(Field::IMAGE), 'file' => new \CURLFile($this->image('a.png'))], '?session=1');
        $this->assertNotEmpty(glob($this->root . '/sess_*'));
        $this->assertSame((string)PHP_SESSION_NONE, file_get_contents($this->root . '/session-status'));
    }

    public function testBigFileInParts(): void
    {
        $content = random_bytes(2_500_000);
        $size = 1024 * 1024;
        $id = bin2hex(random_bytes(16));
        foreach (str_split($content, $size) as $index => $part) {
            [$status, $data] = $this->send([
                'action' => 'chunk', 'field' => $this->field(Field::FILE), 'upload_id' => $id, 'file_name' => 'архив.zip',
                'file_size' => (string)strlen($content), 'chunk_index' => (string)$index, 'chunk_count' => '3',
                'file' => new \CURLFile($this->put("part$index", $part)),
            ]);
            $this->assertSame(200, $status);
            $this->assertSame($index === 2, $data['done']);
        }
        $this->assertSame(md5($content), md5_file($this->root . $data['url']));
    }

    public function testLimits(): void
    {
        $big = new \CURLFile($this->put('big', str_repeat('x', 1_500_000)));
        [$status, $data] = $this->send(['action' => 'image', 'field' => $this->field(Field::IMAGE), 'file' => $big]);
        $this->assertSame(413, $status, 'больше upload_max_filesize');
        $this->assertStringContainsString('Файл больше', $data['msg']);

        $huge = new \CURLFile($this->put('huge', str_repeat('x', 3_000_000)));
        [$status, $data] = $this->send(['action' => 'image', 'field' => $this->field(Field::IMAGE), 'file' => $huge]);
        $this->assertSame(413, $status, 'больше post_max_size: ' . json_encode($data));
    }

    public function testPhpWarningDoesNotBreakAnswer(): void
    {
        [$status, $data, $body] = $this->send(['action' => 'cancel', 'upload_id' => str_repeat('a', 32)], '?warning=1');
        $this->assertSame([200, ['success' => true]], [$status, $data], $body);
    }

    public function testRemoteImage(): void
    {
        $this->image('remote/pic.png');
        $this->image('remote/кот.png');
        $this->put('remote/page.html', '<h1>не картинка</h1>');
        $this->put('remote/big.png', str_repeat('x', 200_000));
        // отдельный сервер: встроенный сервер PHP на Windows обслуживает один запрос за раз
        [$this->remote, $port] = $this->serve();
        proc_terminate($this->server);
        proc_close($this->server);
        [$this->server, $this->port] = $this->serve(['REMOTE_PORT' => (string)$port]);
        $base = "http://127.0.0.1:$port";
        $get = fn(string $url): array => $this->send(['action' => 'image', 'field' => $this->field(Field::IMAGE), 'url' => $url]);

        [$status, $data] = $get("$base/pic.png");
        $this->assertSame([200, 'pic.png'], [$status, $data['original'] ?? $data]);
        [$status, $data] = $get("$base/кот.png");
        $this->assertSame([200, 'кот.png'], [$status, $data['original'] ?? $data]);
        $this->assertSame(200, $get("$base/redirect?to=/pic.png")[0]);
        $this->assertSame(422, $get("$base/page.html")[0]);
        $this->assertSame(422, $get("$base/none.png")[0]);
        $this->assertSame(413, $get("$base/big.png")[0]);
        $this->assertStringContainsString('загружать нельзя', $get("$base/redirect?to=" . rawurlencode('http://127.0.0.1:1/x'))[1]['msg']);
        $this->assertStringContainsString('загружать нельзя', $get("$base/redirect?to=" . rawurlencode('http://169.254.169.254/'))[1]['msg']);
        $this->assertStringContainsString('http://', $get("$base/redirect?to=" . rawurlencode('file:///etc/passwd'))[1]['msg']);
        $this->assertStringContainsString('перенаправлений', $get("$base/redirect?to=" . rawurlencode('/redirect?to=/redirect%3Fto%3D/redirect%253Fto%253D/redirect'))[1]['msg'] ?? '');
        $this->assertSame([], $this->files('tmp/remote'));
    }
}
