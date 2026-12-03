import { item, type ContextItem } from './context-wave'

export type StrategyItem = ContextItem & { rejected: string }
export type StrategyWave = Record<string, Record<string, StrategyItem>>

export function repair(text: string, prompt: string, accepted: string[], rejected: string, cue: string, explanation: string): StrategyItem {
  return { ...item('repair', [['Mesaj taslağı', text]], prompt, accepted, cue, explanation), rejected }
}

export function compare(first: string, second: string, prompt: string, accepted: string[], rejected: string,
  cue: string, explanation: string): StrategyItem {
  return { ...item('compare', [['İlk bilgi', first], ['İkinci bilgi', second]], prompt, accepted, cue, explanation), rejected }
}

export function synthesize(first: string, second: string, fields: [string, string], prompt: string, accepted: string[],
  rejected: string, cue: string, explanation: string): StrategyItem {
  return { ...item('synthesis', [['İlk kaynak', first], ['İkinci kaynak', second]], prompt, accepted, cue, explanation, fields), rejected }
}
