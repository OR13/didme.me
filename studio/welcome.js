import './snow.js';
import { lucky } from './lucky.js';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const sync = () =>
  document.body.toggleAttribute('data-paused', reduced.matches);
reduced.addEventListener('change', sync);
sync();
lucky(document.getElementById('lucky'));
