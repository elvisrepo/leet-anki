import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MicrophoneTestSession } from '../lib/microphone-test';
import { prepareRecordingAudio } from '../lib/recording-audio';
vi.mock('../lib/recording-audio', () => ({ prepareRecordingAudio: vi.fn() }));

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

function setup() {
  const stopTrack = vi.fn();
  const stream = { getTracks: () => [{ stop: stopTrack }], getAudioTracks: () => [{ getSettings: () => ({ echoCancellation: false }) }] } as unknown as MediaStream;
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  const audio = { stream, setGain: vi.fn(), close: vi.fn(), levels: () => ({ peakDb: -12, rmsDb: -20, clipping: false }) };
  vi.mocked(prepareRecordingAudio).mockResolvedValue(audio);
  class Recorder {
    static isTypeSupported = () => true;
    state = 'inactive'; mimeType = 'audio/webm;codecs=opus';
    ondataavailable?: (event: { data: Blob }) => void;
    onstop?: () => void;
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      queueMicrotask(() => {
        this.ondataavailable?.({ data: new Blob(['sample']) });
        this.onstop?.();
      });
    }
  }
  vi.stubGlobal('MediaRecorder', Recorder);
  const callbacks = { deviceId: 'chosen-input', gainDb: 3, echoCancellation: false, browserProcessing: false, onCaptureSettings: vi.fn(), onLevel: vi.fn(), onComplete: vi.fn(), onError: vi.fn() };
  return { stream, audio, getUserMedia, stopTrack, callbacks, session: new MicrophoneTestSession(callbacks) };
}

describe('local microphone test lifecycle', () => {
  it('uses the selected input and recording processing, meters it, and automatically stops', async () => {
    const test = setup();
    await test.session.start();
    expect(test.getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: expect.objectContaining({ deviceId: { exact: 'chosen-input' }, echoCancellation: false, noiseSuppression: false, autoGainControl: false }) }));
    expect(prepareRecordingAudio).toHaveBeenCalledWith(test.stream, 3);
    expect(test.callbacks.onCaptureSettings).toHaveBeenCalledWith({ echoCancellation: false });
    test.session.setGain(6);
    expect(test.audio.setGain).toHaveBeenCalledWith(6);
    await vi.advanceTimersByTimeAsync(15000);
    expect(test.callbacks.onLevel).toHaveBeenCalled();
    expect(test.callbacks.onComplete).toHaveBeenCalledOnce();
    const blob = test.callbacks.onComplete.mock.calls[0][0] as Blob;
    expect(await blob.text()).toBe('sample');
    expect(test.stopTrack).toHaveBeenCalledOnce();
    expect(test.audio.close).toHaveBeenCalledOnce();
    const count = test.callbacks.onLevel.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(test.callbacks.onLevel).toHaveBeenCalledTimes(count);
  });

  it('supports longer bounded practice answers without changing the default mic test', async () => {
    const test = setup();
    const session = new MicrophoneTestSession({ ...test.callbacks, maxSeconds: 30 });
    await session.start();
    await vi.advanceTimersByTimeAsync(15000);
    expect(test.callbacks.onComplete).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(15000);
    expect(test.callbacks.onComplete).toHaveBeenCalledOnce();
    expect(test.stopTrack).toHaveBeenCalledOnce();
  });

  it('preserves the final chunk when manually stopped', async () => {
    const test = setup(); await test.session.start();
    expect(test.session.stop()).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(test.callbacks.onComplete).toHaveBeenCalledOnce();
    expect(test.audio.close).toHaveBeenCalledOnce();
    test.session.dispose();
    expect(test.audio.close).toHaveBeenCalledOnce();
  });

  it('releases permission-delayed streams when the panel closes', async () => {
    const test = setup();
    let resolve!: (stream: MediaStream) => void;
    test.getUserMedia.mockImplementation(() => new Promise<MediaStream>((done) => { resolve = done; }));
    const pending = test.session.start();
    test.session.dispose();
    resolve(test.stream); await pending;
    expect(test.stopTrack).toHaveBeenCalledOnce();
    expect(prepareRecordingAudio).not.toHaveBeenCalled();
    expect(test.callbacks.onComplete).not.toHaveBeenCalled();
  });

  it('suppresses playback after disposal and reports permission failures', async () => {
    const test = setup(); await test.session.start(); test.session.dispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(test.callbacks.onComplete).not.toHaveBeenCalled();
    const blocked = setup(); blocked.getUserMedia.mockRejectedValue(new Error('permission denied'));
    await blocked.session.start();
    expect(blocked.callbacks.onError).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
