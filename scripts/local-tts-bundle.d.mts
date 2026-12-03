export function verifiedLocalTtsClips(directory: string): {
  src: string; text: string; file: string; segmentStarts: number[];
  model: { id: 'kokoro-82m-onnx' | 'silero-v5-cis-base'; source: string; license: string }
}[]

export function writeLocalTtsIndex(directory: string, items: readonly unknown[]): void
