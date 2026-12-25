<?php

namespace Simflex\Uploader\Tests;

use PHPUnit\Framework\TestCase;
use Simflex\Uploader\Uploader;

class PackageTest extends TestCase
{
    public function testVersionMatchesChangelog(): void
    {
        $changelog = (string)file_get_contents(dirname(__DIR__, 2) . '/CHANGELOG.md');
        $this->assertStringContainsString('## ' . Uploader::VERSION, $changelog);
    }

    public function testEveryComponentIsDescribed(): void
    {
        $dirs = glob(dirname(__DIR__, 2) . '/components/*', GLOB_ONLYDIR);
        $this->assertNotEmpty($dirs);
        foreach ($dirs as $dir) {
            $this->assertFileExists($dir . '/README.md');
        }
    }

    public function testDistIsBuiltFromSources(): void
    {
        exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(dirname(__DIR__, 2) . '/bin/build.php') . ' --check 2>&1', $output, $code);
        $this->assertSame(0, $code, implode("\n", $output));
    }

    public function testColorsAreOnlyInTokens(): void
    {
        $root = dirname(__DIR__, 2);
        foreach ([...glob("$root/components/*/*.css"), "$root/resources/css/base.css"] as $file) {
            // затемнение под окном: ::backdrop в старых браузерах не видит переменных
            $css = str_replace('::backdrop { background: #0d0d0d80; }', '', (string)file_get_contents($file));
            $this->assertDoesNotMatchRegularExpression('~#[0-9a-f]{3,8}\b|rgba?\(~i', $css, $file);
        }
    }
}
