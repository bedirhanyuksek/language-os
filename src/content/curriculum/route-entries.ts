// These lessons teach their own target structures. A completed B1 placement
// opens guided work on them without requiring the interview-experience lesson.
const b1Entries = new Set(['en.story', 'en.opinion', 'en.venue-rules'])

export function isEnglishB1Entry(id: string) {
  return b1Entries.has(id)
}
