<?php

namespace Simflex\Uploader\Tests;

use PHPUnit\Framework\Attributes\DataProvider;
use Simflex\Uploader\Contract\Usage;
use Simflex\Uploader\Library;
use Simflex\Uploader\Tests\Support\TestCase;
use Simflex\Uploader\UploadException;

class LibraryTest extends TestCase
{
    private function library(?Usage $usage = null): Library
    {
        return new Library($this->settings(['libraryDir' => $this->root . '/uf', 'libraryUrl' => '/uf/']), $usage);
    }

    protected function setUp(): void
    {
        parent::setUp();
        foreach (['Товары/Диван 10.jpg', 'Товары/диван 2.jpg', 'Товары/прайс.pdf', 'Товары/Новые/диван.png', 'Товары/.скрытый.jpg', 'корень.webp', 'x.php'] as $file) {
            $this->put("uf/$file", 'x');
        }
        $this->put('secret.jpg', 'x');
    }

    public function testFolder(): void
    {
        $root = $this->library()->list('', true);
        $this->assertSame([['name' => 'Товары', 'path' => 'Товары', 'count' => 2]], $root['folders']);
        $this->assertSame(['корень.webp'], array_column($root['files'], 'name'));

        $folder = $this->library()->list('/Товары/', false);
        $this->assertSame('Товары', $folder['path']);
        $this->assertCount(3, $folder['files']);
        $this->assertSame(1, $folder['folders'][0]['count']);
        $image = array_values(array_filter($folder['files'], static fn(array $f): bool => $f['name'] === 'Диван 10.jpg'))[0];
        $this->assertSame('/uf/' . rawurlencode('Товары') . '/' . rawurlencode('Диван 10.jpg'), $image['url']);
        $this->assertTrue($image['image']);
    }

    public function testSearchIsRecursiveAndIgnoresCase(): void
    {
        $found = $this->library()->list('', true, ' ДИВАН ');
        $paths = array_column($found['files'], 'path');
        sort($paths);
        $this->assertSame(['Товары/Диван 10.jpg', 'Товары/Новые/диван.png', 'Товары/диван 2.jpg'], $paths);
        $this->assertSame(['Товары/Новые'], array_column($this->library()->list('', true, 'новые')['folders'], 'path'));
    }

    public function testPages(): void
    {
        for ($i = 1; $i <= Library::PAGE + 5; $i++) {
            $this->put("uf/много/$i.jpg", 'x');
        }
        $first = $this->library()->list('много', true);
        $this->assertTrue($first['more']);
        $this->assertSame(['1.jpg', '2.jpg'], array_slice(array_column($first['files'], 'name'), 0, 2));
        $rest = $this->library()->list('много', true, '', Library::PAGE);
        $this->assertCount(5, $rest['files']);
        $this->assertFalse($rest['more']);
    }

    #[DataProvider('outside')]
    public function testDoesNotLeaveFolder(string $path): void
    {
        $this->expectException(UploadException::class);
        $this->library()->list($path, true);
    }

    public static function outside(): array
    {
        return [['..'], ['../'], ['Товары/../..'], ['Товары\\..\\..'], ["\0"], ['нет такой'], ['корень.webp'], ['.git']];
    }

    public function testDelete(): void
    {
        $usage = new class implements Usage {
            public array $asked = [];

            public function isUsed(string $path): bool
            {
                $this->asked[] = $path;

                return $path === 'корень.webp';
            }
        };
        $library = $this->library($usage);
        $library->delete('/Товары/прайс.pdf');
        $this->assertFileDoesNotExist($this->root . '/uf/Товары/прайс.pdf');
        foreach (['корень.webp', '../secret.jpg', 'Товары'] as $path) {
            try {
                $library->delete($path);
                $this->fail("Удалено: $path");
            } catch (UploadException) {
            }
        }
        $this->assertSame(['Товары/прайс.pdf', 'корень.webp'], $usage->asked);
        $this->assertFileExists($this->root . '/uf/корень.webp');
        $this->assertFileExists($this->root . '/secret.jpg');
    }

    public function testDeleteNeedsUsage(): void
    {
        $this->expectException(UploadException::class);
        $this->library()->delete('корень.webp');
    }
}
