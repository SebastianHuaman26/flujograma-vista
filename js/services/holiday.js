const monthInLima = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Lima', month: 'numeric' });

// Interleave the horizontal positions so the mobile subset stays dispersed.
const flakes = [
  [4, 6, .24, 28, -14, 12, 20], [10, 9, .20, 34, -25, -14, -16],
  [17, 8, .33, 24, -6, -12, 24], [23, 5, .29, 32, -18, 16, 18],
  [29, 10, .21, 35, -11, 9, -26], [35, 7, .39, 25, -20, -18, 21],
  [42, 4, .32, 30, -23, 14, 17], [48, 9, .19, 27, -3, -10, -22],
  [55, 7, .27, 22, -15, -17, 19], [61, 11, .18, 33, -27, 13, -23],
  [67, 6, .43, 31, -9, 10, 25], [73, 8, .25, 26, -21, -14, 16],
  [79, 12, .15, 29, -4, 15, -20], [85, 5, .35, 20, -12, 11, 22],
  [91, 8, .31, 34, -17, -16, -28], [96, 6, .22, 23, -8, -13, 19]
];

function setupHolidayEffect() {
  const layer = document.getElementById('holidayLayer');
  const button = document.getElementById('holidayToggle');
  if (!layer || !button) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let enabled = true;
  let timer;

  function sync() {
    const available = monthInLima.format(new Date()) === '12' && !reducedMotion.matches;
    const active = available && enabled;
    if (active && !layer.firstElementChild) {
      layer.append(...flakes.map(([position, size, opacity, duration, delay, drift, turn]) => {
        const flake = document.createElement('span');
        flake.className = 'hero-snowflake';
        flake.style.cssText = `--x:${position}%;--size:${size}px;--alpha:${opacity};--duration:${duration}s;--delay:${delay}s;--drift:${drift}px;--turn:${turn}deg`;
        return flake;
      }));
    }
    layer.hidden = !active;
    button.disabled = !available;
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', `${active ? 'Desactivar' : 'Activar'} nieve en el encabezado`);

    window.clearTimeout(timer);
    timer = window.setTimeout(sync, 60_000 - Date.now() % 60_000);
  }

  button.addEventListener('click', () => {
    enabled = !enabled;
    sync();
  });
  reducedMotion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sync();
  });
  sync();
}

export { setupHolidayEffect };
