import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareRecordingAudio } from '../lib/recording-audio';

afterEach(() => vi.unstubAllGlobals());

describe('recording microphone processing', () => {
  function setup(resumeFails = false) {
    const track = { stop: vi.fn() };
    const source = { connect: vi.fn(), disconnect: vi.fn() };
    const filters: { connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; frequency: { value: number }; Q: { value: number } }[] = [];
    const destination = { stream: { getTracks: () => [track] }, channelCount: 2, channelCountMode: 'max' };
    const close = vi.fn().mockResolvedValue(undefined);
    const speakers = {};
    class Context {
      state = 'running';
      destination = speakers;
      createMediaStreamSource = () => source;
      createMediaStreamDestination = () => destination;
      createBiquadFilter = () => {
        const filter = { connect: vi.fn(), disconnect: vi.fn(), frequency: { value: 0 }, Q: { value: 0 } };
        filters.push(filter);
        return filter;
      };
      resume = resumeFails ? vi.fn().mockRejectedValue(new Error('blocked')) : vi.fn().mockResolvedValue(undefined);
      close = close;
    }
    vi.stubGlobal('AudioContext', Context);
    return { source, filters, destination, close, track, speakers };
  }

  it('routes only to the mono recording stream and releases the graph on stop', async () => {
    const mock = setup();
    const audio = await prepareRecordingAudio({} as MediaStream);
    expect(audio.stream).toBe(mock.destination.stream);
    expect(mock.destination.channelCount).toBe(1);
    expect(mock.source.connect).toHaveBeenCalledWith(mock.filters[0]);
    expect(mock.filters[0].connect).toHaveBeenCalledWith(mock.filters[1]);
    expect(mock.filters[1].connect).toHaveBeenCalledWith(mock.destination);
    for (const node of [mock.source, ...mock.filters]) expect(node.connect).not.toHaveBeenCalledWith(mock.speakers);
    audio.close();
    expect(mock.track.stop).toHaveBeenCalledOnce();
    expect(mock.close).toHaveBeenCalledOnce();
    expect(mock.source.disconnect).toHaveBeenCalledOnce();
    mock.filters.forEach((node) => expect(node.disconnect).toHaveBeenCalledOnce());
  });

  it('closes the audio context if browser audio processing cannot start', async () => {
    const mock = setup(true);
    await expect(prepareRecordingAudio({} as MediaStream)).rejects.toThrow('blocked');
    expect(mock.close).toHaveBeenCalledOnce();
  });
});
