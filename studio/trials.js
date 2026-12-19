// Test independently re-encoded copies. Never modify the original download.
export const encode = (canvas, format, q) =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error('Image export failed.'))),
      format,
      q
    )
  );
function crop(canvas) {
  const c = document.createElement('canvas');
  c.width = canvas.width - 16;
  c.height = canvas.height - 16;
  c.getContext('2d').drawImage(canvas, -8, -8);
  return c;
}
function resize(canvas) {
  const c = document.createElement('canvas');
  c.width = canvas.width * 0.75;
  c.height = canvas.height * 0.75;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, c.width, c.height);
  return c;
}
export function trials(canvas, png, jpg) {
  return [
    ['Original PNG', () => png],
    ['JPEG · quality 94', () => jpg],
    ['JPEG · quality 80', () => encode(canvas, 'image/jpeg', 0.8)],
    ['Resize to 75% · PNG', () => encode(resize(canvas), 'image/png')],
    ['Crop 8 px per edge', () => encode(crop(canvas), 'image/png')],
    [
      'Resize to 75% + JPEG 80',
      () => encode(resize(canvas), 'image/jpeg', 0.8)
    ],
    ['JPEG · quality 40', () => encode(canvas, 'image/jpeg', 0.4)]
  ];
}
export function reportRow(
  target,
  label,
  ok,
  success = 'Recovered',
  failure = 'Lost'
) {
  const line = document.createElement('div');
  line.className = 'testline';
  const title = document.createElement('span');
  title.textContent = label;
  const result = document.createElement('b');
  result.textContent = ok ? success : failure;
  result.className = ok ? 'pass' : 'error';
  line.append(title, result);
  target.append(line);
}
export function verdict(target, lost) {
  target.classList.toggle('warning', lost.length > 0);
  const heading = document.createElement('b');
  heading.textContent = lost.length
    ? lost.length + ' of 7 copies lost the message'
    : 'All 7 copies recovered';
  const advice = document.createElement('span');
  const risks = new Set(
    lost.map((name) =>
      name.startsWith('Crop')
        ? 'cropping'
        : name.startsWith('Resize')
          ? name.includes('+')
            ? 'resizing with compression'
            : 'resizing'
          : 'JPEG compression'
    )
  );
  if (risks.has('resizing')) risks.delete('resizing with compression');
  advice.textContent = lost.length
    ? 'Avoid ' +
      new Intl.ListFormat('en', { type: 'conjunction' }).format(risks) +
      '. Send the original PNG as a file.'
    : 'Keep the original. Other edits can still destroy the message.';
  target.replaceChildren(heading, advice);
}
