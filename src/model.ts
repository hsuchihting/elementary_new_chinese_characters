export type Tone = '' | 'ˊ' | 'ˇ' | 'ˋ' | '˙';
export type CharacterType = 'write' | 'read';
export type Zhuyin = {
  symbols: string[];
  tone: Tone;
  is_polyphonic: boolean;
  candidate_readings: string[];
};
export type StudyCharacter = {
  id: string;
  char: string;
  type: CharacterType;
  zhuyin: Zhuyin;
  words: string[];
  sentence: string;
  verified: boolean;
};
export type Lesson = {
  grade: string;
  lesson_number: number;
  lesson_title: string;
  characters: StudyCharacter[];
};

export const readingPattern = /^(?:˙[ㄅ-ㄩ]{1,3}|[ㄅ-ㄩ]{1,3}[ˊˇˋ]?|[ㄅ-ㄩ]{1,3}˙)$/u;
export const hanPattern = /^(?:\p{Unified_Ideograph}|[\uF900-\uFAFF\u{2F800}-\u{2FA1F}])$/u;
export const typeLabel = { write: '習寫字', read: '認讀字' };
export const defaultGrade = '國小二年級下學期';

export function parseReading(value: string): Pick<Zhuyin, 'symbols' | 'tone'> {
  const clean = value.trim();
  if (!readingPattern.test(clean)) return { symbols: [], tone: '' };
  return {
    symbols: [...clean.replace(/[˙ˊˇˋ]/u, '')],
    tone: (clean.match(/[˙ˊˇˋ]/u)?.[0] ?? '') as Tone,
  };
}

export function formatReading({ symbols, tone }: Pick<Zhuyin, 'symbols' | 'tone'>) {
  return tone === '˙' ? tone + symbols.join('') : symbols.join('') + tone;
}

export function validateContent(char: string, words: string[], sentence: string) {
  if (words.length < 2 || words.length > 3 || new Set(words).size !== words.length ||
      words.some(word => !word.includes(char) || /\s|[【】]/u.test(word))) {
    return '請填入 2 至 3 個不同且包含生字的造詞。';
  }
  const writtenLength = [...sentence.matchAll(/\p{Unified_Ideograph}/gu)].length;
  const markers = [...sentence.matchAll(/【([^【】]+)】/gu)];
  if (writtenLength < 12 || writtenLength > 25 || !/[。！？][」』”’）]*$/u.test(sentence) ||
      markers.length !== 1 || !words.includes(markers[0][1]) ||
      /[【】]/u.test(sentence.replace(markers[0][0], ''))) {
    return '請寫 12 至 25 個國字的完整例句，並用【】標示一個造詞。';
  }
  return '';
}
