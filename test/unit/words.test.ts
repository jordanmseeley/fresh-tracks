import { test, expect } from 'vitest';
import { cleanWord, personalizedNames, prompts } from '../../src/words';

test('each of ten answers is used on the eight mapped runs', () => {
  const answers = prompts.map((p) => p[2]);
  const names = personalizedNames(answers);
  expect(names.size).toBe(8);
  expect(names.get('west-1')).toBe('Wobbly Moose');
  expect(names.get('east-1')).toBe('Lopsided Waffle');
  for (const answer of answers) expect([...names.values()].join(' ')).toContain(answer);
});
test('normalize spacing and replace blocklisted terms without censoring ordinary words', () => {
  expect(cleanWord('   hot   sauce ')).toBe('Hot sauce');
  expect(cleanWord('White Power')).toBe('Mumble');
  expect(cleanWord('O’Malley')).toBe('O’Malley');
});

test('block disguised slurs before they reach trail names', () => {
  for (const word of ['n1gg3r', 'N１ＧＧ３Ｒ', 'n.1.g.g.3.r', 'Wh1te P0w3r', 'f@gg0t']) {
    expect(cleanWord(word)).toBe('Mumble');
  }
  const answers = prompts.map((p): string => p[2]);
  answers[3] = 'n1gg3r';
  expect(personalizedNames(answers).get('west-3')).toBe('Mumble’s Folly');
});

test('preserve crude humor, numbers and legitimate words with matching substrings', () => {
  expect(cleanWord('butt')).toBe('Butt');
  expect(cleanWord('1337')).toBe('1337');
  expect(cleanWord('snigger')).toBe('Snigger');
});
