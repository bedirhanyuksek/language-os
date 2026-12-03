declare module 'virtual:language-os-local-tts' {
  const clips: Record<string, {
    text: string
    url: string
    model: { id: string; source: string; license: string }
    segmentStarts: number[]
  }>
  export default clips
}
