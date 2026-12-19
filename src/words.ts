export const prompts = [
  ['An adjective', 'A word that describes something', 'Wobbly', 'Cranky', 'Fluffy', 'Soggy'],
  ['A body part', 'From head to toe', 'Elbow', 'Knee', 'Nose', 'Ankle'],
  ['An animal', 'Wild or tame', 'Moose', 'Llama', 'Penguin', 'Pigeon'],
  ['A friend’s name', 'Just their first name', 'Sam', 'Milo', 'Tess', 'Kit'],
  ['A sound effect', 'Write it like you hear it', 'Boing', 'Kaboom', 'Splat', 'Whoosh'],
  ['Another adjective', 'How would you describe a bad haircut?', 'Lopsided', 'Spiky', 'Shaggy', 'Wonky'],
  ['An action ending in -ing', 'Something you can do', 'Sneezing', 'Wiggling', 'Dancing', 'Flying'],
  ['A food', 'Anything on the menu', 'Waffle', 'Pickle', 'Pizza', 'Noodle'],
  ['An exclamation', 'What would you yell on a roller coaster?', 'Yikes', 'Whoa', 'Help', 'Woohoo'],
  ['A number', 'Pick a whole number', '42', '7', '99', '13'],
] as const;

// Small English prototype blocklist. Check normalized copies only.
const blocked =
  /\b(?:n[i1]gg(?:er|a)s?|f[a4]gg?[o0]ts?|k[i1]kes?|ch[i1]nks?|sp[i1]cs?|trann(?:y|ies)|retards?)\b|(?:whitepower|heilhitler|killall(?:jews|blacks|gays|muslims))/i;
export function cleanWord(raw: string) {
  const word = raw.trim().replace(/\s+/g, ' ');
  const normalized = word
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .replace(/[@]/g, 'a');
  if (blocked.test(normalized) || blocked.test(normalized.replace(/[^a-z0-9]/gi, ''))) return 'Snowball';
  return word.slice(0, 1).toUpperCase() + word.slice(1);
}

export function personalizedNames(answers: string[]) {
  const [adj, body, animal, friend, sound, style, verb, food, cry, number] = answers.map(cleanWord);
  return new Map([
    ['west-1', adj + ' ' + animal],
    ['west-2', body + ' Express'],
    ['west-3', friend + '’s Folly'],
    ['west-4', sound + ' Chute'],
    ['east-1', style + ' ' + food],
    ['east-2', verb + ' Glade'],
    ['east-3', cry + ' Alley'],
    ['east-4', 'Route ' + number],
  ]);
}
