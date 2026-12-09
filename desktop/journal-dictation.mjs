import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const handy = process.platform === 'darwin' ? '/Applications/Handy.app/Contents/MacOS/Handy' : 'handy';
const maxBytes = 44 + 120 * 16000 * 2;

export async function transcribeJournalAudio(wav, signal) {
  if (!(wav instanceof ArrayBuffer) || wav.byteLength <= 44 || wav.byteLength > maxBytes) {
    throw new Error('Record up to two minutes of audio at a time.');
  }

  const audio = Buffer.from(wav);
  // Accept only the canonical PCM layout produced by the journal recorder.
  if (audio.toString('ascii', 0, 4) !== 'RIFF' || audio.readUInt32LE(4) !== audio.length - 8
    || audio.toString('ascii', 8, 16) !== 'WAVEfmt ' || audio.readUInt32LE(16) !== 16
    || audio.readUInt16LE(20) !== 1 || audio.readUInt16LE(22) !== 1 || audio.readUInt32LE(24) !== 16000
    || audio.readUInt32LE(28) !== 32000 || audio.readUInt16LE(32) !== 2 || audio.readUInt16LE(34) !== 16
    || audio.toString('ascii', 36, 40) !== 'data' || audio.readUInt32LE(40) !== audio.length - 44 || audio.length % 2) {
    throw new Error('The recording could not be read. Try recording again.');
  }

  const directory = await mkdtemp(join(tmpdir(), 'leetanki-dictation-'));
  try {
    const file = join(directory, 'recording.wav');
    await writeFile(file, audio, { mode: 0o600, signal });
    const { stdout } = await run(handy, ['--transcribe-file', file, '--json'], {
      env: { ...process.env, RUST_LOG: 'error' },
      timeout: 120_000,
      maxBuffer: 512_000,
      signal,
      windowsHide: true,
    });
    const result = JSON.parse(stdout.trim().split(/\r?\n/).at(-1) || 'null');
    if (typeof result?.text !== 'string') throw new Error('Unexpected Handy result');
    return result.text.trim();
  } catch (error) {
    if (signal.aborted) throw new Error('Dictation canceled.');
    if (error.code === 'ENOENT') throw new Error('Handy could not be found. Install Handy so the desktop app can run it.');
    if (error.killed) throw new Error('Handy took too long to transcribe. Try a shorter recording.');
    if (/load_model|no model selected/i.test(error.stderr || '')) {
      throw new Error('Open Handy and select an installed transcription model, then try again.');
    }
    if (/unexpected argument/i.test(error.stderr || '')) {
      throw new Error('Update Handy to a version with the --transcribe-file command, then try again.');
    }
    throw new Error('Handy could not transcribe this recording. Check that your selected model works in Handy, then try again.');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
