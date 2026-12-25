<?php

namespace Simflex\Uploader\Tests;

use Simflex\Uploader\Field;
use Simflex\Uploader\Incoming;
use Simflex\Uploader\Response;
use Simflex\Uploader\Storage\JsonAltStore;
use Simflex\Uploader\Storage\JsonJobStore;
use Simflex\Uploader\Tests\Support\FakeFfmpeg;
use Simflex\Uploader\Tests\Support\LocalFile;
use Simflex\Uploader\Tests\Support\MemoryLogger;
use Simflex\Uploader\Tests\Support\TestAccess;
use Simflex\Uploader\Tests\Support\TestCase;
use Simflex\Uploader\Uploader;
use Simflex\Uploader\Video\Compressor;
use Simflex\Uploader\Video\Job;
use Simflex\Uploader\Video\Queue;

class UploaderTest extends TestCase
{
    private TestAccess $access;
    private MemoryLogger $logger;
    private Uploader $uploader;
    private int $started = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->access = new TestAccess();
        $this->logger = new MemoryLogger();
        $settings = $this->settings(['libraryDir' => $this->root . '/uf']);
        $queue = new Queue($settings, new JsonJobStore($this->root . '/tmp/jobs.json'), new Compressor($settings, new FakeFfmpeg()));
        $this->uploader = new class ($settings, $this->access, $queue, new JsonAltStore($this->root . '/tmp/alt.json'), $this->logger, fn() => $this->started++) extends Uploader {
            protected function incoming(mixed $file, int $maxSize): Incoming
            {
                return LocalFile::fromRequest($file, $maxSize);
            }
        };
    }

    private function request(array $post, ?string $file = null, array $server = []): Response
    {
        $files = $file === null ? [] : ['file' => ['tmp_name' => $file, 'name' => basename($file), 'size' => filesize($file), 'error' => 0]];

        return $this->uploader->handle($post, $files, $server + ['REQUEST_METHOD' => 'POST', 'HTTP_X_CSRF_TOKEN' => 'csrf']);
    }

    private function imageField(): string
    {
        return $this->uploader->sign(new Field(Field::IMAGE, 'news/'));
    }

    public function testImageFromFileAndLibrary(): void
    {
        $response = $this->request(['action' => 'image', 'field' => $this->imageField()], $this->image('фото.png'));
        $this->assertSame(200, $response->status);
        $this->assertSame('фото.png', $response->data['original']);
        $this->assertFileExists($this->root . $response->data['url']);

        $copy = $this->request(['action' => 'image', 'field' => $this->imageField(), 'library' => substr($response->data['url'], 3)]);
        $this->assertSame(200, $copy->status);
        $this->assertNotSame($response->data['name'], $copy->data['name']);
    }

    public function testAccessIsChecked(): void
    {
        $post = ['action' => 'image', 'field' => $this->imageField()];
        $file = $this->image('a.png');
        $this->assertSame(405, $this->request($post, $file, ['REQUEST_METHOD' => 'GET'])->status);
        $this->assertSame(403, $this->request($post, $file, ['HTTP_X_CSRF_TOKEN' => 'bad'])->status);
        $this->access->owner = 'user-2';
        $this->assertSame(403, $this->request($post, $file)->status);
        $this->access->allowed = false;
        $this->assertSame(403, $this->request($post, $file)->status);
        $this->assertSame([], $this->files('uf'));
    }

    public function testFieldKindIsChecked(): void
    {
        $post = ['action' => 'image', 'field' => $this->uploader->sign(new Field(Field::FILE))];
        $this->assertSame(400, $this->request($post, $this->image('a.png'))->status);
        $this->assertSame(400, $this->request(['action' => 'drop'])->status);
        $this->assertSame(400, $this->request(['action' => ['image']])->status);
    }

    public function testRequestOverPhpLimit(): void
    {
        $this->assertSame(413, $this->request([], null, ['CONTENT_LENGTH' => '99999999'])->status);
    }

    public function testInternalErrorIsHidden(): void
    {
        $this->put('uf/images', 'вместо папки файл');
        $response = $this->request(['action' => 'image', 'field' => $this->imageField()], $this->image('a.png'));
        $this->assertSame(500, $response->status);
        $this->assertSame('Ошибка на сервере', $response->data['msg']);
        $this->assertStringContainsString('images', $this->logger->messages[0]);
    }

    private function sendVideo(string $compress): Response
    {
        return $this->request([
            'action' => 'chunk', 'field' => $this->uploader->sign(new Field(Field::FILE)), 'compress' => $compress,
            'upload_id' => bin2hex(random_bytes(16)), 'file_name' => 'clip.mp4', 'file_size' => '100', 'chunk_index' => '0', 'chunk_count' => '1',
        ], $this->put('blob', str_repeat('x', 100)));
    }

    public function testVideoGoesToQueue(): void
    {
        $data = $this->sendVideo('1')->data;
        $this->assertTrue($data['done']);
        $this->assertStringContainsString('_poster.webp?v=', $data['poster']);
        $this->assertSame(1, $this->started);
        $this->assertSame(Job::PENDING, $this->request(['action' => 'video', 'job' => (string)$data['job']])->data['status']);

        $this->uploader->queue->runAll();
        $status = $this->request(['action' => 'video', 'job' => (string)$data['job']])->data;
        $this->assertSame([Job::DONE, 100, 10], [$status['status'], $status['size_before'], $status['size_after']]);
        $this->assertSame(404, $this->request(['action' => 'video', 'job' => '99'])->status);

        $this->uploader->deleteFile($data['name']);
        $this->assertSame([], $this->files('uf/files'));
    }

    public function testVideoWithoutCompression(): void
    {
        $this->assertNull($this->sendVideo('0')->data['job']);
        $this->assertSame(0, $this->started);
    }

    public function testAlt(): void
    {
        $this->uploader->setAlt('news/', 'a.png', '  Кот  ');
        $this->assertSame('Кот', $this->uploader->getAlt('news/', 'a.png'));
        $this->assertSame('', $this->uploader->getAlt('other/', 'a.png'));
        $this->uploader->setAlt('news/', 'b.png', str_repeat('я', 300));
        $this->assertSame(255, mb_strlen($this->uploader->getAlt('news/', 'b.png')));
        $this->uploader->deleteImage('news/', 'a.png');
        $this->assertSame('', $this->uploader->getAlt('news/', 'a.png'));
    }

    public function testCancel(): void
    {
        $this->assertSame(['success' => true], $this->request(['action' => 'cancel', 'upload_id' => str_repeat('a', 32)])->data);
        $this->assertSame(422, $this->request(['action' => 'cancel', 'upload_id' => '../'])->status);
    }

    public function testConvertMovesAlt(): void
    {
        $post = ['field' => $this->imageField()];
        $old = $this->request(['action' => 'image'] + $post, $this->image('a.png'))->data['name'];
        $alt = $this->request(['action' => 'alt', 'name' => $old, 'alt' => ' Кот '] + $post);
        $this->assertSame('Кот', $alt->data['alt']);

        $new = $this->request(['action' => 'convert', 'name' => $old, 'format' => 'jpg'] + $post)->data;
        $this->assertSame('jpg', $new['format']);
        $this->assertFileExists($this->root . $new['preview']);
        $this->assertSame('Кот', $this->uploader->getAlt('news/', $new['name']));
        $this->assertSame('Кот', $this->uploader->getAlt('news/', $old));

        $this->assertSame(400, $this->request(['action' => 'convert', 'name' => $old] + $post)->status);
        $this->assertSame(400, $this->request(['action' => 'convert', 'name' => $old, 'format' => 'php'] + $post)->status);
        $this->assertSame(404, $this->request(['action' => 'convert', 'name' => '../x.png', 'compress' => '1'] + $post)->status);
        $this->assertSame(404, $this->request(['action' => 'alt', 'name' => 'нет.png', 'alt' => 'x'] + $post)->status);
    }

    public function testLibraryActions(): void
    {
        $this->put('uf/docs/a.pdf', 'pdf');
        $this->image('uf/docs/b.png');
        $file = $this->uploader->sign(new Field(Field::FILE));
        $this->assertSame(['a.pdf', 'b.png'], array_column($this->request(['action' => 'library', 'field' => $file, 'path' => 'docs'])->data['files'], 'name'));
        $this->assertSame(['b.png'], array_column($this->request(['action' => 'library', 'field' => $this->imageField(), 'path' => 'docs'])->data['files'], 'name'));

        $copy = $this->request(['action' => 'file', 'field' => $file, 'library' => 'docs/a.pdf'])->data;
        $this->assertSame('a.pdf', $copy['original']);
        $this->assertFileEquals($this->root . '/uf/docs/a.pdf', $this->root . $copy['url']);

        $this->put('uf/docs/run.php', '<?php');
        $this->assertSame(422, $this->request(['action' => 'file', 'field' => $file, 'library' => 'docs/run.php'])->status);
        $this->assertSame(403, $this->request(['action' => 'library'])->status);
        $this->assertSame(403, $this->request(['action' => 'library-delete', 'field' => $file, 'path' => 'docs/a.pdf'])->status);
        $this->assertFileExists($this->root . '/uf/docs/a.pdf');
    }
}
