<?php

namespace Simflex\Uploader\Tests;

use PHPUnit\Framework\Attributes\DataProvider;
use Simflex\Uploader\ChunkUpload;
use Simflex\Uploader\Tests\Support\LocalFile;
use Simflex\Uploader\Tests\Support\TestCase;
use Simflex\Uploader\UploadException;

class ChunkUploadTest extends TestCase
{
    private const ID = 'aaaaaaaaaaaaaaaa';
    private const CONTENT = '0123456789abcdefghijXYZ';
    private int $finished = 0;

    private function send(int $index, array $post = [], ?string $body = null, string $owner = 'u1', array $settings = []): ?array
    {
        $file = $this->put('incoming', $body ?? substr(self::CONTENT, $index * 10, 10));

        return (new ChunkUpload($this->settings(['chunkSize' => 10] + $settings)))->accept($owner, $post + [
            'upload_id' => self::ID, 'file_name' => 'Отчёт.PDF', 'file_size' => '23', 'chunk_index' => (string)$index, 'chunk_count' => '3',
        ], new LocalFile($file, 'blob', (int)filesize($file)), function (string $name, int $size): array {
            $this->finished++;
            return ['name' => $name, 'size' => $size];
        });
    }

    public function testAssemblesPartsInAnyOrder(): void
    {
        $this->assertNull($this->send(2));
        $this->assertNull($this->send(0));
        $result = $this->send(1);

        $this->assertMatchesRegularExpression('~^[a-f0-9]{20}\.pdf$~', $result['name']);
        $this->assertSame([$result['name']], $this->files('uf/files'));
        $this->assertSame(self::CONTENT, file_get_contents($this->root . '/uf/files/' . $result['name']));
    }

    public function testRepeatedPartsAreSafe(): void
    {
        $this->send(0);
        $this->send(0);
        $this->send(1);
        $first = $this->send(2);
        // ответ на последнюю часть потерялся, браузер прислал её ещё раз
        $this->assertSame($first, $this->send(2));
        $this->assertSame(1, $this->finished);
        $this->assertCount(1, $this->files('uf/files'));
    }

    public function testUsersDoNotShareUploads(): void
    {
        $this->send(0);
        $this->send(1);
        $this->assertNull($this->send(2, owner: 'u2'));
        (new ChunkUpload($this->settings()))->cancel('u2', self::ID);
        $this->assertNotNull($this->send(2));
    }

    public function testCancelRemovesParts(): void
    {
        $this->send(0);
        (new ChunkUpload($this->settings()))->cancel('u1', self::ID);
        $this->assertSame([], $this->files('tmp'));
    }

    public function testStaleUploadIsRemovedByNextOne(): void
    {
        $this->send(0);
        touch(glob($this->root . '/tmp/chunks/*')[0], time() - ChunkUpload::STALE_SECONDS - 10);
        $this->send(0, ['upload_id' => str_repeat('b', 16)]);
        $this->assertCount(1, glob($this->root . '/tmp/chunks/*'));
    }

    public function testFileCannotChangeBetweenParts(): void
    {
        $this->send(0);
        $this->expectException(UploadException::class);
        $this->send(1, ['file_name' => 'other.zip']);
    }

    #[DataProvider('badRequests')]
    public function testRejects(array $post, ?string $body = null, array $settings = []): void
    {
        try {
            $this->send(0, $post, $body, settings: $settings);
            $this->fail('Часть принята');
        } catch (UploadException) {
            $this->assertSame([], $this->files('uf'));
            $this->assertSame([], $this->files('tmp'));
        }
    }

    public static function badRequests(): array
    {
        $names = ['shell.php', 'shell.PHP', 'a.phtml', 'page.html', 'pic.svg', 'x.xml', '.htaccess', 'noext', '', 'file.pdf.php', "a.pdf\0.php"];
        $cases = [];
        foreach ($names as $name) {
            $cases['имя ' . json_encode($name)] = [['file_name' => $name]];
        }

        return $cases + [
            'имя массивом' => [['file_name' => ['a.pdf']]],
            'номер выходит из папки' => [['upload_id' => '../../../../etc/xx']],
            'номер массивом' => [['upload_id' => ['a']]],
            'номер с переводом строки' => [['upload_id' => self::ID . "\n"]],
            'пустой файл' => [['file_size' => '0', 'chunk_count' => '0']],
            'лишняя часть' => [['chunk_index' => '3']],
            'отрицательная часть' => [['chunk_index' => '-1']],
            'неверное число частей' => [['chunk_count' => '2']],
            'часть короче' => [[], '012'],
            'часть длиннее' => [[], '0123456789+'],
            'больше лимита' => [['file_size' => '23'], null, ['maxFile' => 20]],
        ];
    }

    public function testVideoHasItsOwnLimit(): void
    {
        $this->assertNull($this->send(0, ['file_name' => 'a.mp4'], settings: ['maxFile' => 5]));
    }
}
