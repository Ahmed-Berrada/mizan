/** The part of sherpa-onnx-node used here; the package ships no types and is CommonJS. */
declare module 'sherpa-onnx-node' {
  interface OfflineStream {
    acceptWaveform(wave: { samples: Float32Array; sampleRate: number }): void;
  }
  interface OfflineRecognizer {
    createStream(): OfflineStream;
    decodeAsync(stream: OfflineStream): Promise<{ text: string }>;
  }
  const sherpa: { OfflineRecognizer: new (config: object) => OfflineRecognizer };
  export default sherpa;
}
