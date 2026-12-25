<?php

/**
 * Общее для bin/demo.php и bin/test.php: свой сервер php -S и поиск браузера
 */

declare(strict_types=1);

function findBrowser(): ?string
{
    $files = [getenv('UPLOADER_BROWSER') ?: ''];
    foreach ([getenv('ProgramFiles'), getenv('ProgramFiles(x86)'), getenv('LOCALAPPDATA')] as $dir) {
        $files[] = $dir . '\Google\Chrome\Application\chrome.exe';
        $files[] = $dir . '\Microsoft\Edge\Application\msedge.exe';
    }
    $files[] = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    foreach (explode(PATH_SEPARATOR, (string)getenv('PATH')) as $dir) {
        foreach (['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'] as $name) {
            $files[] = "$dir/$name";
        }
    }
    foreach ($files as $file) {
        if ($file !== '' && is_file($file)) {
            return $file;
        }
    }

    return null;
}

function getFreePort(int $preferred): int
{
    $server = @stream_socket_server("tcp://127.0.0.1:$preferred") ?: stream_socket_server('tcp://127.0.0.1:0');
    $name = (string)stream_socket_get_name($server, false);
    fclose($server);

    return (int)substr($name, (int)strrpos($name, ':') + 1);
}

/**
 * @param array<string, string> $env
 * @return resource
 */
function startServer(int $port, string $router, array $env = [])
{
    $null = PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null';
    $log = ['file', getenv('UPLOADER_LOG') ?: $null, 'a'];
    // сервер PHP на Linux и macOS отвечает на запросы одновременно, на Windows — по одному
    $process = proc_open([PHP_BINARY, '-S', "127.0.0.1:$port", $router], [['file', $null, 'r'], $log, $log], $pipes, dirname(__DIR__), $env + ['PHP_CLI_SERVER_WORKERS' => '4'] + getenv());
    for ($i = 0; $i < 50; $i++) {
        if ($socket = @fsockopen('127.0.0.1', $port, $code, $message, 0.2)) {
            fclose($socket);
            return $process;
        }
        usleep(100_000);
    }
    proc_terminate($process);
    throw new RuntimeException("Сервер не запустился на порту $port");
}

function removeTree(string $dir): void
{
    foreach (is_dir($dir) ? array_diff((array)scandir($dir), ['.', '..']) : [] as $name) {
        is_dir("$dir/$name") && !is_link("$dir/$name") ? removeTree("$dir/$name") : @unlink("$dir/$name");
    }
    @rmdir($dir);
}
