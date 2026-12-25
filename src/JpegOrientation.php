<?php

namespace Simflex\Uploader;

/**
 * Поворот фотографии из EXIF (1–8). Свой разбор, чтобы не требовать ext-exif: без поворота снимки с телефона ложатся набок
 */
final class JpegOrientation
{
    public static function read(string $file): int
    {
        $data = (string)file_get_contents($file, false, null, 0, 128 * 1024);
        $pos = 2;
        while (substr($data, $pos, 1) === "\xFF" && strlen($data) >= $pos + 4) {
            $marker = ord($data[$pos + 1]);
            $length = unpack('n', $data, $pos + 2)[1];
            if ($marker === 0xE1 && substr($data, $pos + 4, 6) === "Exif\0\0") {
                return self::fromTiff(substr($data, $pos + 10, max(0, $length - 8)));
            }
            if ($marker === 0xDA || $length < 2) {
                break;
            }
            $pos += 2 + $length;
        }

        return 1;
    }

    private static function fromTiff(string $tiff): int
    {
        $little = str_starts_with($tiff, 'II');
        if (strlen($tiff) < 10 || (!$little && !str_starts_with($tiff, 'MM'))) {
            return 1;
        }
        $short = static fn(int $at): int => strlen($tiff) >= $at + 2 ? unpack($little ? 'v' : 'n', $tiff, $at)[1] : 0;
        $offset = unpack($little ? 'V' : 'N', $tiff, 4)[1];

        for ($i = 0, $count = $short($offset); $i < $count; $i++) {
            $entry = $offset + 2 + $i * 12;
            if ($short($entry) === 0x0112) {
                $value = $short($entry + 8);
                return $value >= 1 && $value <= 8 ? $value : 1;
            }
        }

        return 1;
    }
}
