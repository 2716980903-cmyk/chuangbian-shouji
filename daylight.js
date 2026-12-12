(() => {
  const periods = [
    { start: 5, name: 'morning', tint: '#eff6ef', pages: [
      { art: 'plan', title: '雏菊与晨间清单' }, { art: 'berries', title: '草莓水彩练习' }
    ] },
    { start: 9, name: 'day', tint: '#f8f6ee', pages: [
      { art: 'circuit', title: '太阳能风扇设计图' }, { art: 'origami', title: '纸鹤折法' }
    ] },
    { start: 17, name: 'sunset', tint: '#fff0df', pages: [
      { art: 'leaves', title: '银杏叶标本' }, { art: 'walk', title: '湖畔散步地图' }
    ] },
    { start: 19, name: 'night', tint: '#172238', pages: [
      { art: 'stars', title: '星图与月相' }, { art: 'shells', title: '贝壳与海星' }
    ] }
  ];
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let mode = 'auto';
  let timer;
  let journalDay;
  let activePeriod;
  let displayedPage;
  let requestId = 0;
  let selector;
  let turnButton;
  let pageStatus;

  function artwork(page) {
    return 'assets/journal-' + page.art + '.webp';
  }

  function paint(period, page) {
    displayedPage = page;
    root.dataset.light = period.name;
    root.style.setProperty('--home-art', 'url("' + artwork(page) + '")');
    themeColor.content = period.tint;
    if (!selector) return;

    const label = selector.querySelector('[value="' + period.name + '"]').textContent;
    const description = label + ' · ' + page.title;
    if (pageStatus.textContent !== description) pageStatus.textContent = description;
    turnButton.title = description + '，点一下翻一页';
    document.getElementById('light-name').textContent = label;
    const current = mode === 'auto' ? '跟随时间 · ' + label : '预览 · ' + label;
    selector.title = current;
    selector.setAttribute('aria-label', '切换窗边光线，当前' + current);
  }

  async function show(period) {
    activePeriod = period;
    const id = ++requestId;
    const page = period.pages[period.index];
    const changing = displayedPage !== page;
    const onHome = document.getElementById('main-content')?.dataset.layout === 'home';
    if (changing && selector && onHome) {
      const next = new Image();
      next.src = artwork(page);
      try {
        await next.decode();
      } catch {
        if (id !== requestId) return;
        // Stay on the last visible drawing if the next page could not load.
        activePeriod = periods.find(item => item.name === root.dataset.light);
        activePeriod.index = activePeriod.pages.indexOf(displayedPage);
        if (mode !== 'auto') selector.value = mode = activePeriod.name;
        paint(activePeriod, displayedPage);
        pageStatus.textContent = '插画加载失败，请重试';
        return;
      }
      if (id !== requestId) return;
    }

    if (changing && selector && document.startViewTransition && motion.matches && !document.hidden) {
      const fade = document.startViewTransition(() => {
        if (id === requestId) paint(period, page);
      });
      // Another preview can supersede this fade before the first frame.
      fade.ready.catch(error => {
        if (error.name !== 'AbortError') console.warn(error);
      });
    } else {
      paint(period, page);
    }
  }

  function update() {
    clearTimeout(timer);
    const now = new Date();
    // Treat the hours after midnight as part of the same night until dawn.
    const date = now.getDate() - (now.getHours() < periods[0].start ? 1 : 0);
    const day = Date.UTC(now.getFullYear(), now.getMonth(), date) / 86400000;
    if (day !== journalDay) {
      journalDay = day;
      for (const period of periods) period.index = day % period.pages.length;
    }
    if (mode !== 'auto') {
      show(periods.find(period => period.name === mode));
      return;
    }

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
    turnButton = document.getElementById('turn-page');
    pageStatus = document.getElementById('book-page');
    turnButton.hidden = false;
    turnButton.addEventListener('click', () => {
      activePeriod.index = (activePeriod.index + 1) % activePeriod.pages.length;
      show(activePeriod);
    });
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
