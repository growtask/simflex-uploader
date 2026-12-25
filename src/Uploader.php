<?php

namespace Simflex\Uploader;

use Simflex\Uploader\Contract\Access;
use Simflex\Uploader\Contract\AltStore;
use Simflex\Uploader\Contract\Logger;
use Simflex\Uploader\Contract\NameStore;
use Simflex\Uploader\Contract\Usage;
use Simflex\Uploader\Storage\JsonNameStore;
use Simflex\Uploader\Video\Queue;

/**
 * Точка входа: подпись полей формы и ответы на запросы загрузки
 */
class Uploader
{
    public const VERSION = '0.3.0';

    public readonly ImageStore $images;
    public readonly Library $library;
    public readonly Form $form;
    private readonly ChunkUpload $chunks;
    private readonly NameStore $names;
    private bool $answered = false;
    private bool $isResponding = false;

    /**
     * @param Queue|null $queue Без очереди видео принимаются, но не сжимаются и остаются без обложки
     * @param AltStore|null $alts Без него подписи к картинкам в поле не показываются
     * @param \Closure|null $startWorker Запускает Queue::runAll() отдельным процессом; без него задачи берёт cron
     * @param Usage|null $usage Без него удалять файлы из библиотеки нельзя
     * @param NameStore|null $names Без него исходные имена файлов хранятся в tmpDir/names.json
     */
    public function __construct(
        public readonly Settings $settings,
        private readonly Access $access,
        public readonly ?Queue $queue = null,
        private readonly ?AltStore $alts = null,
        private readonly ?Logger $logger = null,
        private readonly ?\Closure $startWorker = null,
        ?Usage $usage = null,
        ?NameStore $names = null,
    ) {
        $this->images = new ImageStore($settings);
        $this->library = new Library($settings, $usage);
        $this->chunks = new ChunkUpload($settings);
        $this->names = $names ?? new JsonNameStore($settings->tmpDir . '/names.json');
        $this->form = new Form($this);
    }

    public static function distPath(): string
    {
        return dirname(__DIR__) . '/dist';
    }

    /**
     * Подпись поля для браузера: приходит обратно в поле field каждого запроса
     */
    public function sign(Field $field): string
    {
        return $field->sign($this->settings->secret, $this->access->getOwner());
    }

    /**
     * Отвечает на запрос загрузки и завершает работу скрипта
     */
    public function respond(): never
    {
        ob_start();
        // нехватка памяти или времени без этого дала бы пустой ответ
        register_shutdown_function(function (): void {
            $error = error_get_last();
            if ($this->answered || !$error || !($error['type'] & (E_ERROR | E_PARSE | E_CORE_ERROR | E_COMPILE_ERROR))) {
                return;
            }
            $this->logger?->error("{$error['message']} в {$error['file']}:{$error['line']}");
            $this->send(Response::error('Ошибка на сервере', 500));
        });

        $this->isResponding = true;
        $response = $this->handle($_POST, $_FILES, $_SERVER);
        $this->answered = true;
        $this->send($response);
        exit;
    }

    public function handle(array $post, array $files, array $server): Response
    {
        try {
            if (($server['REQUEST_METHOD'] ?? '') !== 'POST') {
                throw new UploadException('Нужен запрос POST', 405);
            }
            if (!$this->access->isAllowed()) {
                throw new UploadException('Нет доступа', 403);
            }
            // запрос больше post_max_size PHP отдаёт пустым
            if (!$post && !$files && (int)($server['CONTENT_LENGTH'] ?? 0) > 0) {
                throw new UploadException('Файл больше ' . Files::megabytes($this->settings->maxImageSize()), 413);
            }
            $token = $server['HTTP_X_CSRF_TOKEN'] ?? $post['token'] ?? '';
            if (!is_string($token) || !$this->access->isTokenValid($token)) {
                throw new UploadException('Форма устарела, обновите страницу', 403);
            }
            // открытая сессия держала бы остальные запросы пользователя до конца загрузки
            if ($this->isResponding && session_status() === PHP_SESSION_ACTIVE) {
                session_write_close();
            }

            return new Response(['success' => true] + match ($post['action'] ?? '') {
                'image' => $this->uploadImage($post, $files),
                'chunk' => $this->uploadChunk($post, $files),
                'file' => $this->copyFile($post),
                'convert' => $this->convertImage($post),
                'alt' => $this->saveAlt($post),
                'library' => $this->listLibrary($post),
                'library-delete' => $this->deleteFromLibrary($post),
                'cancel' => $this->cancel($post),
                'video' => $this->videoStatus($post),
                default => throw new UploadException('Неизвестное действие', 400),
            });
        } catch (UploadException $e) {
            $cause = $e->getPrevious();
            $cause && $this->logger?->error($e->getMessage() . ': ' . $cause->getMessage());
            return Response::error($e->getMessage(), $e->status);
        } catch (\Throwable $e) {
            $this->logger?->error($e->getMessage() . ' в ' . $e->getFile() . ':' . $e->getLine());
            return Response::error('Ошибка на сервере', 500);
        }
    }

    public function hasAlt(): bool
    {
        return $this->alts !== null;
    }

    /**
     * Сохраняет alt-текст картинки
     */
    public function setAlt(string $dir, string $name, string $alt): void
    {
        if ($name !== '') {
            $this->alts?->set($dir, $name, mb_substr(trim($alt), 0, AltStore::MAX_LENGTH));
        }
    }

    public function getAlt(string $dir, string $name): string
    {
        return $name === '' ? '' : (string)$this->alts?->get($dir, $name);
    }

    /**
     * Имя, с которым файл загрузил пользователь; пусто — неизвестно
     */
    public function getOriginalName(string $dir, string $name): string
    {
        return $name === '' ? '' : $this->names->get($dir, $name);
    }

    /**
     * Удаляет картинку, её копии и alt. Проверить, что на неё не ссылаются другие записи, должен сайт
     */
    public function deleteImage(string $dir, string $name): void
    {
        $this->images->delete($dir, $name);
        $this->setAlt($dir, $name, '');
        $this->setOriginalName($dir, $name, '');
    }

    /**
     * Удаляет файл и обложку видео
     */
    public function deleteFile(string $name): void
    {
        if (!Files::isPlainName($name)) {
            return;
        }
        $names = Settings::isVideo($name) ? [$name, Queue::posterName($name)] : [$name];
        foreach ($names as $item) {
            $path = $this->settings->filesDir . '/' . $item;
            is_file($path) && unlink($path);
        }
        $this->setOriginalName('', $name, '');
    }

    protected function incoming(mixed $file, int $maxSize): Incoming
    {
        return Incoming::fromRequest($file, $maxSize);
    }

    protected function remote(): RemoteFile
    {
        return new RemoteFile($this->settings);
    }

    private function uploadImage(array $post, array $files): array
    {
        $field = $this->field($post, Field::IMAGE);
        $temporary = null;
        set_time_limit(120);

        try {
            if (is_string($post['url'] ?? null)) {
                ['path' => $path, 'name' => $name] = $this->remote()->download($post['url']);
                $temporary = $path;
            } elseif (is_string($post['library'] ?? null)) {
                $path = $this->library->find($post['library']);
                $name = basename($path);
                if (filesize($path) > $this->settings->maxImage) {
                    throw new UploadException('Файл больше ' . Files::megabytes($this->settings->maxImage), 413);
                }
            } else {
                $file = $this->incoming($files['file'] ?? null, $this->settings->maxImageSize());
                [$path, $name] = [$file->path, $file->name];
            }

            $result = $this->images->store($path, $field->dir, ($post['compress'] ?? '') === '1', self::format($post));
        } finally {
            $temporary !== null && @unlink($temporary);
        }
        $this->setOriginalName($field->dir, $result['name'], $name);

        return ['original' => $name] + $this->withUrls($field, $result);
    }

    /**
     * Сжатие и смена формата уже загруженной картинки: alt переходит к новой
     */
    private function convertImage(array $post): array
    {
        $field = $this->field($post, Field::IMAGE);
        $name = self::text($post, 'name');
        $format = self::format($post);
        $compress = ($post['compress'] ?? '') === '1';
        if ($format === null && !$compress) {
            throw new UploadException('Не выбран формат', 400);
        }
        set_time_limit(120);
        $result = $this->images->convert($field->dir, $name, $compress, $format);
        if ($result['name'] !== $name && ($alt = $this->getAlt($field->dir, $name)) !== '') {
            $this->setAlt($field->dir, $result['name'], $alt);
        }
        if ($result['name'] !== $name && ($original = $this->getOriginalName($field->dir, $name)) !== '') {
            $this->setOriginalName($field->dir, $result['name'], $original);
        }

        return $this->withUrls($field, $result);
    }

    private function saveAlt(array $post): array
    {
        $field = $this->field($post, Field::IMAGE);
        $name = self::text($post, 'name');
        if (!$this->alts) {
            throw new UploadException('Подписи к картинкам отключены', 400);
        }
        $this->images->find($field->dir, $name);
        $this->setAlt($field->dir, $name, self::text($post, 'alt'));

        return ['alt' => $this->getAlt($field->dir, $name)];
    }

    private function listLibrary(array $post): array
    {
        $field = $this->field($post);

        return $this->library->list(
            self::text($post, 'path'),
            $field->kind === Field::IMAGE,
            self::text($post, 'query'),
            max(0, (int)self::text($post, 'offset')),
        );
    }

    private function deleteFromLibrary(array $post): array
    {
        $this->field($post);
        $this->library->delete(self::text($post, 'path'));

        return [];
    }

    private function copyFile(array $post): array
    {
        $field = $this->field($post, Field::FILE);
        $path = $this->library->find(self::text($post, 'library'));
        $extension = Settings::extension($path);
        if (!in_array($extension, $this->settings->fileExtensions, true)) {
            throw new UploadException('Файлы этого типа загружать нельзя');
        }
        $size = (int)filesize($path);
        if ($size > ($limit = $this->settings->maxSizeFor($path))) {
            throw new UploadException('Файл больше ' . Files::megabytes($limit), 413);
        }
        set_time_limit(300);
        $name = Files::randomName($extension);
        $target = Files::makeDir($this->settings->filesDir) . $name;
        if (!copy($path, $target)) {
            @unlink($target);
            throw new \RuntimeException("Не удалось сохранить $target");
        }

        $this->setOriginalName('', $name, basename($path));

        return ['original' => basename($path)] + $this->finishFile($name, $size, $field, ($post['compress'] ?? '') === '1');
    }

    private function setOriginalName(string $dir, string $name, string $original): void
    {
        $original = trim((string)preg_replace('~[\x00-\x1f\x7f]~', '', mb_scrub($original, 'UTF-8')));
        $original = (string)preg_replace('~^.*[/\\\\]~s', '', $original);
        try {
            $this->names->set($dir, $name, mb_substr($original, 0, NameStore::MAX_LENGTH, 'UTF-8'));
        } catch (\Throwable $e) {
            // файл уже загружен: без исходного имени он останется рабочим
            $this->logger?->error('Исходное имя файла: ' . $e->getMessage());
        }
    }

    private function withUrls(Field $field, array $result): array
    {
        return $result + [
            'url' => $this->images->url($field->dir, $result['name']),
            'preview' => $this->images->previewUrl($field->dir, $result['name']),
        ];
    }

    private static function format(array $post): ?string
    {
        return ($format = self::text($post, 'format')) === '' ? null : $format;
    }

    private static function text(array $post, string $key): string
    {
        return is_string($post[$key] ?? null) ? $post[$key] : '';
    }

    private function uploadChunk(array $post, array $files): array
    {
        $field = $this->field($post, Field::FILE);
        $part = $this->incoming($files['file'] ?? null, $this->settings->partSize());
        set_time_limit(300);

        $result = $this->chunks->accept(
            $this->access->getOwner(),
            $post,
            $part,
            function (string $name, int $size) use ($field, $post): array {
                $this->setOriginalName('', $name, self::text($post, 'file_name'));

                return $this->finishFile($name, $size, $field, ($post['compress'] ?? '') === '1');
            },
        );

        return $result === null ? ['done' => false] : ['done' => true] + $result;
    }

    private function finishFile(string $name, int $size, Field $field, bool $compress): array
    {
        $result = [
            'name' => $name,
            'url' => rtrim($this->settings->filesUrl, '/') . '/' . $name,
            'size' => $size,
            'poster' => null,
            'job' => null,
            'skipped' => false,
        ];
        if (!$this->queue || !Settings::isVideo($name)) {
            return $result;
        }

        // файл уже загружен: сбой обложки или очереди загрузку не отменяет
        $this->queue->makePoster($name);
        $result['poster'] = $this->queue->posterUrl($name);
        if ($compress && !$this->queue->canCompress($name, $field->ref)) {
            $result['skipped'] = true;
        } elseif ($compress) {
            try {
                $result['job'] = $this->queue->enqueue($name, $field->ref)->id;
                $this->startWorker && ($this->startWorker)();
            } catch (\Throwable $e) {
                $this->logger?->error("Очередь видео: " . $e->getMessage());
            }
        }

        return $result;
    }

    private function cancel(array $post): array
    {
        $this->chunks->cancel($this->access->getOwner(), $post['upload_id'] ?? null);

        return [];
    }

    private function videoStatus(array $post): array
    {
        $job = $this->queue?->find((int)(is_scalar($post['job'] ?? null) ? $post['job'] : 0));
        if (!$job) {
            throw new UploadException('Задача не найдена', 404);
        }

        return [
            'status' => $job->status,
            'name' => $job->name,
            'url' => rtrim($this->settings->filesUrl, '/') . '/' . rawurlencode($job->name),
            'poster' => $this->queue->posterUrl($job->name),
            'size_before' => $job->sizeBefore,
            'size_after' => $job->sizeAfter,
        ];
    }

    private function field(array $post, ?string $kind = null): Field
    {
        $field = Field::parse(self::text($post, 'field'), $this->settings->secret, $this->access->getOwner());
        if ($kind !== null && $field->kind !== $kind) {
            throw new UploadException('Поле не принимает такой файл', 400);
        }

        return $field;
    }

    private function send(Response $response): void
    {
        $extra = '';
        while (ob_get_level() > 0) {
            $extra = ob_get_clean() . $extra;
        }
        if (trim($extra) !== '') {
            $this->logger?->error('Лишний вывод в ответе: ' . mb_substr(trim($extra), 0, 2000));
        }

        http_response_code($response->status);
        header('Content-Type: application/json; charset=utf-8');
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: no-store');
        echo $response->toJson();
    }
}
