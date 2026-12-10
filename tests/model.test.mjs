import assert from 'node:assert/strict';
import test from 'node:test';
import { formatReading, parseReading, validateContent } from '../src/model.ts';

test('parses five Zhuyin tones and canonicalizes neutral position', () => {
  for (const [reading, tone] of [['ㄌㄧㄡ', ''], ['ㄑㄧㄥˊ', 'ˊ'], ['ㄧㄥˇ', 'ˇ'], ['ㄏㄡˋ', 'ˋ'], ['˙ㄌㄚ', '˙']]) {
    const parsed = parseReading(reading);
    assert.equal(parsed.tone, tone);
    assert.equal(formatReading(parsed), reading);
    assert.ok(parsed.symbols.every(symbol => /^[ㄅ-ㄩ]$/u.test(symbol)));
  }
  assert.equal(formatReading(parseReading('ㄌㄚ˙')), '˙ㄌㄚ');
  assert.deepEqual(parseReading('ㄚˊㄅ'), { symbols: [], tone: '' });
});

test('validates target words and a marked sentence before approval', () => {
  assert.equal(validateContent('情', ['心情', '事情'], '我今天的【心情】很好，想去公園散步。'), '');
  assert.ok(validateContent('情', ['心情', '事情'], '我的【心情】很好。'));
  assert.ok(validateContent('情', ['心情', '天空'], '我今天的【心情】很好，想去公園散步。'));
  assert.ok(validateContent('情', ['心情', '事情'], '我今天的【心情】很好，想去【公園】散步。'));
});
