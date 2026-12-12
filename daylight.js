(() => {
  const periods = [
    { start: 5, name: 'morning', tint: '#eff6ef', image: 'home-morning.webp' },
    { start: 9, name: 'day', tint: '#f8f6ee', image: 'home-journal.webp' },
    { start: 17, name: 'sunset', tint: '#fff0df', image: 'home-sunset.webp' },
    { start: 19, name: 'night', tint: '#172238', image: 'home-night.webp' }
  ];
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let mode = 'auto';
  let timer;
  let requested;
  let selector;

  function paint(period) {
    root.dataset.light = period.name;
    root.style.setProperty('--home-art', 'url("assets/' + period.image + '")');
    themeColor.content = period.tint;
    if (!selector) return;

    const label = selector.querySelector('[value="' + period.name + '"]').textContent;
    document.getElementById('light-name').textContent = label;
    const current = mode === 'auto' ? '跟随时间 · ' + label : '预览 · ' + label;
    selector.title = current;
    selector.setAttribute('aria-label', '切换窗边光线，当前' + current);
  }

  async function show(period) {
    requested = period;
    const changing = root.dataset.light !== period.name;
    const onHome = document.getElementById('main-content')?.dataset.layout === 'home';
    if (changing && selector && onHome) {
      const next = new Image();
      next.src = 'assets/' + period.image;
      try {
        await next.decode();
      } catch {
        if (period === requested) paint({ ...period, image: 'home-journal.webp' });
        return;
      }
      if (period !== requested) return;
    }

    if (changing && selector && document.startViewTransition && motion.matches && !document.hidden) {
      const fade = document.startViewTransition(() => {
        if (period === requested) paint(period);
      });
      // Another preview can supersede this fade before the first frame.
      fade.ready.catch(error => {
        if (error.name !== 'AbortError') console.warn(error);
      });
    } else {
      paint(period);
    }
  }

  function update() {
    clearTimeout(timer);
    if (mode !== 'auto') {
      show(periods.find(period => period.name === mode));
      return;
    }

    const now = new Date();
    const nextIndex = periods.findIndex(period => period.start > now.getHours());
    // Before dawn and after the last boundary the scene is the same night.
    const current = nextIndex > 0 ? periods[nextIndex - 1] : periods[periods.length - 1];
    const next = new Date(now);
    const hour = nextIndex < 0 ? 24 + periods[0].start : periods[nextIndex].start;
    next.setHours(hour, 0, 0, 0);
    timer = setTimeout(update, next - now);
    show(current);
  }

  // Choose the artwork before the browser paints or requests a daytime background.
  update();
  document.addEventListener('DOMContentLoaded', () => {
    selector = document.getElementById('light-mode');
    selector.value = mode;
    selector.closest('label').hidden = false;
    selector.addEventListener('change', () => {
      mode = selector.value;
      update();
    });
    update();
  });
  window.addEventListener('pageshow', update);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) update();
  });
})();
