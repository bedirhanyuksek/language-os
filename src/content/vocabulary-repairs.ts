type PoolRepair = {
  example?: string
  meaning?: string
  usage?: string
  pronunciation?: string
  recallAlternatives?: string[]
  delayedPrompt?: string
  delayedAlternatives?: string[]
  objectiveId?: string
}

// The original published slices remain the source of historical exercises.
export const poolRepairs: Readonly<Record<string, PoolRepair>> = {
  'en.pool-year-one-2.005': {
    recallAlternatives: ['laundry hamper'],
    delayedAlternatives: ['laundry hamper'],
    usage: 'Kirli çamaşırların konduğu kaba laundry basket denir. Aynı bağlamda laundry hamper da kullanılır.',
  },
  'ru.pool-year-one-zz-1.079': {
    example: 'У вокзала построили новую эстакаду.',
    pronunciation: 'эстака́да',
    usage: 'Эстака́да, yükseltilmiş geçiş yoludur. Построили fiilinin nesnesi эстакаду olur. Начинается ile özne yalın hâlde эстакада kalır.',
  },
  'ru.pool-year-one-zz-1.044': {
    objectiveId: 'ru.housing.objective',
    pronunciation: 'протека́ющая труба́',
    usage: 'Протека́ющая, su sızdıran anlamındadır ve dişil труба́ ile uyumludur. Örnekte sızıntının nerede olduğunu bu ifadeyle bildir.',
  },
  'ru.pool-year-one-zz-1.064': { pronunciation: 'пульвериза́тор' },
  'ru.pool-year-one-zz-1.100': { pronunciation: 'пропылесо́сить ковёр' },
  'es.pool-year-one-2.004': {
    meaning: 'pişirme fırını (cihaz)',
    usage: 'El horno, ekmek veya yemek pişirilen cihazdır. Ekmek satın aldığın işletmeye la panadería denir.',
  },
  'es.pool-year-one-z-1.005': {
    meaning: 'ekmek fırını (işletme)',
    usage: 'La panadería, ekmeğin yapıldığı veya satıldığı işletmedir. Ekmeği pişiren cihaza el horno denir.',
  },
  'es.pool-year-one-zz-4.084': {
    delayedAlternatives: ['vereda'],
    usage: 'Senda dişildir. Nuestra senda ve bazı bölgelerde nuestra vereda denebilir. Eş anlamlı sendero erildir ve nuestro sendero biçimini gerektirir.',
  },
  'es.pool-year-one-zz-3.085': {
    delayedPrompt: 'Para usar el proyector y cargar el móvil a la vez, trae tu ___ al aula. (“çoklu priz”)',
    usage: 'Una regleta, tek duvar prizinden birden çok cihazı besler. Bazı bölgelerde multicontacto denir.',
  },
}

// These are equivalents in the published uses, not a rule for merging synonyms.
// The aliases continue to resolve as their own cards for lessons, drafts and backups.
export const canonicalVocabularyAliases = new Map<string, string>([
  ['en.education-talk.word.1', 'en.update.word.1'],
  ['en.platform-check.word.2', 'en.station.word.1'],
  ['en.lost-property.word.2', 'en.instructions.word.2'],
  ['en.consumer-terms.word.2', 'en.cost-scenario.word.2'],
  ['en.pool-year-one-2.073.card', 'en.emotion.word.3'],
  ['en.pool-year-one-1.003.card', 'en.pool-foundations-a2.coat-hanger.card'],
  ['en.pool-year-one-next-2.108.card', 'en.pool-year-one-2.003.card'],
  ['en.pool-year-one-z-2.004.card', 'en.pool-year-one-2.005.card'],
  ['en.pool-year-one-next-2.036.card', 'en.pool-year-one-2.009.card'],
  ['en.pool-year-one-zz-1.015.card', 'en.pool-year-one-2.065.card'],
  ['en.pool-year-one-zz-2.028.card', 'en.pool-year-one-3.013.card'],
  ['ru.seminar.word.5', 'ru.synthesis.word.1'],
  ['ru.literary.word.1', 'ru.fiction.word.1'],
  ['ru.public-media.word.4', 'ru.recast.word.1'],
  ['ru.panel-corrections.word.1', 'ru.reports.word.1'],
  ['ru.pool-year-one-3.035.card', 'ru.pool-wave2-a2.gostinitsa.card'],
  ['ru.pool-year-one-zz-1.095.card', 'ru.pool-year-one-3.043.card'],
  ['es.pool-year-one-3.023.card', 'es.pool-foundations-a2.neighbor.card'],
  ['es.pool-year-one-zz-3.085.card', 'es.pool-year-one-3.056.card'],
  ['es.pool-year-one-zz-1.108.card', 'es.pool-year-one-3.067.card'],
  ['es.pool-year-one-z-2.019.card', 'es.pool-year-one-next-1.058.card'],
  ['es.pool-year-one-zz-1.110.card', 'es.pool-year-one-next-1.095.card'],
  ['es.pool-year-one-zz-2.083.card', 'es.pool-year-one-z-1.105.card'],
])
