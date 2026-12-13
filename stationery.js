(() => {
  'use strict';
  const names = {
    whale: '抱星小鲸鱼', crane: '蓝纸鹤', letter: '花信',
    tea: '鲸鱼茶杯', lamp: '暖灯', leaf: '银杏叶',
    notes: '随身笔记', berry: '草莓', moon: '晚安月亮'
  };
  const motifs = {
    study: 'notes', work: 'lamp', thesis: 'crane', diary: 'berry', reading: 'tea', reflection: 'moon'
  };
  const storage = 'window-journal:marks:' + location.pathname;
  const book = document.getElementById('stamp-book');
  const grid = book.querySelector('.stamp-grid');
  const unstamp = document.getElementById('unstamp');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const effects = new WeakMap();
  let active;
  let marks = new Map();

  function readMarks() {
    try {
      const list = JSON.parse(localStorage.getItem(storage) || '[]');
      if (Array.isArray(list)) {
        marks = new Map(list.filter(pair => Array.isArray(pair) && typeof pair[0] === 'string' &&
          Object.hasOwn(names, pair[1])));
      }
    } catch {
      document.getElementById('stamp-local').textContent = '当前窗口内有效';
    }
  }

  function decal(key) {
    const picture = document.createElement('span');
    picture.className = 'decal';
    picture.dataset.stamp = key;
    picture.setAttribute('aria-hidden', 'true');
    return picture;
  }

  function picker(container, handler) {
    for (const [key, name] of Object.entries(names)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.choice = key;
      button.setAttribute('aria-label', name);
      button.title = name;
      button.append(decal(key));
      button.addEventListener('click', () => handler(key));
      container.append(button);
    }
  }

  // Small local glints keep a change visible without animating the whole page.
  function sparkle(target) {
    if (!motion.matches || !target?.getClientRects().length) return;
    effects.get(target)?.remove();
    const rays = document.createElement('span');
    rays.className = 'paper-glints';
    rays.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 5; i++) rays.append(document.createElement('i'));
    target.append(rays);
    effects.set(target, rays);
    setTimeout(() => rays.remove(), 1100);
  }

  function stampButton(entry) {
    const key = marks.get(entry.id) || motifs[entry.category] || 'whale';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'entry-stamp';
    button.dataset.entry = entry.id;
    button.setAttribute('aria-haspopup', 'dialog');
    button.classList.toggle('is-pinned', marks.has(entry.id));
    button.title = marks.has(entry.id) ? '已收入贴纸夹，点此更换或取下' : '贴一枚，收入贴纸夹';
    button.setAttribute('aria-label', entry.title + '，' + names[key] + '，' + button.title);
    button.append(decal(key));
    button.addEventListener('click', () => {
      active = {id: entry.id, container: button.closest('.journal-list') || document.getElementById('content-view')};
      unstamp.disabled = !marks.has(entry.id);
      for (const item of grid.children) item.setAttribute('aria-pressed', String(item.dataset.choice === marks.get(entry.id)));
      book.showModal();
      (grid.querySelector('[aria-pressed="true"]') || grid.firstElementChild).focus({preventScroll:true});
    });
    return button;
  }

  function putStamp(key) {
    if (!active) return;
    const { id, container } = active;
    if (key) marks.set(id, key);
    else marks.delete(id);
    let saved = false;
    try {
      localStorage.setItem(storage, JSON.stringify(Array.from(marks)));
      saved = true;
    } catch {
      document.getElementById('stamp-local').textContent = '当前窗口内有效';
    }
    book.close();
    window.JournalApp.refresh();
    const returned = Array.from(container.querySelectorAll('.entry-stamp')).find(btn => btn.dataset.entry === id);
    const focus = returned || document.querySelector('#home-filters button[aria-pressed="true"]');
    focus?.focus({ preventScroll: true });
    if (key) sparkle(returned);
    const message = document.getElementById('paper-feedback');
    message.textContent = (key ? '已贴上' + names[key] + '，收入贴纸夹' : '已从贴纸夹取下') + (saved ? '' : '，仅本次有效');
    clearTimeout(feedbackTimer);
    message.hidden = false;
    feedbackTimer = setTimeout(() => { message.hidden = true; }, 2200);
    active = null;
  }

  function decorateArchive(page, group) {
    const holder = document.createElement('div');
    holder.className = 'archive-title-line';
    const title = page.querySelector('h1');
    const sticker = document.createElement('button');
    sticker.type = 'button';
    sticker.className = 'archive-invite';
    sticker.dataset.sketchOpen = '';
    sticker.setAttribute('aria-haspopup', 'dialog');
    sticker.title = '打开大肥鱼的涂鸦本';
    sticker.setAttribute('aria-label', sticker.title);
    sticker.append(decal({work:'notes', life:'tea', project:'lamp'}[group]));
    title.replaceWith(holder);
    holder.append(title, sticker);
  }

  function enableShuffle(button, records) {
    let previous;
    button.addEventListener('click', () => {
      const options = records();
      if (!options.length) return;
      const choices = options.length > 1 ? options.filter(row => row.id !== previous) : options;
      previous = choices[Math.floor(Math.random() * choices.length)].id;
      window.JournalApp.openEntry(previous);
    });
  }

  let feedbackTimer;
  readMarks();
  picker(grid, putStamp);
  unstamp.addEventListener('click', () => putStamp(null));
  window.addEventListener('storage', event => {
    if (event.key !== storage) return;
    readMarks();
    if (book.open) book.close();
    window.JournalApp?.refresh();
  });
  document.getElementById('art-info').addEventListener('click', () => document.getElementById('model-info').showModal());
  document.querySelectorAll('.paper-dialog').forEach(dialog => {
    dialog.querySelector('[data-paper-close]').addEventListener('click', () => dialog.close());
    let outside = false;
    function onBackdrop(event) {
      const box = dialog.getBoundingClientRect();
      return event.target === dialog && (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom);
    }
    dialog.addEventListener('pointerdown', event => { outside = onBackdrop(event); });
    dialog.addEventListener('click', event => { if (outside && onBackdrop(event)) dialog.close(); });
  });
  window.addEventListener('hashchange', () => {
    document.querySelectorAll('.paper-dialog[open]').forEach(d => d.close());
    feedback.hidden = true;
  });
  const feedback = document.createElement('span');
  feedback.id = 'paper-feedback';
  feedback.hidden = true;
  feedback.setAttribute('role','status');
  document.body.append(feedback);
  window.JournalPaper = {picker, decal, names, stampButton, marked: id => marks.has(id), decorateArchive, enableShuffle, sparkle};
})();
