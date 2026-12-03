declare module 'virtual:language-os-local-tts' {
  const clips: Record<string, {
    url: string
    text: string
    model: { id: 'kokoro-82m-onnx' | 'silero-v5-cis-base'; source: string; license: string }
    segmentStarts: number[]
  }>
  export default clips
}
