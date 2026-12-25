<?php

namespace Simflex\Uploader\Tests;

use PHPUnit\Framework\Attributes\DataProvider;
use Simflex\Uploader\Field;
use Simflex\Uploader\Storage\JsonAltStore;
use Simflex\Uploader\Tests\Support\TestAccess;
use Simflex\Uploader\Tests\Support\TestCase;
use Simflex\Uploader\UploadException;
use Simflex\Uploader\Uploader;

class FormTest extends TestCase
{
    private Uploader $uploader;

    protected function setUp(): void
    {
        parent::setUp();
        $this->uploader = new Uploader($this->settings(), new TestAccess(), alts: new JsonAltStore($this->root . '/tmp/alt.json'));
    }

    private function config(string $html): array
    {
        preg_match('~data-uploader="([^"]*)"~', $html, $match);

        return json_decode(html_entity_decode($match[1], ENT_QUOTES), true, 8, JSON_THROW_ON_ERROR);
    }

    public function testRender(): void
    {
        $field = new Field(Field::IMAGE, 'news/', max: 3);
        $name = $this->uploader->images->store($this->image('a.png'), 'news/', false)['name'];
        $this->uploader->setAlt('news/', $name, 'Кот "Мур"');
        $value = json_encode([$name, '/старый/адрес.jpg'], JSON_UNESCAPED_UNICODE);
        $html = $this->uploader->form->render($field, 'photo[]"><b>', $value, ['title' => '<Фото>', 'theme' => 'dark']);

        $this->assertStringNotContainsString('<b>', $html);
        $this->assertStringContainsString('data-theme="dark"', $html);
        $config = $this->config($html);
        $this->assertSame(['<Фото>', 3, 'image', true], [$config['title'], $config['max'], $config['kind'], $config['alt']]);
        [$own, $foreign] = $config['items'];
        $this->assertSame([$name, 'Кот "Мур"', 200, true], [$own['value'], $own['alt'], $own['width'], $own['own']]);
        $this->assertFileExists($this->root . $own['preview']);
        $this->assertSame(['/старый/адрес.jpg', 'адрес.jpg', false], [$foreign['url'], $foreign['name'], $foreign['own']]);
        $this->assertStringNotContainsString(str_replace('\\', '/', $this->root), str_replace('\\', '/', $html));
    }

    public function testUnknownOptionIsRejected(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->uploader->form->render(new Field(Field::IMAGE), 'a', '', ['titel' => '']);
    }

    public function testValues(): void
    {
        $form = $this->uploader->form;
        $one = new Field(Field::IMAGE, 'news/');
        $two = new Field(Field::IMAGE, 'news/', max: 2);
        $a = $this->uploader->images->store($this->image('a.png'), 'news/', false)['name'];
        $b = $this->uploader->images->store($this->image('a.png'), 'news/', false)['name'];

        $this->assertSame([], $form->values($one, ''));
        $this->assertSame([$a], $form->values($one, $a));
        $this->assertSame([$a], $form->values($two, $a));
        $this->assertSame([$b, $a], $form->values($two, json_encode([$b, $a, $a])));
        $url = "/uf/images/news/source/$a";
        $this->assertSame([$url], $form->values($one, $url));
        $this->assertSame($a, $form->name($one, $url));
        $this->assertSame(['старое.png'], $form->values($one, 'старое.png', 'старое.png'));
    }

    #[DataProvider('badValues')]
    public function testBadValues(string $value): void
    {
        $this->expectException(UploadException::class);
        $this->uploader->form->values(new Field(Field::IMAGE, max: 2), $value);
    }

    public static function badValues(): array
    {
        return [['["a","b","c"]'], ['[1]'], ['[""]'], ['[['], ['нет.png'], ['../../x.png'], ['/uf/images/source/../x.png'], ['javascript:alert(1)']];
    }

    public function testFieldLimitIsSigned(): void
    {
        $token = (new Field(Field::FILE, max: 5))->sign('test-secret-0123456789', 'u');
        $this->assertSame(5, Field::parse($token, 'test-secret-0123456789', 'u')->max);
        $this->expectException(\InvalidArgumentException::class);
        new Field(Field::FILE, max: 0);
    }
}
