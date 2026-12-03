import type { StrategyItem } from './strategy-item'
import { englishStrategyWave } from './strategy-wave-en'
import { spanishStrategyWave } from './strategy-wave-es'
import { russianStrategyWave } from './strategy-wave-ru'

export const strategyWave = { ...englishStrategyWave, ...russianStrategyWave, ...spanishStrategyWave }
export const strategyItems = new Map<string, StrategyItem>(Object.entries(strategyWave).flatMap(([lessonId, items]) =>
  Object.entries(items).map(([suffix, item]) => [`${lessonId}.${suffix}`, item] as const)))
