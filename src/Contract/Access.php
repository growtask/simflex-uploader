<?php

namespace Simflex\Uploader\Contract;

/**
 * Кто может загружать файлы. Реализует сайт или CMS
 */
interface Access
{
    public function isAllowed(): bool;

    /**
     * Проверка CSRF-токена запроса (заголовок X-CSRF-Token или поле token)
     */
    public function isTokenValid(string $token): bool;

    /**
     * Постоянный на время сессии ключ пользователя: к нему привязаны поля формы и недокачанные файлы
     */
    public function getOwner(): string;
}
