(() => {
  'use strict';
  const bell = document.getElementById('window-bell');
  const glass = bell.querySelector('.chime-glass');
  const strip = bell.querySelector('.chime-note');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const notes = {morning:1174.66, day:1046.50, sunset:880, night:783.99};
  let context;
  let lastStrike = -1000;
  let direction = 1;
  let release;
  let swings = [];

  // No audio service or media downloads. Create the first node on a tap.
  async function ring() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    clearTimeout(release);
    try {
      context ??= new Audio();
      if (context.state === 'suspended') await context.resume();
      const start = context.currentTime;
      const pitch = notes[document.documentElement.dataset.light] ?? notes.day;
      for (const [ratio, loudness, seconds] of [[1,.049,2.45],[1.009,.018,1.7],[2.71,.012,.93],[4.02,.004,.35]]) {
        const wave = context.createOscillator();
        const gain = context.createGain();
        wave.frequency.value = pitch * ratio;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(loudness, start + .008);
        gain.gain.exponentialRampToValueAtTime(.00004, start + seconds);
        wave.connect(gain).connect(context.destination);
        wave.start(start);
        wave.stop(start + seconds + .01);
      }
      release = setTimeout(() => context.suspend().catch(() => {}), 2800);
    } catch { /* A silent browser still shows a swing. */ }
  }

  function swing(target, amount, cycles) {
    const frames = Array.from({length: 91}, (_, i) => {
      const t = i / 90;
      const angle = amount * Math.exp(-3.6 * t) * Math.sin(cycles * Math.PI * 2 * t);
      return {transform: 'rotate(' + angle + 'deg)'};
    });
    return target.animate(frames, {duration:3200, composite:'add'});
  }

  bell.addEventListener('click', () => {
    if (performance.now() - lastStrike < 330) return;
    lastStrike = performance.now();
    ring();
    if (!motion.matches || !bell.animate) return;
    if (document.documentElement.dataset.whale === 'ready') window.WindowPet?.play('TapHead');
    for (const animation of swings) animation.cancel();
    direction *= -1;
    swings = [swing(glass, direction * 14, 3), swing(strip, -direction * 21, 4)];
    window.JournalPaper.sparkle(bell);
  });
  motion.addEventListener('change', () => { for (const animation of swings) animation.cancel(); });
})();
