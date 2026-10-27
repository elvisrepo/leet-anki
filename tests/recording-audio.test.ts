import { afterEach, describe, expect, it, vi } from 'vitest';
import { boundedMicrophoneGain, microphoneLevels, prepareRecordingAudio } from '../lib/recording-audio';

afterEach(() => vi.unstubAllGlobals());

describe('recording microphone processing', () => {
  function setup(resumeFails = false) {
    const track = { stop: vi.fn() };
    const source = { connect: vi.fn(), disconnect: vi.fn() };
    const filters: { connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; frequency: { value: number }; Q: { value: number }; gain: { value: number } }[] = [];
    const destination = { stream: { getTracks: () => [track] }, channelCount: 2, channelCountMode: 'max' };
    const close = vi.fn().mockResolvedValue(undefined);
    const speakers = {};
    const gain = { gain: { value: 1, setTargetAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() };
    const analyser = { fftSize: 0, getFloatTimeDomainData: (values: Float32Array) => values.fill(0.5), connect: vi.fn(), disconnect: vi.fn() };
    class Context {
      state = 'running';
      currentTime = 0;
      createGain = () => gain;
      createAnalyser = () => analyser;
      destination = speakers;
      createMediaStreamSource = () => source;
      createMediaStreamDestination = () => destination;
      createBiquadFilter = () => {
        const filter = { connect: vi.fn(), disconnect: vi.fn(), frequency: { value: 0 }, Q: { value: 0 }, gain: { value: 0 } };
        filters.push(filter);
        return filter;
      };
      resume = resumeFails ? vi.fn().mockRejectedValue(new Error('blocked')) : vi.fn().mockResolvedValue(undefined);
      close = close;
    }
    vi.stubGlobal('AudioContext', Context);
    return { source, filters, destination, close, track, speakers, gain, analyser };
  }

  it('routes only to the mono recording stream and releases the graph on stop', async () => {
    const mock = setup();
    const audio = await prepareRecordingAudio({} as MediaStream);
    expect(audio.stream).toBe(mock.destination.stream);
    expect(mock.destination.channelCount).toBe(1);
    expect(mock.source.connect).toHaveBeenCalledWith(mock.filters[0]);
    expect(mock.filters[0].connect).toHaveBeenCalledWith(mock.filters[1]);
    expect(mock.filters[1].connect).toHaveBeenCalledWith(mock.filters[2]);
    expect(mock.filters[2].connect).toHaveBeenCalledWith(mock.gain);
    expect(mock.gain.connect).toHaveBeenCalledWith(mock.analyser);
    expect(mock.analyser.connect).toHaveBeenCalledWith(mock.destination);
    for (const node of [mock.source, ...mock.filters, mock.gain, mock.analyser]) expect(node.connect).not.toHaveBeenCalledWith(mock.speakers);
    audio.close();
    expect(mock.track.stop).toHaveBeenCalledOnce();
    expect(mock.close).toHaveBeenCalledOnce();
    expect(mock.source.disconnect).toHaveBeenCalledOnce();
    mock.filters.forEach((node) => expect(node.disconnect).toHaveBeenCalledOnce());
  });

  it('uses the same adjustable gain for the encoder and post-gain meter', async () => {
    const mock = setup();
    const audio = await prepareRecordingAudio({} as MediaStream, 6);
    expect(mock.gain.gain.value).toBeCloseTo(10 ** (6 / 20));
    audio.setGain(-6);
    expect(mock.gain.gain.setTargetAtTime).toHaveBeenCalledWith(10 ** (-6 / 20), 0, 0.02);
    expect(audio.levels().peakDb).toBeCloseTo(-6.0206);
    audio.close();
  });

  it('reports silence, normal levels, and clipping without invalid meter values', () => {
    expect(microphoneLevels(new Float32Array()).peakDb).toBe(-100);
    expect(microphoneLevels(new Float32Array([1, -1])).clipping).toBe(true);
    expect(microphoneLevels(new Float32Array([0.1, -0.1])).rmsDb).toBeCloseTo(-20);
    expect(boundedMicrophoneGain(NaN)).toBe(0);
    expect(boundedMicrophoneGain(100)).toBe(12);
    expect(boundedMicrophoneGain(-100)).toBe(-12);
  });

  it('closes the audio context if browser audio processing cannot start', async () => {
    const mock = setup(true);
    await expect(prepareRecordingAudio({} as MediaStream)).rejects.toThrow('blocked');
    expect(mock.close).toHaveBeenCalledOnce();
  });
});
