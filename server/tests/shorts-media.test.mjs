import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createVideoWorkspace } from '../dist/ai/video-import/services/video-workspace.service.js';
import { videoTools } from '../dist/ai/video-import/config/video-tools.config.js';
import { runVideoProcess } from '../dist/ai/video-import/services/video-process.service.js';
import { fingerprintVideo } from '../dist/shorts/shorts-media.js';
import { sameShort } from '../dist/shorts/shorts-fingerprint.js';

test('real FFmpeg extracts bounded frame hashes and a poster from a synthetic video', { skip: process.env.SHORTS_MEDIA_TEST !== '1', timeout: 60000 }, async () => {
  const workspace = await createVideoWorkspace(), file = join(workspace.directory, 'fixture.mp4'), signal = AbortSignal.timeout(45000);
  try {
    await runVideoProcess(videoTools().ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=128x192:rate=12', '-t', '6', '-c:v', 'libx264', '-threads', '1', '-pix_fmt', 'yuv420p', '-y', file], { cwd: workspace.directory, signal });
    const a = await fingerprintVideo(file, workspace.directory, 6, signal);
    const b = await fingerprintVideo(file, workspace.directory, 6, signal);
    assert.ok(a.frames.length >= 3 && a.frames.length <= 96);
    assert.ok(a.posterSize > 0); assert.deepEqual(a.frames, b.frames);
    assert.ok(a.frames.every(frame => /^[a-f0-9]{16}$/.test(frame.hash)));
    const compressed = join(workspace.directory, 'compressed.mp4');
    await runVideoProcess(videoTools().ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-i', file, '-vf', 'scale=96:144', '-c:v', 'libx264', '-threads', '1', '-crf', '30', '-y', compressed], { cwd: workspace.directory, signal });
    const c = await fingerprintVideo(compressed, workspace.directory, 6, signal);
    assert.equal(sameShort({ duration: 6, frames: a.frames }, { duration: 6, frames: c.frames }), true, JSON.stringify({ original: a.frames, compressed: c.frames }));
  } finally { await workspace.cleanup(); }
});
