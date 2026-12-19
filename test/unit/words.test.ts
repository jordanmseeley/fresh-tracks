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
  expect(cleanWord('White Power')).toBe('Snowball');
  expect(cleanWord('O’Malley')).toBe('O’Malley');
});
