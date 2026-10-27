export function boundedMicrophoneGain(db: number): number {
  return Number.isFinite(db) ? Math.max(-12, Math.min(12, db)) : 0;
}

export function microphoneLevels(samples: Float32Array) {
  let peak = 0, sum = 0;
  for (const value of samples) { peak = Math.max(peak, Math.abs(value)); sum += value * value; }
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  return { peakDb: 20 * Math.log10(Math.max(peak, 0.00001)), rmsDb: 20 * Math.log10(Math.max(rms, 0.00001)), clipping: peak >= 0.98 };
}

/** Remove low-frequency mic/desk rumble without monitoring the microphone. */
export async function prepareRecordingAudio(input: MediaStream, gainDb = 0): Promise<{
  stream: MediaStream;
  close: () => void;
  setGain: (db: number) => void;
  levels: () => ReturnType<typeof microphoneLevels>;
}> {
  const context = new AudioContext();
  try {
    const source = context.createMediaStreamSource(input);
    const destination = context.createMediaStreamDestination();
    destination.channelCount = 1;
    destination.channelCountMode = 'explicit';
    // Fourth-order Butterworth high-pass: ~20 dB reduction at 80 Hz,
    // while the response at 200 Hz remains within 0.3 dB of unity.
    const filters = [0.5411961, 1.3065630].map((q) => {
      const filter = context.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 140;
      filter.Q.value = q;
      return filter;
    });
    // Target the residual ~80 Hz keyboard/desk resonance without raising
    // the speech high-pass cutoff. A finite cut preserves more low voice tone.
    const rumble = context.createBiquadFilter();
    rumble.type = 'peaking';
    rumble.frequency.value = 80;
    rumble.Q.value = 1.5;
    rumble.gain.value = -12;
    filters.push(rumble);
    source.connect(filters[0]);
    filters[0].connect(filters[1]);
    filters[1].connect(filters[2]);
    const gain = context.createGain();
    gain.gain.value = 10 ** (boundedMicrophoneGain(gainDb) / 20);
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    filters[2].connect(gain);
    gain.connect(analyser);
    analyser.connect(destination);
    const samples = new Float32Array(analyser.fftSize);
    await context.resume();
    if (context.state !== 'running') throw new Error('Microphone audio processing could not start');
    return {
      stream: destination.stream,
      setGain: (db) => gain.gain.setTargetAtTime(10 ** (boundedMicrophoneGain(db) / 20), context.currentTime, 0.02),
      levels: () => { analyser.getFloatTimeDomainData(samples); return microphoneLevels(samples); },
      close: () => {
        source.disconnect();
        filters.forEach((filter) => filter.disconnect());
        gain.disconnect();
        analyser.disconnect();
        destination.stream.getTracks().forEach((track) => track.stop());
        void context.close().catch(() => {});
      },
    };
  } catch (error) {
    void context.close().catch(() => {});
    throw error;
  }
}
