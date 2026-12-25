<?php

namespace Simflex\Uploader\Video;

/**
 * Запуск программы без командной оболочки, с ограничением времени
 */
class Process
{
    private const TAIL = 4000;

    /**
     * @param string[] $command
     * @return array{code: int, stdout: string, stderr: string} code -1 — не запустилась, -2 — вышло время
     */
    public function run(array $command, int $timeout): array
    {
        // файлы вместо каналов: канал с непрочитанным выводом останавливает программу, а на Windows его чтение блокирует PHP
        $stdout = tmpfile();
        $stderr = tmpfile();
        $process = @proc_open($command, [0 => ['file', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null', 'r'], 1 => $stdout, 2 => $stderr], $pipes);
        if (!is_resource($process)) {
            return ['code' => -1, 'stdout' => '', 'stderr' => 'не запускается ' . $command[0]];
        }

        $deadline = microtime(true) + $timeout;
        while (($status = proc_get_status($process))['running']) {
            if (microtime(true) > $deadline) {
                proc_terminate($process, 9);
                proc_close($process);
                return ['code' => -2, 'stdout' => '', 'stderr' => "не уложилась в $timeout с"];
            }
            usleep(50_000);
        }
        proc_close($process);

        rewind($stdout);
        fseek($stderr, max(0, fstat($stderr)['size'] - self::TAIL));

        return [
            'code' => $status['exitcode'],
            'stdout' => (string)stream_get_contents($stdout),
            'stderr' => trim((string)stream_get_contents($stderr)),
        ];
    }
}
