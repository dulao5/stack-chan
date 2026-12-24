// Long input needs much more memory, and the model accepts 350 phoneme IDs at once.
const MAX_MORAE = 50
const SMALL_Y = 'ゃゅょ'
const SMALL_VOWELS = 'ぁぃぅぇぉ'
const LARGE = { ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お', ゃ: 'や', ゅ: 'ゆ', ょ: 'よ' }
const REPLACED = { ゎ: 'わ', ゐ: 'い', ゑ: 'え', ゔ: 'ぶ', ゕ: 'か', ゖ: 'け', '〜': 'ー', '～': 'ー' }
const BEFORE_SMALL_Y = 'きぎしじちにひびぴみり'
const BEFORE_SMALL_VOWEL = { ふ: 'ぁぃぇぉ', て: 'ぃ', で: 'ぃ', し: 'ぇ', じ: 'ぇ', ち: 'ぇ', う: 'ぃぇぉ' }

/** Splits a phrase into morae and drops everything the voice cannot read. */
function toMorae(phrase) {
  const morae = []
  for (const original of phrase) {
    const code = original.charCodeAt(0)
    // Katakana follows the same order as hiragana.
    const shifted = code >= 0x30a1 && code <= 0x30f6 ? String.fromCharCode(code - 0x60) : original
    const kana = REPLACED[shifted] ?? shifted
    const last = morae.length - 1
    const previous = morae[last]
    if (SMALL_Y.includes(kana) || SMALL_VOWELS.includes(kana)) {
      const joins = SMALL_Y.includes(kana)
        ? BEFORE_SMALL_Y.includes(previous || ' ')
        : BEFORE_SMALL_VOWEL[previous]?.includes(kana)
      if (joins) morae[last] = previous + kana
      else morae.push(LARGE[kana])
    } else if (kana === 'ー') {
      if (previous && previous !== 'っ' && previous !== 'ん') morae.push(kana)
    } else if (kana >= 'あ' && kana <= 'ん') morae.push(kana)
  }
  return morae
}

/** Most Japanese phrases start low and stay high from the second mora. */
const withAccent = (morae) => (morae.length > 2 ? `${morae[0]}[${morae.slice(1).join('')}` : morae.join(''))

/**
 * Converts an answer written in kana into utterances in the sanoTTS notation.
 * @param {string} text - Kana with spaces between phrases.
 * @returns {string[]} Utterances to speak in order.
 */
export function toUtterances(text) {
  const utterances = []
  // Answers often keep the usual spelling of these greetings.
  const spoken = text.replace(/こん(にち|ばん)は/g, 'こん$1わ')
  for (const [, sentence, ending] of spoken.matchAll(/([^。．.!！?？\n]+)([。．.!！?？\n]*)/g)) {
    let utterance = ''
    let length = 0
    const finish = (mark) => {
      if (utterance) utterances.push(utterance + mark)
      utterance = ''
      length = 0
    }
    for (const [, phrase, separator] of sentence.matchAll(/([^\s、,・「」『』（）()]+)([\s、,・「」『』（）()]*)/g)) {
      const morae = toMorae(phrase)
      while (morae.length) {
        const part = morae.splice(0, MAX_MORAE)
        if (length + part.length > MAX_MORAE) finish('')
        if (utterance && !/[_#]$/.test(utterance)) utterance += '#'
        utterance += withAccent(part)
        length += part.length
      }
      if (utterance && /[、,]/.test(separator)) utterance = `${utterance.replace(/[_#]$/, '')}_`
    }
    utterance = utterance.replace(/[_#]$/, '')
    finish(/[?？]/.test(ending) ? '?' : '')
  }
  return utterances
}
