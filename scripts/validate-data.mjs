import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { defaultGrade, formatReading, hanPattern, readingPattern, validateContent } from '../src/model.ts';

function data(name) {
  return JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8').replace(/^\uFEFF/u, ''));
}

const lessons = data('lessons');
const source = data('source-lessons');
const readings = data('readings');
const ajv = new Ajv({ allErrors: true });
const validate = ajv.compile(data('lessons.schema'));
assert.ok(validate(lessons), ajv.errorsText(validate.errors));
assert.equal(lessons.length, 12);
assert.equal(source.length, 12);

let writes = 0;
let reads = 0;
const pending = [];
const unique = new Set();
for (const [index, lesson] of lessons.entries()) {
  const lessonNumber = index + 1;
  const original = source[index];
  assert.equal(lesson.lesson_number, lessonNumber);
  assert.equal(lesson.grade, defaultGrade);
  assert.equal(lesson.lesson_title, original.title);
  for (const kind of ['write', 'read']) {
    const characters = lesson.characters.filter(row => row.type === kind);
    assert.equal(characters.map(entry => entry.char).join(''), original[kind], `課次 ${lessonNumber} ${kind}`);
    if (kind === 'write') writes += characters.length;
    else reads += characters.length;
    for (const [offset, entry] of characters.entries()) {
      const { id, char, zhuyin, words, sentence, verified } = entry;
      const expectedId = `L${String(lessonNumber).padStart(2, '0')}-${kind[0].toUpperCase()}${String(offset + 1).padStart(2, '0')}`;
      assert.equal(id, expectedId);
      assert.ok(!unique.has(id) && hanPattern.test(char), id);
      unique.add(id);
      const candidates = zhuyin.candidate_readings;
      assert.ok(candidates.includes(formatReading(zhuyin)), id);
      assert.ok((readings[char] ?? []).every(candidate => candidates.includes(candidate)), id);
      assert.equal(zhuyin.is_polyphonic, candidates.length > 1, id);
      assert.equal(validateContent(char, words, sentence), '', `${id} ${char} ${sentence}`);
      if (zhuyin.is_polyphonic && !verified) pending.push(`${id} ${char}`);
    }
  }
}
assert.equal(writes, 216);
assert.equal(reads, 14);
for (const [char, candidates] of Object.entries(readings)) {
  assert.ok(hanPattern.test(char) && candidates.length && candidates.every(value => readingPattern.test(value)), char);
}
console.log(`已驗證 ${lessons.length} 課，${writes} 個習寫字及 ${reads} 個認讀字。`);
if (pending.length) {
  const message = `${pending.length} 個破音字待人工校對。`;
  if (process.env.GITHUB_ACTIONS) console.warn(`::warning title=教材待校對::${message}`);
  else console.warn(message);
}
