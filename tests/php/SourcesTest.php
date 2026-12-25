<?php

namespace Simflex\Uploader\Tests;

use PHPUnit\Framework\Attributes\DataProvider;
use Simflex\Uploader\Idn;
use Simflex\Uploader\Library;
use Simflex\Uploader\RemoteFile;
use Simflex\Uploader\Tests\Support\TestCase;
use Simflex\Uploader\UploadException;

class SourcesTest extends TestCase
{
    public function testLibraryFile(): void
    {
        $file = $this->put('uf/docs/a.png', 'x');
        $library = new Library($this->settings(['libraryDir' => $this->root . '/uf']));
        $this->assertSame(realpath($file), $library->find('/docs/a.png'));
    }

    #[DataProvider('badPaths')]
    public function testLibraryDoesNotLeaveItsRoot(string $path): void
    {
        $this->put('uf/docs/a.png', 'x');
        $this->put('uf-private/key.txt', 'x');
        $this->put('key.txt', 'x');
        $this->expectException(UploadException::class);
        (new Library($this->settings(['libraryDir' => $this->root . '/uf'])))->find($path);
    }

    public static function badPaths(): array
    {
        return [['../key.txt'], ['docs/../../key.txt'], ['..\\key.txt'], ['../uf-private/key.txt'], ['docs'], [''], ["docs/a.png\0"], ['none.png']];
    }

    public function testLibraryIsOffByDefault(): void
    {
        $this->expectException(UploadException::class);
        (new Library($this->settings()))->find('a.png');
    }

    #[DataProvider('badUrls')]
    public function testRemoteRejectsWithoutRequest(string $url): void
    {
        try {
            (new RemoteFile($this->settings()))->download($url);
            $this->fail('Ссылка принята');
        } catch (UploadException $e) {
            $this->assertStringNotContainsString('скачать', $e->getMessage());
            $this->assertSame([], $this->files('tmp'));
        }
    }

    public static function badUrls(): array
    {
        return [
            ['file:///etc/passwd'], ['ftp://93.184.216.34/a.png'], ['javascript:alert(1)'], ['/a.png'], [''],
            ['http://127.0.0.1/a.png'], ['http://localhost/a.png'], ['http://10.0.0.1/'], ['http://192.168.1.1/'], ['http://172.16.0.1/'],
            ['http://169.254.169.254/latest/meta-data/'], ['http://0.0.0.0/'], ['http://100.64.0.1/'], ['http://224.0.0.1/'],
            ['http://[::1]/'], ['http://user:pass@93.184.216.34/'], ['http://93.184.216.34:8080/'], ["http://93.184.216.34/a\r\nHost: x"],
        ];
    }

    public function testRemoteCanBeTurnedOff(): void
    {
        $this->expectExceptionMessage('отключена');
        (new RemoteFile($this->settings(['remote' => false])))->download('http://93.184.216.34/a.png');
    }

    public function testDomainNotInLatin(): void
    {
        foreach (['президент.рф' => 'xn--d1abbgf6aiiy.xn--p1ai', 'münchen.de' => 'xn--mnchen-3ya.de', '例え.jp' => 'xn--r8jz45g.jp', 'example.com' => 'example.com'] as $host => $ascii) {
            $this->assertSame($ascii, Idn::host($host));
        }
        // пример из RFC 3492
        $this->assertSame('b1abfaaepdrnnbgefbadotcwatmq2g4l', Idn::encode('почемужеонинеговорятпорусски'));
        $this->assertSame('https://xn--e1afmkfd.xn--p1ai:443/%D1%8F.jpg?q=%D1%8F', Idn::url('https://Пример.рф:443/я.jpg?q=я'));
        $this->assertSame('https://example.com/a%20b.jpg', Idn::url('https://example.com/a%20b.jpg'));
    }

    public function testPublicIp(): void
    {
        $this->assertTrue(RemoteFile::isPublicIp('93.184.216.34'));
        $this->assertFalse(RemoteFile::isPublicIp('255.255.255.255'));
    }

    #[DataProvider('redirects')]
    public function testRedirectAddress(string $location, string $expected): void
    {
        $this->assertSame($expected, RemoteFile::resolve($location, 'https://site.ru/dir/page?x=1'));
    }

    public static function redirects(): array
    {
        return [
            ['http://other.ru/a', 'http://other.ru/a'], ['//cdn.ru/a', 'https://cdn.ru/a'], ['/a.png', 'https://site.ru/a.png'],
            ['a.png', 'https://site.ru/dir/a.png'], ['?y=2', 'https://site.ru/dir/page?y=2'], ['file:///etc/passwd', 'file:///etc/passwd'],
        ];
    }
}
