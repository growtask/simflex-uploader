<?php

namespace Simflex\Uploader;

/**
 * Поле формы: что и куда загружать. Браузер получает его подписанной строкой и не может изменить папку и ссылку
 */
final class Field
{
    public const IMAGE = 'image';
    public const FILE = 'file';

    /**
     * @param string $dir Папка картинок поля внутри imagesDir: '' или 'catalog/products/'
     * @param string $ref Где сайт хранит имя файла, для References::rename()
     * @param int $max Сколько файлов помещается в поле
     */
    public function __construct(
        public readonly string $kind,
        public readonly string $dir = '',
        public readonly string $ref = '',
        public readonly int $max = 1,
    ) {
        if (!in_array($kind, [self::IMAGE, self::FILE], true)) {
            throw new \InvalidArgumentException("Неизвестный вид поля: $kind");
        }
        if (!preg_match('~^(?:[A-Za-z0-9_-]+/)*$~D', $dir)) {
            throw new \InvalidArgumentException("Некорректная папка поля: $dir");
        }
        if ($max < 1) {
            throw new \InvalidArgumentException('В поле должен помещаться хотя бы один файл');
        }
    }

    public function sign(string $secret, string $owner): string
    {
        $payload = rtrim(strtr(base64_encode(json_encode([$this->kind, $this->dir, $this->ref, $this->max], JSON_THROW_ON_ERROR)), '+/', '-_'), '=');

        return $payload . '.' . self::signature($payload, $secret, $owner);
    }

    public static function parse(string $token, string $secret, string $owner): self
    {
        [$payload, $signature] = explode('.', $token, 2) + ['', ''];
        if ($payload === '' || !hash_equals(self::signature($payload, $secret, $owner), $signature)) {
            throw new UploadException('Форма устарела, обновите страницу', 403);
        }

        return new self(...json_decode((string)base64_decode(strtr($payload, '-_', '+/')), true, 4, JSON_THROW_ON_ERROR));
    }

    private static function signature(string $payload, string $secret, string $owner): string
    {
        return hash_hmac('sha256', $payload . "\0" . $owner, $secret);
    }
}
