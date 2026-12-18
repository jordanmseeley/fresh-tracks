import { freshSeed } from './model/rng';
import { generateMountain } from './model/mountain';
import { paint } from './render/paint';

// `?seed=` renders that exact mountain. The golden-seed screenshots use it.
const params = new URLSearchParams(location.search);
const seed = params.get('seed') ?? freshSeed();

const canvas = document.querySelector<HTMLCanvasElement>('#map')!;
const mountain = generateMountain(seed);
const draw = () => paint(canvas, mountain);
// The first paint is budgeted (750 ms on a 4x-throttled phone); keep the number visible to tests.
const t0 = performance.now();
draw();
document.body.dataset.firstPaintMs = (performance.now() - t0).toFixed(0);
window.addEventListener('resize', draw);
document.body.dataset.ready = 'true';
