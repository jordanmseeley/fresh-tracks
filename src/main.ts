import { drawMap, prepareMap } from './map';
import { createRng, freshSeed } from './model/rng';
import { prompts, personalizedNames } from './words';

const get = (id: string) => document.getElementById(id)!;
const input = document.querySelector('input')!;
const canvas = document.querySelector('canvas')!;
const dialog = document.querySelector('dialog')!;
const next = document.querySelector<HTMLButtonElement>('#next')!;
const rng = createRng('postcard');
for (let i = 0; i < 90; i++) {
  const tree = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  const x = rng() * 1440,
    height = 32 + rng() * 104;
  const y = 538 - 175 * ((x - 720) / 720) ** 2 + rng() * 12;
  tree.setAttribute('href', '#fir');
  tree.setAttribute('transform', `translate(${x} ${y - height}) scale(${height / 100})`);
  tree.setAttribute('fill', i < 45 ? '#225a70' : '#103551');
  get('woods').append(tree);
}
let step = 0,
  seed = new URLSearchParams(location.search).get('seed') ?? freshSeed();
const answers: string[] = [];
let mountain: ReturnType<typeof prepareMap> | undefined;
function prepare() {
  mountain ??= prepareMap(seed);
  return mountain;
}
let editing = false,
  saved = '';
function validate() {
  const word = input.value.trim();
  const badNumber = step === 9 && !/^\d+$/.test(word);
  next.disabled = !word || badNumber;
  get('hint').textContent = word && badNumber ? 'Use digits only, like 42.' : prompts[step][1];
  answers[step] = input.value;
}
function promptWord() {
  get('intro').hidden = true;
  get('card').hidden = false;
  const [title, hint, example] = prompts[step];
  get('count').textContent = 'Word ' + (step + 1) + ' of ' + prompts.length;
  get('progress').replaceChildren(
    ...prompts.map((_, i) => {
      const tick = document.createElement('i');
      tick.className = i < step ? 'done' : i === step ? 'now' : '';
      return tick;
    }),
  );
  document.querySelector('label')!.textContent = title;
  get('hint').textContent = hint;
  input.placeholder = 'e.g. ' + example;
  input.value = answers[step] ?? '';
  input.inputMode = step === 9 ? 'numeric' : 'text';
  input.enterKeyHint = editing || step === 9 ? 'done' : 'next';
  input.maxLength = step === 9 ? 6 : 16;
  next.textContent = editing ? 'Update my map →' : step === 9 ? 'Reveal my surprise →' : 'Next →';
  validate();
  input.focus();
  input.select();
}
function draw() {
  const names = personalizedNames(answers);
  const model = prepare();
  const start = performance.now();
  const runs = drawMap(canvas, model, names);
  document.body.dataset.firstPaintMs = String(Math.round(performance.now() - start));
  document.body.dataset.ready = 'true';
  const symbols = {
    green: ['●', '#12824a', 'Easy'],
    blue: ['■', '#166ac0', 'Intermediate'],
    black: ['◆', '#172233', 'Advanced'],
    double: ['◆◆', '#172233', 'Expert'],
  };
  document.querySelector('ul')!.replaceChildren(
    ...runs.map((run) => {
      const li = document.createElement('li'),
        symbol = document.createElement('span');
      const [shape, colour, grade] = symbols[run.difficulty];
      symbol.style.color = colour;
      symbol.textContent = shape;
      symbol.setAttribute('aria-label', grade);
      li.append(symbol, document.createTextNode(run.name));
      return li;
    }),
  );
}
function reveal() {
  input.blur();
  get('play').hidden = true;
  get('actions').hidden = canvas.hidden = false;
  draw();
  canvas.focus({ preventScroll: true });
}
get('start').onclick = () => {
  promptWord();
  setTimeout(prepare, 0);
};
input.oninput = validate;
get('suggest').onclick = () => {
  const options = prompts[step].slice(2).filter((w) => w !== input.value);
  input.value = options[Math.floor(Math.random() * options.length)];
  validate();
  input.focus();
  input.select();
};
get('back').onclick = () => {
  if (editing) {
    answers[step] = saved;
    reveal();
    return;
  }
  if (step) {
    step--;
    promptWord();
  } else {
    get('card').hidden = true;
    get('intro').hidden = false;
    get('start').focus();
  }
};
get('card').onsubmit = (e) => {
  e.preventDefault();
  validate();
  if (next.disabled) return;
  if (editing || step === prompts.length - 1) reveal();
  else {
    step++;
    promptWord();
  }
};
function restart(reset: boolean, at = 0) {
  get('actions').hidden = canvas.hidden = true;
  get('play').hidden = false;
  editing = !reset;
  if (reset) {
    answers.length = 0;
    seed = freshSeed();
    mountain = undefined;
    setTimeout(prepare, 0);
  }
  step = at;
  promptWord();
}
get('again').onclick = () => restart(true);
get('edit').onclick = () => {
  get('choices').replaceChildren(
    ...answers.map((a, i) => {
      const button = document.createElement('button');
      button.textContent = a;
      const type = document.createElement('span');
      type.textContent = prompts[i][0];
      button.prepend(type);
      button.onclick = () => {
        editor.close();
        saved = a;
        restart(false, i);
      };
      return button;
    }),
  );
  editor.showModal();
};
const editor = document.querySelector<HTMLDialogElement>('#editor')!;
get('cancel').onclick = () => editor.close();
get('list').onclick = () => dialog.showModal();
get('close').onclick = () => dialog.close();
window.onresize = () => {
  if (!canvas.hidden) draw();
};

// Preserve direct seeded map previews with deterministic example words.
if (new URLSearchParams(location.search).has('seed')) {
  answers.push(...prompts.map((p) => p[2]));
  reveal();
}
