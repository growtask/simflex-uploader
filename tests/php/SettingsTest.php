<?php

namespace Simflex\Uploader\Tests;

use PHPUnit\Framework\Attributes\DataProvider;
use Simflex\Uploader\Field;
use Simflex\Uploader\Settings;
use Simflex\Uploader\Tests\Support\TestCase;
use Simflex\Uploader\UploadException;

class SettingsTest extends TestCase
{
    #[DataProvider('badSettings')]
    public function testRejectsBadSettings(array $settings): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->settings($settings);
    }

    public static function badSettings(): array
    {
        return [
            'короткий ключ' => [['secret' => '123']],
            'пустая папка' => [['tmpDir' => '']],
            'php разрешён' => [['fileExtensions' => ['pdf', 'PHP']]],
            'svg разрешён' => [['fileExtensions' => ['svg']]],
            'размер выходит из папки' => [['sizes' => ['../x' => '10x10']]],
            'размер без высоты' => [['sizes' => ['preview' => '90']]],
            'размер raw занят' => [['sizes' => ['raw' => '90x90']]],
            'нулевая часть' => [['chunkSize' => 0]],
        ];
    }

    public function testUnknownSettingIsAnError(): void
    {
        $this->expectException(\Error::class);
        $this->settings(['maxImages' => 1]);
    }

    public function testDefaultExtensionsHaveNothingExecutable(): void
    {
        $this->assertSame([], array_intersect(Settings::FILE_EXTENSIONS, Settings::FORBIDDEN_EXTENSIONS));
    }

    public function testIniBytes(): void
    {
        $this->assertSame([12582912, 1024, 1073741824, 500, -1], array_map(Settings::iniBytes(...), ['12M', '1k', '1G', '500', '-1']));
    }

    public function testFieldSurvivesRoundTrip(): void
    {
        $token = (new Field(Field::IMAGE, 'catalog/products/', 'product.фото'))->sign('secret', 'user');
        $this->assertEquals(new Field(Field::IMAGE, 'catalog/products/', 'product.фото'), Field::parse($token, 'secret', 'user'));
    }

    #[DataProvider('badTokens')]
    public function testForeignOrChangedFieldIsRejected(string $token, string $owner = 'user'): void
    {
        $this->expectException(UploadException::class);
        Field::parse($token, 'secret', $owner);
    }

    public static function badTokens(): array
    {
        $token = (new Field(Field::IMAGE, 'a/'))->sign('secret', 'user');
        [$payload, $signature] = explode('.', $token);

        return [
            'пусто' => [''],
            'без подписи' => [$payload],
            'другая папка' => [rtrim(strtr(base64_encode('["image","b\/",""]'), '+/', '-_'), '=') . '.' . $signature],
            'другой пользователь' => [$token, 'other'],
            'другой ключ' => [(new Field(Field::IMAGE, 'a/'))->sign('other', 'user')],
        ];
    }

    #[DataProvider('badDirs')]
    public function testBadFieldDir(string $dir): void
    {
        $this->expectException(\InvalidArgumentException::class);
        new Field(Field::IMAGE, $dir);
    }

    public static function badDirs(): array
    {
        return [['../'], ['/a/'], ['a'], ['a//'], ['a\\b/'], ["a/\n"], ['./']];
    }
}
