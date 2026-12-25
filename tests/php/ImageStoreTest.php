<?php

namespace Simflex\Uploader\Tests;

use PHPUnit\Framework\Attributes\DataProvider;
use Simflex\Uploader\ImageStore;
use Simflex\Uploader\Tests\Support\TestCase;
use Simflex\Uploader\UploadException;

class ImageStoreTest extends TestCase
{
    private const COLORS = ['R' => 0xFF0000, 'G' => 0x00FF00, 'B' => 0x0000FF, 'W' => 0xFFFFFF];

    /** Четверти картинки слева направо, сверху вниз */
    private function corners(string $file): string
    {
        $image = imagecreatefromstring((string)file_get_contents($file));
        $result = '';
        foreach ([[1, 1], [3, 1], [1, 3], [3, 3]] as [$x, $y]) {
            $rgb = imagecolorsforindex($image, imagecolorat($image, intdiv(imagesx($image) * $x, 4), intdiv(imagesy($image) * $y, 4)));
            $distance = array_map(static fn(int $c): int => abs($rgb['red'] - ($c >> 16)) + abs($rgb['green'] - ($c >> 8 & 255)) + abs($rgb['blue'] - ($c & 255)), self::COLORS);
            $result .= array_search(min($distance), $distance, true);
        }

        return $result;
    }

    #[DataProvider('types')]
    public function testStoresCopies(string $type): void
    {
        $source = $this->image("in.$type", $type, 400, 200);
        $result = (new ImageStore($this->settings()))->store($source, 'a/b/', false);
        $name = $result['name'];

        $this->assertStringEndsWith(".$type", $name);
        $this->assertSame(["a/b/preview/$name", "a/b/raw/$name", "a/b/source/$name"], $this->files('uf/images'));
        $this->assertFileEquals($source, "{$this->root}/uf/images/a/b/raw/$name");
        $this->assertSame([90, 45], array_slice(getimagesize("{$this->root}/uf/images/a/b/preview/$name"), 0, 2));
        $this->assertSame('RGBW', $this->corners("{$this->root}/uf/images/a/b/source/$name"));
        $this->assertSame(0, $result['saved_percent']);
    }

    public static function types(): array
    {
        return [['png'], ['jpg'], ['gif'], ['webp']];
    }

    public function testTypeIsTakenFromContent(): void
    {
        $source = $this->image('photo.php', 'png');
        $this->assertStringEndsWith('.png', (new ImageStore($this->settings()))->store($source, '', false)['name']);
    }

    public function testCompressConvertsOnlyWhenSmaller(): void
    {
        $store = new ImageStore($this->settings());
        $noise = $this->put('noise.png', '');
        $image = imagecreatetruecolor(150, 150);
        mt_srand(1);
        for ($i = 0; $i < 22500; $i++) {
            imagesetpixel($image, $i % 150, intdiv($i, 150), mt_rand(0, 0xFFFFFF));
        }
        imagepng($image, $noise);

        $result = $store->store($noise, 'n/', true);
        $this->assertSame('webp', $result['format']);
        $this->assertGreaterThan(0, $result['saved_percent']);
        $this->assertLessThan($result['size_before'], $result['size_after']);
        foreach ($this->files('uf/images/n') as $file) {
            $this->assertSame(IMAGETYPE_WEBP, getimagesize("{$this->root}/uf/images/n/$file")[2]);
        }

        // одна точка: WebP не меньше, остаётся исходник и нет лишних файлов
        $tiny = $this->put('tiny.gif', base64_decode('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'));
        $result = $store->store($tiny, 't/', true);
        $this->assertSame('gif', $result['format']);
        $this->assertCount(3, $this->files('uf/images/t'));
    }

    public function testTransparencyIsKept(): void
    {
        $image = imagecreatetruecolor(300, 300);
        imagealphablending($image, false);
        imagesavealpha($image, true);
        imagefill($image, 0, 0, imagecolorallocatealpha($image, 0, 0, 0, 127));
        $file = $this->put('alpha.png', '');
        imagepng($image, $file);

        foreach ([false, true] as $compress) {
            $name = (new ImageStore($this->settings()))->store($file, '', $compress)['name'];
            $preview = imagecreatefromstring(file_get_contents("{$this->root}/uf/images/preview/$name"));
            $this->assertSame(127, imagecolorsforindex($preview, imagecolorat($preview, 5, 5))['alpha']);
        }
    }

    #[DataProvider('orientations')]
    public function testPhotoIsTurnedByExif(int $orientation, string $corners, bool $little): void
    {
        $jpeg = (string)file_get_contents($this->image('in.jpg', 'jpg', 400, 200));
        $tiff = $little
            ? 'II' . pack('vVv', 42, 8, 1) . pack('vvVvv', 0x0112, 3, 1, $orientation, 0) . pack('V', 0)
            : 'MM' . pack('nNn', 42, 8, 1) . pack('nnNnn', 0x0112, 3, 1, $orientation, 0) . pack('N', 0);
        $app1 = "Exif\0\0" . $tiff;
        $file = $this->put('photo.jpg', "\xFF\xD8\xFF\xE1" . pack('n', strlen($app1) + 2) . $app1 . substr($jpeg, 2));

        $name = (new ImageStore($this->settings()))->store($file, '', false)['name'];
        $source = "{$this->root}/uf/images/source/$name";
        $this->assertSame($orientation >= 5 ? [200, 400] : [400, 200], array_slice(getimagesize($source), 0, 2));
        $this->assertSame($corners, $this->corners($source));
    }

    public static function orientations(): array
    {
        // исходник RG/BW; правильный вид по определению EXIF
        $expected = [1 => 'RGBW', 2 => 'GRWB', 3 => 'WBGR', 4 => 'BWRG', 5 => 'RBGW', 6 => 'BRWG', 7 => 'WGBR', 8 => 'GWRB'];
        $cases = [];
        foreach ($expected as $orientation => $corners) {
            $cases["$orientation II"] = [$orientation, $corners, true];
            $cases["$orientation MM"] = [$orientation, $corners, false];
        }

        return $cases;
    }

    public function testCropIsCentered(): void
    {
        $name = (new ImageStore($this->settings(['sizes' => ['square' => '50x50x1']])))->store($this->image('in.png'), '', false)['name'];
        $file = "{$this->root}/uf/images/square/$name";
        $this->assertSame([50, 50], array_slice(getimagesize($file), 0, 2));
        $this->assertSame('RGBW', $this->corners($file));
    }

    public function testAnimatedGifKeepsFrames(): void
    {
        $frame = "\x21\xF9\x04\x00\x0A\x00\x00\x00\x2C\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02\x44\x01\x00";
        $gif = "GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xFF\xFF\xFF\x21\xFF\x0BNETSCAPE2.0\x03\x01\x00\x00\x00" . $frame . $frame . ';';
        $file = $this->put('anim.gif', $gif);

        $result = (new ImageStore($this->settings()))->store($file, '', true);
        $this->assertSame('gif', $result['format']);
        $this->assertFileEquals($file, "{$this->root}/uf/images/source/{$result['name']}");
    }

    #[DataProvider('notImages')]
    public function testRejectsNotImages(string $content): void
    {
        try {
            (new ImageStore($this->settings()))->store($this->put('x.png', $content), '', true);
            $this->fail('Файл принят');
        } catch (UploadException) {
            $this->assertSame([], $this->files('uf'));
        }
    }

    public static function notImages(): array
    {
        return [
            'пусто' => [''],
            'php' => ['<?php phpinfo();'],
            'svg' => ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
            'только заголовок png' => ["\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x0a\0\0\0\x0a\x08\x02\0\0\0"],
            'огромная картинка' => ["\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\xff\xff\0\0\xff\xff\x08\x02\0\0\0"],
        ];
    }

    public function testDelete(): void
    {
        $store = new ImageStore($this->settings());
        $name = $store->store($this->image('in.png'), 'a/', false)['name'];
        $this->put('uf/images/a/secret.txt', 'x');
        $store->delete('a/', '../secret.txt');
        $this->assertCount(4, $this->files('uf/images'));
        $store->delete('a/', $name);
        $this->assertSame(['a/secret.txt'], $this->files('uf/images'));
    }

    public function testFormatIsAppliedEvenWithoutCompression(): void
    {
        $store = new ImageStore($this->settings());
        foreach ($this->settings()->formats() as $format) {
            $result = $store->store($this->image('in.gif', 'gif', 300, 200), '', false, $format);
            $file = "{$this->root}/uf/images/raw/{$result['name']}";
            $this->assertStringEndsWith(".$format", $result['name']);
            $this->assertSame([300, 200], array_slice(getimagesize($file), 0, 2));
            $this->assertSame('RGBW', $this->corners($file), $format);
            $this->assertSame([300, 200], [$result['width'], $result['height']]);
        }
    }

    public function testUnknownFormatIsRejected(): void
    {
        $this->expectException(UploadException::class);
        (new ImageStore($this->settings(['formats' => ['webp']])))->store($this->image('a.png'), '', false, 'png');
    }

    public function testTransparencyBecomesWhiteInJpg(): void
    {
        $image = imagecreatetruecolor(20, 20);
        imagesavealpha($image, true);
        imagefill($image, 0, 0, 0x7F000000);
        imagepng($image, $file = $this->put('clear.png', ''));
        $result = (new ImageStore($this->settings()))->store($file, '', false, 'jpg');
        $jpg = imagecreatefromjpeg("{$this->root}/uf/images/raw/{$result['name']}");
        $this->assertGreaterThan(0xF0F0F0, imagecolorat($jpg, 10, 10));
    }

    public function testConvertKeepsPreviousImage(): void
    {
        $store = new ImageStore($this->settings());
        $old = $store->store($this->image('a.png', 'png', 400, 200), 'news/', false)['name'];
        $new = $store->convert('news/', $old, false, 'webp');
        $this->assertNotSame($old, $new['name']);
        $this->assertNotNull($store->info('news/', $old));
        $this->assertSame(400, $store->info('news/', $new['name'])['width']);
        $this->assertNull($store->info('news/', 'нет.png'));
    }

    public function testUselessCompressionReturnsSameImage(): void
    {
        $store = new ImageStore($this->settings());
        $old = $store->store($this->image('a.webp', 'webp'), '', false)['name'];
        $before = $this->files('uf/images');
        $this->assertSame($old, $store->convert('', $old, true)['name']);
        $this->assertSame($before, $this->files('uf/images'));
    }

    public function testLargeWebpIsReduced(): void
    {
        $store = new ImageStore($this->settings());
        $old = $store->store($this->image('a.webp', 'webp', 2600, 1300), '', false)['name'];
        $new = $store->convert('', $old, true);
        $this->assertNotSame($old, $new['name']);
        $this->assertSame(2000, $new['width']);
    }

    public function testAnimationIsNotConverted(): void
    {
        $frame = "\x00\x21\xF9\x04\x00\x0A\x00\x00\x00\x2C\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02\x44\x01";
        $gif = "GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xFF\xFF\xFF" . substr($frame, 1) . $frame . $frame . "\x00\x3B";
        $store = new ImageStore($this->settings());
        $name = $store->store($this->put('a.gif', $gif), '', true, 'webp')['name'];
        $this->assertStringEndsWith('.gif', $name);
        $before = $this->files('uf/images');
        try {
            $store->convert('', $name, true, 'webp');
            $this->fail('Анимация переведена в другой формат');
        } catch (UploadException) {
            $this->assertSame($before, $this->files('uf/images'));
        }
    }

    public function testConvertDoesNotLeaveFolder(): void
    {
        $this->image('uf/secret.png');
        $this->expectException(UploadException::class);
        (new ImageStore($this->settings()))->convert('', '../../secret.png', true);
    }
}
