/** Remove low-frequency mic/desk rumble without monitoring the microphone. */
export async function prepareRecordingAudio(input: MediaStream): Promise<{
  stream: MediaStream;
  close: () => void;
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
    source.connect(filters[0]);
    filters[0].connect(filters[1]);
    filters[1].connect(destination);
    await context.resume();
    if (context.state !== 'running') throw new Error('Microphone audio processing could not start');
    return {
      stream: destination.stream,
      close: () => {
        source.disconnect();
        filters.forEach((filter) => filter.disconnect());
        destination.stream.getTracks().forEach((track) => track.stop());
        void context.close().catch(() => {});
      },
    };
  } catch (error) {
    void context.close().catch(() => {});
    throw error;
  }
}
