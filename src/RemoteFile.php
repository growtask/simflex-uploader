<?php

namespace Simflex\Uploader;

/**
 * Скачивает файл по ссылке. Только http(s) на 80 и 443 порт и только публичные адреса: сервер нельзя отправить
 * во внутреннюю сеть. Соединение идёт с проверенным адресом, каждое перенаправление проверяется заново
 */
class RemoteFile
{
    private const MAX_REDIRECTS = 3;

    public function __construct(private readonly Settings $settings)
    {
    }

    /**
     * @return array{path: string, name: string} Временный файл, его удаляет вызывающий
     */
    public function download(string $url): array
    {
        if (!$this->settings->remote || !function_exists('curl_init')) {
            throw new UploadException('Загрузка по ссылке отключена');
        }

        $file = Files::makeDir($this->settings->tmpDir . '/remote', 0700) . Files::randomName('tmp');
        try {
            $url = trim($url);
            for ($i = 0; $i <= self::MAX_REDIRECTS; $i++) {
                $url = Idn::url($url);
                [$host, $port, $ip] = $this->check($url);
                [$status, $location] = $this->request($url, $host, $port, $ip, $file);
                if ($status >= 300 && $status < 400 && $location !== '') {
                    $url = self::resolve($location, $url);
                    continue;
                }
                if ($status !== 200) {
                    throw new UploadException("Сайт по ссылке ответил ошибкой $status");
                }

                return ['path' => $file, 'name' => rawurldecode(basename((string)parse_url($url, PHP_URL_PATH)))];
            }
            throw new UploadException('Слишком много перенаправлений по ссылке');
        } catch (\Throwable $e) {
            @unlink($file);
            throw $e;
        }
    }

    public static function isPublicIp(string $ip): bool
    {
        return (bool)filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_GLOBAL_RANGE | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)
            && (int)$ip < 224;
    }

    public static function resolve(string $location, string $base): string
    {
        if (preg_match('~^[a-z][a-z0-9+.-]*:~i', $location)) {
            return $location;
        }

        $parts = parse_url($base);
        if (str_starts_with($location, '//')) {
            return $parts['scheme'] . ':' . $location;
        }

        $origin = $parts['scheme'] . '://' . $parts['host'] . (isset($parts['port']) ? ':' . $parts['port'] : '');
        $path = $parts['path'] ?? '/';

        return $origin . match ($location[0] ?? '') {
            '/' => $location,
            '?' => $path . $location,
            default => substr($path, 0, (int)strrpos($path, '/')) . '/' . $location,
        };
    }

    protected function isAllowed(string $ip, int $port): bool
    {
        return in_array($port, [80, 443], true) && self::isPublicIp($ip);
    }

    /**
     * @return array{0: string, 1: int, 2: string} Хост, порт, проверенный адрес
     */
    private function check(string $url): array
    {
        $parts = parse_url($url);
        $scheme = strtolower($parts['scheme'] ?? '');
        $host = $parts['host'] ?? '';
        if (!in_array($scheme, ['http', 'https'], true) || $host === '' || isset($parts['user']) || preg_match('~[\s\x00-\x1f\\\\]~', $url)) {
            throw new UploadException('Введите ссылку, которая начинается с http:// или https://');
        }

        $ips = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : (@gethostbynamel($host) ?: []);
        if (!$ips) {
            throw new UploadException('Сайт по ссылке не найден');
        }
        $port = $parts['port'] ?? ($scheme === 'https' ? 443 : 80);
        foreach ($ips as $ip) {
            if (!$this->isAllowed($ip, $port)) {
                throw new UploadException('По этой ссылке загружать нельзя');
            }
        }

        return [$host, $port, $ips[0]];
    }

    /**
     * @return array{0: int, 1: string} Код ответа и адрес перенаправления
     */
    private function request(string $url, string $host, int $port, string $ip, string $file): array
    {
        $max = $this->settings->maxImage;
        $location = '';
        $size = 0;
        $out = fopen($file, 'wb');
        if (!$out) {
            throw new \RuntimeException("Не удалось создать $file");
        }

        $curl = curl_init($url);
        curl_setopt_array($curl, [
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_RESOLVE => ["$host:$port:$ip"],
            CURLOPT_PROXY => '',
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 30,
            CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; SimflexUploader)',
            CURLOPT_HEADERFUNCTION => static function ($curl, string $line) use (&$location): int {
                if (stripos($line, 'location:') === 0) {
                    $location = trim(substr($line, 9));
                }
                return strlen($line);
            },
            CURLOPT_WRITEFUNCTION => static function ($curl, string $data) use ($out, $max, &$size): int {
                $size += strlen($data);
                return $size > $max ? 0 : (int)fwrite($out, $data);
            },
        ]);
        $ok = curl_exec($curl);
        $status = (int)curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        fclose($out);

        if ($size > $max) {
            throw new UploadException('Файл больше ' . Files::megabytes($max), 413);
        }
        if (!$ok) {
            throw new UploadException('Не удалось скачать файл по ссылке', previous: new \RuntimeException("$host: " . curl_error($curl)));
        }

        return [$status, $location];
    }
}
