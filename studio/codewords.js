const first =
  'Amber Arctic Ash Black Chrome Crimson Echo Electric Ghost Iron Lunar Neon Night Onyx Polar Radio Scarlet Silent Silver Solar Static Velvet Violet White'.split(
    ' '
  );
const last =
  'Atlas Blade Cipher Comet Crane Crow Dawn Drift Falcon Fox Halo Hawk Lantern Lynx Mantis Nova Orchid Phantom Pulse Raven Signal Tiger Viper Wolf'.split(
    ' '
  );
const pick = (words) =>
  words[crypto.getRandomValues(new Uint32Array(1))[0] % words.length];
export const codeName = () => pick(first) + ' ' + pick(last);
export const demoPhrase = () =>
  [codeName(), codeName(), codeName()].join(' ').toLowerCase();
export function isCodeName(name) {
  const [a, b, n, ...rest] = name.split(' ');
  return (
    first.includes(a) &&
    last.includes(b) &&
    !rest.length &&
    (n === undefined || /^[0-9]+$/.test(n))
  );
}
