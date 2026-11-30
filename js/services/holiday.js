function setupHolidayEffect() {
  const button = document.getElementById('holidayToggle');
  if (!button) return;
  const layer = document.createElement('div');
  layer.id = 'holidayLayer';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  let timer;

  const addSnowflake = () => {
    if (!document.body.classList.contains('holiday-active')) return;
    const flake = document.createElement('span');
    flake.className = 'holiday-snow';
    flake.textContent = Math.random() > .7 ? '❄' : '•';
    flake.style.left = `${Math.random() * 100}vw`;
    flake.style.fontSize = `${8 + Math.random() * 13}px`;
    flake.style.setProperty('--drift', `${Math.random() * 100 - 50}px`);
    flake.style.animationDuration = `${2.2 + Math.random() * 2}s`;
    layer.append(flake);
    window.setTimeout(() => flake.remove(), 5000);
  };

  button.addEventListener('click', () => {
    const active = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', `${active ? 'Desactivar' : 'Activar'} efecto navideño`);
    document.body.classList.toggle('holiday-active', active);
    if (active) {
      for (let i = 0; i < 18; i++) window.setTimeout(addSnowflake, i * 180);
      timer = window.setInterval(addSnowflake, 160);
    } else {
      window.clearInterval(timer);
      layer.replaceChildren();
    }
  });

}

export { setupHolidayEffect };
