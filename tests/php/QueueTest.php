<?php

namespace Simflex\Uploader\Tests;

use Simflex\Uploader\Contract\References;
use Simflex\Uploader\Storage\JsonJobStore;
use Simflex\Uploader\Tests\Support\FakeFfmpeg;
use Simflex\Uploader\Tests\Support\MemoryLogger;
use Simflex\Uploader\Tests\Support\TestCase;
use Simflex\Uploader\Video\Compressor;
use Simflex\Uploader\Video\Job;
use Simflex\Uploader\Video\Process;
use Simflex\Uploader\Video\Queue;

class QueueTest extends TestCase implements References
{
    private FakeFfmpeg $ffmpeg;
    private JsonJobStore $jobs;
    private MemoryLogger $logger;
    private array $renamed = [];
    private bool $renameFails = false;

    private function queue(bool $references = true): Queue
    {
        $this->ffmpeg ??= new FakeFfmpeg();
        $this->jobs = new JsonJobStore($this->root . '/tmp/jobs.json');
        $this->logger ??= new MemoryLogger();
        $compressor = new Compressor($this->settings(), $this->ffmpeg);

        return new Queue($this->settings(), $this->jobs, $compressor, $references ? $this : null, $this->logger);
    }

    public function rename(string $ref, string $old, string $new): void
    {
        if ($this->renameFails) {
            throw new \RuntimeException('база недоступна');
        }
        $this->renamed[] = [$ref, $old, $new];
    }

    public function testMp4IsReplacedInPlace(): void
    {
        $this->put('uf/files/a.mp4', str_repeat('x', 100));
        $queue = $this->queue();
        $id = $queue->enqueue('a.mp4', 'post.video')->id;
        $this->assertSame(1, $queue->runAll());

        $job = $queue->find($id);
        $this->assertSame([Job::DONE, 'a.mp4', 100, 10], [$job->status, $job->name, $job->sizeBefore, $job->sizeAfter]);
        $this->assertSame(['a.mp4'], $this->files('uf/files'));
        $this->assertSame([], $this->renamed);
    }

    public function testMovBecomesMp4WithPosterAndReference(): void
    {
        $this->put('uf/files/a.mov', str_repeat('x', 100));
        $queue = $this->queue();
        $this->assertTrue($queue->makePoster('a.mov'));
        $queue->enqueue('a.mov', 'post.video');
        $name = $queue->runNext()->name;

        $this->assertStringEndsWith('.mp4', $name);
        $this->assertSame([['post.video', 'a.mov', $name]], $this->renamed);
        $expected = [$name, Queue::posterName($name)];
        sort($expected);
        $this->assertSame($expected, $this->files('uf/files'));
        $this->assertSame($name, $queue->currentName('a.mov'));
        $this->assertSame('other.mov', $queue->currentName('other.mov'));
    }

    public function testMovWithoutReferenceStaysAsIs(): void
    {
        $this->put('uf/files/a.mov', str_repeat('x', 100));
        $queue = $this->queue(false);
        $queue->enqueue('a.mov', 'post.video');
        $this->assertSame(Job::DONE, $queue->runNext()->status);
        $this->assertSame(['a.mov'], $this->files('uf/files'));
    }

    public function testBiggerResultIsDropped(): void
    {
        $this->ffmpeg = new FakeFfmpeg(500);
        $this->put('uf/files/a.mp4', str_repeat('x', 100));
        $queue = $this->queue();
        $queue->enqueue('a.mp4');
        $job = $queue->runNext();
        $this->assertSame([Job::DONE, 100], [$job->status, $job->sizeAfter]);
        $this->assertSame(100, filesize($this->root . '/uf/files/a.mp4'));
        $this->assertSame(['a.mp4'], $this->files('uf/files'));
    }

    public function testFailureKeepsSourceAndStopsAfterThreeAttempts(): void
    {
        $this->put('uf/files/a.mp4', str_repeat('x', 100));
        $queue = $this->queue();
        $this->ffmpeg->fail = true;
        $id = $queue->enqueue('a.mp4')->id;
        $this->assertSame(3, $queue->runAll());
        $this->assertSame(Job::FAILED, $queue->find($id)->status);
        $this->assertSame(['a.mp4'], $this->files('uf/files'));
        $this->assertCount(3, $this->logger->messages);
    }

    public function testCutVideoIsNotAccepted(): void
    {
        $this->put('uf/files/a.mp4', str_repeat('x', 100));
        $queue = $this->queue();
        $this->ffmpeg->resultDuration = 4;
        $queue->enqueue('a.mp4');
        $this->assertSame(Job::PENDING, $queue->runNext()->status);
        $this->assertSame(100, filesize($this->root . '/uf/files/a.mp4'));
    }

    public function testSourceSurvivesWhenReferenceCannotBeChanged(): void
    {
        $this->put('uf/files/a.mov', str_repeat('x', 100));
        $this->renameFails = true;
        $queue = $this->queue();
        $queue->enqueue('a.mov', 'post.video');
        $this->assertSame(Job::PENDING, $queue->runNext()->status);
        $this->assertSame(['a.mov'], $this->files('uf/files'));
    }

    public function testCrashedJobReturnsOrFails(): void
    {
        $this->put('uf/files/a.mp4', str_repeat('x', 100));
        $queue = $this->queue();
        $old = time() - Queue::STALE_SECONDS - 10;
        $again = $this->jobs->save(new Job(0, 'a.mp4', 'a.mp4', status: Job::PROCESSING, attempts: 1, updatedAt: $old));
        $dead = $this->jobs->save(new Job(0, 'a.mp4', 'a.mp4', status: Job::PROCESSING, attempts: 3, updatedAt: $old));
        $queue->runAll();
        $this->assertSame([Job::DONE, Job::FAILED], [$queue->find($again)->status, $queue->find($dead)->status]);
    }

    public function testOnlyOneWorker(): void
    {
        $this->put('uf/files/a.mp4', 'x');
        $queue = $this->queue();
        $queue->enqueue('a.mp4');
        $lock = fopen($this->root . '/tmp/video.lock', 'c');
        flock($lock, LOCK_EX);
        $this->assertNull($queue->runNext());
        fclose($lock);
        $this->assertNotNull($queue->runNext());
    }

    public function testMissingFfmpegIsNotFatal(): void
    {
        $this->put('uf/files/a.mp4', 'x');
        $settings = $this->settings(['ffmpeg' => 'no-such-ffmpeg', 'ffprobe' => 'no-such-ffprobe']);
        $queue = new Queue($settings, new JsonJobStore($this->root . '/tmp/jobs.json'), new Compressor($settings));
        $this->assertFalse($queue->makePoster('a.mp4'));
        $this->assertNull($queue->posterUrl('a.mp4'));
    }

    public function testProcess(): void
    {
        $process = new Process();
        $this->assertSame(['code' => 3, 'stdout' => 'out', 'stderr' => 'err'],
            $process->run([PHP_BINARY, '-r', 'fwrite(STDOUT,"out");fwrite(STDERR,"err");exit(3);'], 20));
        // больше буфера канала: раньше на этом программа зависала
        $this->assertSame(300000, strlen($process->run([PHP_BINARY, '-r', 'echo str_repeat("x",300000);'], 20)['stdout']));
        $start = microtime(true);
        $this->assertSame(-2, $process->run([PHP_BINARY, '-r', 'sleep(20);'], 1)['code']);
        $this->assertLessThan(8, microtime(true) - $start);
    }
}
