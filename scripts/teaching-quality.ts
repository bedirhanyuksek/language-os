import { contextActivityOf } from '../src/content/exercise-schema'
import { receptionExercises, type Course, type Exercise, type Lesson } from '../src/content/schema'
import { modelAudio } from '../src/content/teaching'
import { assess } from '../src/domain/assessment'
import { strategyItems, strategyWave } from '../src/content/curriculum/strategy-wave'
import { levelSchema } from '../src/domain/model'

export type QualityIssue = { severity: 'error' | 'review'; lessonId: string; itemIds: string[]; check: string }
type AudioMode = 'nativeRecording' | 'syntheticRecording' | 'unclassifiedRecording' | 'deviceVoice' | 'script' | 'missing'
type Stage = 'guided' | 'transfer' | 'delayed' | 'foundation' | 'open' | 'reception' | 'vocabulary'
type Row = { stage: Stage; exercise: Exercise }
type Counts = Record<string, number>

function lessonItems(lesson: Lesson): Row[] {
  const { pedagogy: p } = lesson
  return [
    ...lesson.concepts.flatMap(({ variants }) => variants.map((exercise): Row => ({ stage: 'guided', exercise }))),
    { stage: 'open', exercise: lesson.production },
    ...(p ? [
      ...p.checks.flatMap(({ transfer, delayed, foundation }): Row[] => [
        ...transfer.map((exercise): Row => ({ stage: 'transfer', exercise })),
        ...delayed.map((exercise): Row => ({ stage: 'delayed', exercise })),
        ...(foundation ? [{ stage: 'foundation' as const, exercise: foundation.exercise }] : []),
      ]),
      ...p.vocabulary.flatMap(({ recognize, recall, use }) =>
        [recognize, recall, use].map((exercise): Row => ({ stage: 'vocabulary', exercise }))),
      ...receptionExercises(p).map((exercise): Row => ({ stage: 'reception', exercise })),
      ...(p.revision ? [{ stage: 'open' as const, exercise: p.revision }] : []),
    ] : []),
  ]
}

const normalize = (value: string) => value.toLowerCase().normalize('NFC').replace(/’/g, "'").replace(/\s+/g, ' ').trim()

function tokens(value: string) {
  return new Set(normalize(value).match(/[\p{L}\p{N}]+/gu) ?? [])
}

function similarity(first: string, second: string) {
  const x = tokens(first)
  const y = tokens(second)
  if (Math.min(x.size, y.size) < 5) return 0
  return [...x].filter((word) => y.has(word)).length / new Set([...x, ...y]).size
}

function promptSimilarity(a: Exercise, b: Exercise) {
  return similarity(a.prompt, b.prompt)
}

function contextSignature(exercise: Exercise) {
  return contextActivityOf(exercise)?.sources.map(({ text }) => text).join(' / ') ?? exercise.prompt
}

function operation(exercise: Exercise) {
  return contextActivityOf(exercise)?.family ?? (singleSlot(exercise) ? 'single-word-form' :
    exercise.kind === 'open' ? 'open-production' : exercise.kind === 'single' ? 'select' :
      exercise.kind === 'matching' ? 'associate' : 'controlled-response')
}

const singleWordWarning = 'Aktarım ve gecikmede tek sözcüklü boşluklar baskın'
const retained = new Map([
  ['en.simple-form', 'Bir kayıt alanına tam değer yazmak günlük hayattaki işlemin kendisi.'],
  ['en.compact-safety-note', 'Ortaç biçimi ölçülüyor, bazı aktarım maddeleri zaten tam kural cümlesi istiyor.'],
  ['ru.numbers', 'Ruble biçimi ve tam saat yazımı hedefin kendisi.'],
  ['es.numeros', 'Fiyatı yazıyla aktarmak ve cuesta uyumu için kısa cevap doğrudan ölçüm.'],
])

const workRemaining: Record<string, { family: string; ids: string[]; risk: string }> = {
  'message': {
    family: 'repair', ids: ['ru.service', 'ru.complaint', 'ru.culture', 'ru.study'],
    risk: 'Hitap, nezaket, kip ve hâl değişikliklerinde anlamı koruyan doğal alternatifler doğrulanmalı.',
  },
  'narrative': {
    family: 'compare', ids: ['ru.routes', 'ru.aspect', 'ru.account', 'ru.feelings-story', 'ru.film-reaction'],
    risk: 'Zaman sırası, görünüş veya bakış açısı korunmalı. Birden çok doğal anlatım mümkün.',
  },
  'sources': {
    family: 'synthesis', ids: ['ru.synthesis', 'ru.register', 'ru.implication', 'ru.intercultural', 'ru.shared-courtyard', 'ru.street-lighting', 'ru.participle'],
    risk: 'Kaynak, kesinlik, koşul ve fail bilgisi korunmalı. Anahtarın kapsamı ana dil incelemesi gerektiriyor.',
  },
}

type Audit = ReturnType<typeof teachingQuality>

export function classifySingleWordCandidates(before: Audit, after: Audit) {
  return before.issues.filter(({ check }) => check === singleWordWarning).map(({ lessonId, itemIds }) => {
    const lesson = before.lessons.find(({ id }) => id === lessonId)!
    const current = after.lessons.find(({ id }) => id === lessonId)!
    const keep = retained.get(lessonId)
    const followup = Object.values(workRemaining).find(({ ids }) => ids.includes(lessonId))
    const changed = Object.hasOwn(strategyWave, lessonId)
    if (!keep && !changed && !followup) throw new Error(`${lessonId}: tek sözcüklü görev adayı sınıflandırılmadı.`)
    return {
      lessonId, itemIds, language: lesson.language, level: lesson.band, objective: lesson.objective,
      status: changed ? 'converted' : keep ? 'retain' : 'follow-up',
      family: changed ? [...new Set(Object.values(strategyWave[lessonId]).map(({ family }) => family))] :
        keep ? ['single-word-form'] : [followup!.family],
      risk: keep ?? followup?.risk ?? 'Bağlamı, çekimi veya anlamı değiştiren yanıtlar ve doğal varyantlar denetlendi. Anahtar kapalı uçlu.',
      before: lesson.checkItems, after: current.checkItems,
    }
  })
}

function count(items: string[]): Counts {
  const totals: Counts = {}
  for (const item of items) totals[item] = (totals[item] ?? 0) + 1
  return totals
}

function scoringAnswers(exercise: Exercise) {
  if (exercise.kind === 'fill' || exercise.kind === 'short') return exercise.accepted
  if (exercise.kind === 'open') return [exercise.sample]
  return [exercise.accepted]
}

function singleSlot(exercise: Exercise) {
  return exercise.kind === 'fill' && /_{2,}/.test(exercise.prompt) &&
    exercise.accepted.every((value) => !/\s/.test(value.trim()))
}

export function teachingQuality(courses: Course[], options: { recordingExists: (src: string) => boolean;
  overrides?: ReadonlyMap<string, Exercise>; nativeRecording?: (src: string) => boolean }) {
  const issues: QualityIssue[] = []
  const lessons = courses.flatMap((course) => {
    const visited = new Set<string>()
    const byObjective = new Map(course.unit.lessons.map((lesson) => [lesson.objective.id, lesson]))
    return course.unit.lessons.map((lesson) => {
      const { pedagogy: p, objective, id } = lesson
      const issue = (severity: QualityIssue['severity'], check: string, itemIds: string[] = [id]) =>
        issues.push({ severity, check, lessonId: id, itemIds })
      for (const prerequisite of lesson.prerequisites) {
        const owner = byObjective.get(prerequisite)
        if (!visited.has(prerequisite) || !owner ||
          levelSchema.options.indexOf(owner.objective.level) > levelSchema.options.indexOf(objective.level)) {
          issue('error', 'Ön koşul eksik, döngüde veya daha yüksek bantta', [prerequisite])
        }
      }
      visited.add(objective.id)
      const items = lessonItems(lesson).map(({ exercise, stage }) => ({ stage, exercise: options.overrides?.get(exercise.id) ?? exercise }))
      const byId = new Map(items.map(({ exercise }) => [exercise.id, exercise]))
      const itemById = (exercise: Exercise) => byId.get(exercise.id)!
      const applicable = items.filter(({ stage }) => stage === 'transfer' || stage === 'delayed')
      const singleSlotCount = applicable.filter(({ exercise }) => singleSlot(exercise)).length
      if (!lesson.teaching?.models.length || !lesson.explanation.length) issue('review', 'Yapılandırılmış öğretim örneği ve açıklaması incelenmeli')
      if (!p || lesson.production.kind !== 'open' || !lesson.concepts.some(({ variants }) => variants.length)) {
        issue('review', 'Rehberli uygulama, aktarım veya açık üretim basamağı eksik')
      }
      if (singleSlotCount >= 4 && singleSlotCount / applicable.length >= .75) {
        issue('review', singleWordWarning,
          applicable.filter(({ exercise }) => singleSlot(exercise)).map(({ exercise }) => exercise.id))
      }
      const runs: string[][] = []
      for (const stage of ['transfer', 'delayed'] as const) {
        let run: Row[] = []
        for (const row of applicable.filter((row) => row.stage === stage)) {
          if (run.length && operation(run[0].exercise) !== operation(row.exercise)) {
            if (run.length >= 3) runs.push(run.map(({ exercise }) => exercise.id))
            run = []
          }
          run.push(row)
        }
        if (run.length >= 3) runs.push(run.map(({ exercise }) => exercise.id))
      }
      for (const run of runs) issue('review', 'Madde bankasında aynı işlem en az üç kez sıralanıyor', run)
      let nearPairs = 0
      for (const check of p?.checks ?? []) {
        for (const transfer of check.transfer.map(itemById)) for (const delayed of check.delayed.map(itemById)) {
          const a = contextActivityOf(transfer)
          const b = contextActivityOf(delayed)
          const samePrompt = normalize(transfer.prompt) === normalize(delayed.prompt)
          const sourcesA = a?.sources.map(({ text }) => normalize(text)) ?? []
          const sourcesB = b?.sources.map(({ text }) => normalize(text)) ?? []
          const repeatedContext = sourcesA.length === sourcesB.length && sourcesA.every((text) => sourcesB.includes(text))
          const nearCopy = promptSimilarity(transfer, delayed) >= .72
          const nearSource = Boolean(a && b && sourcesA.some((first) => sourcesB.some((second) =>
            first === second || similarity(first, second) >= .72)))
          if ((samePrompt && repeatedContext) || (nearCopy && !a && !b) || nearSource) nearPairs++
          if (samePrompt && repeatedContext) {
            issue('error', 'Aktarım ile gecikmeli kontrol aynı soru ve bağlamı kullanıyor', [transfer.id, delayed.id])
          } else if ((nearCopy && !a && !b) || nearSource) {
            issue('review', 'Aktarım ve gecikmeli soru iskeletleri veya kaynakları benzer', [transfer.id, delayed.id])
          }
        }
      }
      if (p && (p.reviewAfterHours < 24 || !p.checks.every(({ delayed }) => delayed.length >= 2))) {
        issue('error', 'Gecikmeli kontrol eşiği veya yeni deneme seçeneği eksik')
      }
      for (const { exercise } of items) {
        const expected = exercise.kind === 'open' ? 'review_required' : 'correct'
        if (scoringAnswers(exercise).some((answer) => assess(exercise, answer, course.language).outcome !== expected)) {
          issue('error', 'Yayımlanan anahtar veya açık üretim sonucu değerlendiriciyle uyuşmuyor', [exercise.id])
        }
        if ((exercise.kind === 'fill' || exercise.kind === 'short') && exercise.accepted.some((answer, index) =>
          exercise.accepted.slice(index + 1).some((other) => assess({ ...exercise, accepted: [answer] }, other, course.language).outcome === 'correct'))) {
          issue('review', 'Cevap alternatifleri normalleştirme sonrası eşdeğer', [exercise.id])
        }
        if (course.language === 'ru' && exercise.skill === 'grammar' && (exercise.kind === 'fill' || exercise.kind === 'short') &&
          exercise.accepted.some((answer) => /[a-z]{2,}/i.test(answer) && !/\p{Script=Cyrillic}/u.test(answer))) {
          issue('review', 'Rusça dil bilgisi anahtarında Latin yazımlı yanıt incelenmeli', [exercise.id])
        }
        if (exercise.kind === 'short' && exercise.activity && exercise.activity.family !== 'synthesis' &&
          exercise.accepted.some((answer) => exercise.activity?.sources.some(({ text }) =>
            tokens(answer).size >= 4 && normalize(text).includes(normalize(answer))))) {
          issue('review', 'Beklenen yanıtın tümü kaynakta aynen görünüyor', [exercise.id])
        }
        const activity = contextActivityOf(exercise)
        const strategy = strategyItems.get(exercise.id)
        if (strategy && activity) {
          const feedbackWords = tokens(exercise.explanation)
          const questionWords = tokens([exercise.prompt, contextSignature(exercise), ...strategy.accepted].join(' '))
          if (![...feedbackWords].some((word) => word.length >= 4 && questionWords.has(word))) {
            issue('review', 'Açıklamada soru, kaynak veya anahtarla sözcük ortaklığı yok', [exercise.id])
          }
          if (assess(exercise, strategy.rejected, course.language).outcome !== 'incorrect') {
            issue('error', 'Hedeflenen yanlış yanıt yeni etkinlikte kabul ediliyor', [exercise.id])
          }
          if (new Set(activity.sources.map(({ text }) => normalize(text))).size !== activity.sources.length) {
            issue('error', 'Karşılaştırma veya birleştirme kaynakları aynı', [exercise.id])
          }
          if (scoringAnswers(exercise).some((answer) => typeof answer === 'string' && normalize(answer) === normalize(activity.cue))) {
            issue('review', 'İpucu doğru yanıtı aynen veriyor', [exercise.id])
          }
        }
        if ((exercise.kind === 'fill' || exercise.kind === 'short') && exercise.explanation.trim() === exercise.prompt.trim()) {
          issue('review', 'Geri bildirim yalnızca soruyu tekrarlıyor', [exercise.id])
        }
      }
      let audioMode: AudioMode = 'missing'
      if (p) {
        const audio = p.listening.audio
        audioMode = lesson.teaching?.audioMode === 'script-practice' ? 'script' : audio.kind === 'synthesis' ? 'deviceVoice' :
          !options.recordingExists(audio.src) ? 'missing' : audio.synthetic ? 'syntheticRecording' :
            options.nativeRecording?.(audio.src) ? 'nativeRecording' : 'unclassifiedRecording'
        if (audioMode === 'missing') issue('error', 'Yayımlanan dinleme kaydı bulunamadı veya boş', [p.listening.main.id, p.listening.detail.id])
      }
      const resources = [
        ...(!lesson.teaching?.audioMode ? (lesson.teaching?.models ?? []).map((_, index) =>
          ({ audio: modelAudio(id, index, course.language), item: `${id}.model.${index + 1}` })) : []),
        ...[p?.receptionRetry?.listening, p?.diagnostic?.listening].flatMap((entry) => entry
          ? [{ audio: entry.audio, item: entry.detail.id }] : []),
        ...(p?.vocabulary.flatMap(({ audio, cardId }) => audio ? [{ audio, item: cardId }] : []) ?? []),
      ]
      for (const { audio, item } of resources) {
        if (audio.kind === 'recording' && !options.recordingExists(audio.src)) issue('error', 'Bağlı ses kaynağı eksik veya boş', [item])
      }
      return { id, language: course.language, band: objective.level, objective: objective.description, prerequisites: lesson.prerequisites,
        context: lesson.speaking?.context ?? 'unclassified',
        teachingModels: lesson.teaching?.models.length ?? 0, rubricCriteria: p?.rubric.length ?? 0,
        reviewAfterHours: p?.reviewAfterHours, audioMode, stages: count(items.map(({ stage }) => stage)),
        skills: count(items.filter(({ exercise }) => exercise.skill !== 'listening' || audioMode !== 'script')
          .map(({ exercise }) => exercise.skill)), kinds: count(items.map(({ exercise }) => exercise.kind)),
        families: count(items.flatMap(({ exercise }) => contextActivityOf(exercise)?.family ?? [])),
        checkItems: applicable.map(({ stage, exercise }) => ({
          id: exercise.id, stage, operation: operation(exercise), prompt: exercise.prompt, context: contextSignature(exercise),
        })),
        operations: count(applicable.map(({ exercise }) => operation(exercise))),
        contextCount: new Set(applicable.map(({ exercise }) => normalize(contextSignature(exercise)))).size,
        authoredContexts: new Set(applicable.filter(({ exercise }) => contextActivityOf(exercise))
          .map(({ exercise }) => normalize(contextSignature(exercise)))).size,
        answerVariants: applicable.reduce((sum, { exercise }) => sum + scoringAnswers(exercise).length, 0),
        nearPairs, operationRuns: runs.length, singleSlotCount, checks: applicable.length, exerciseCount: items.length }
    })
  })
  const groups = new Map<string, typeof lessons>()
  for (const lesson of lessons) {
    const band = `${lesson.language} ${lesson.band}`
    const group = groups.get(band) ?? []
    group.push(lesson)
    groups.set(band, group)
  }
  const groupsSummary = [...groups].map(([band, list]) => ({
    band, lessons: list.length, contextLessons: list.filter(({ families }) => Object.keys(families).length).length,
    contexts: count(list.map(({ context }) => context)), audio: count(list.map(({ audioMode }) => audioMode)),
    checks: list.reduce((sum, row) => sum + row.checks, 0), singleSlot: list.reduce((sum, row) => sum + row.singleSlotCount, 0),
  }))
  return { lessons, groups: groupsSummary, issues }
}
