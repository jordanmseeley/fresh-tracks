import { freshSeed } from './model/rng';
import { generateMountain } from './model/mountain';
import { paint } from './render/paint';

// `?seed=` renders that exact mountain. The golden-seed screenshots use it.
const params = new URLSearchParams(location.search);
const seed = params.get('seed') ?? freshSeed();

const canvas = document.querySelector<HTMLCanvasElement>('#map')!;
const mountain = generateMountain(seed);
const draw = () => paint(canvas, mountain);
draw();
window.addEventListener('resize', draw);
document.body.dataset.ready = 'true';
