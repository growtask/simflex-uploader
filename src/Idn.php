<?php

namespace Simflex\Uploader;

/**
 * Домены не на латинице: DNS понимает их только в записи xn--. Расширения intl на сервере может не быть
 */
final class Idn
{
    /**
     * Адрес, где остались только знаки ASCII: домен в записи xn--, остальное — в процентной
     */
    public static function url(string $url): string
    {
        if (!preg_match('~[\x80-\xff]~', $url) || !mb_check_encoding($url, 'UTF-8')) {
            return $url;
        }
        $url = (string)preg_replace_callback(
            '~^(https?://)([^/?#:@\\\\]+)(?=[/?#:]|$)~i',
            static fn(array $match): string => $match[1] . self::host($match[2]),
            $url,
        );

        return (string)preg_replace_callback('~[\x80-\xff]~', static fn(array $match): string => rawurlencode($match[0]), $url);
    }

    public static function host(string $host): string
    {
        if (function_exists('idn_to_ascii') && ($ascii = idn_to_ascii($host)) !== false) {
            return $ascii;
        }

        return implode('.', array_map(
            static fn(string $label): string => preg_match('~[\x80-\xff]~', $label) ? 'xn--' . self::encode($label) : $label,
            explode('.', mb_strtolower($host, 'UTF-8')),
        ));
    }

    /**
     * Punycode, RFC 3492
     */
    public static function encode(string $label): string
    {
        $codes = array_map(static fn(string $char): int => mb_ord($char, 'UTF-8'), mb_str_split($label, 1, 'UTF-8'));
        $output = implode('', array_map('chr', array_filter($codes, static fn(int $code): bool => $code < 128)));
        $basic = $done = strlen($output);
        $output .= $basic ? '-' : '';
        [$n, $delta, $bias] = [128, 0, 72];

        while ($done < count($codes)) {
            $next = min(array_filter($codes, static fn(int $code): bool => $code >= $n));
            $delta += ($next - $n) * ($done + 1);
            $n = $next;
            foreach ($codes as $code) {
                $delta += $code < $n ? 1 : 0;
                if ($code !== $n) {
                    continue;
                }
                $rest = $delta;
                for ($k = 36; ; $k += 36) {
                    $limit = max(1, min(26, $k - $bias));
                    if ($rest < $limit) {
                        break;
                    }
                    $output .= self::digit($limit + ($rest - $limit) % (36 - $limit));
                    $rest = intdiv($rest - $limit, 36 - $limit);
                }
                $output .= self::digit($rest);
                $bias = self::adapt($delta, $done + 1, $done === $basic);
                $delta = 0;
                $done++;
            }
            $delta++;
            $n++;
        }

        return $output;
    }

    private static function digit(int $value): string
    {
        return 'abcdefghijklmnopqrstuvwxyz0123456789'[$value];
    }

    private static function adapt(int $delta, int $count, bool $isFirst): int
    {
        $delta = intdiv($delta, $isFirst ? 700 : 2);
        $delta += intdiv($delta, $count);
        for ($k = 0; $delta > 455; $k += 36) {
            $delta = intdiv($delta, 35);
        }

        return $k + intdiv(36 * $delta, $delta + 38);
    }
}
