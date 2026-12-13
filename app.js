(() => {
  'use strict';

  const categories = [
    { key: 'study', label: '学业', group: 'work' },
    { key: 'work', label: '工作与项目', group: 'work' },
    { key: 'thesis', label: '论文', group: 'work' },
    { key: 'diary', label: '日记', group: 'life' },
    { key: 'reading', label: '读书', group: 'life' },
    { key: 'reflection', label: '感悟', group: 'life' }
  ];

  const archives = {
    work: {
      title: '工作与学业',
      summary: '这里放学习记录、做过的项目，以及论文每一步的进展。'
    },
    life: {
      title: '生活',
      summary: '日记、读过的书，还有一些值得记下来的想法。'
    }
  };

  const main = document.querySelector('#main-content');
  const hero = document.querySelector('#journal-hero');
  const homeCopy = document.querySelector('#hero-home-copy');
  const archiveCopy = document.querySelector('#hero-archive-copy');
  const homeHeading = document.querySelector('#hero-title');
  const mascotScene = document.querySelector('#mascot-scene');
  const homeView = document.querySelector('#home-view');
  const contentView = document.querySelector('#content-view');
  const homeFilters = document.querySelector('#home-filters');
  const homeStream = document.querySelector('#home-stream');
  const siteTitle = document.title;
  const filters = { home: 'all', work: 'all', life: 'all' };
  const paper = window.JournalPaper;
  let entries = normalizeEntries(window.JOURNAL_ENTRIES);

  function normalizeEntries(records) {
    const seen = new Set();
    const normalized = [];

    if (!Array.isArray(records)) return normalized;

    for (const record of records) {
      if (!record || typeof record.id !== 'string' || !record.id || seen.has(record.id)) continue;
      if (!categories.some(({ key }) => key === record.category)) continue;
      if (typeof record.title !== 'string' || !record.title.trim()) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date)) continue;

      seen.add(record.id);
      normalized.push({
        id: record.id,
        category: record.category,
        date: record.date,
        title: record.title.trim(),
        summary: typeof record.summary === 'string' ? record.summary.trim() : '',
        body: typeof record.body === 'string' ? record.body.trim() : '',
        sample: record.sample === true
      });
    }

    return normalized.sort((first, second) => second.date.localeCompare(first.date));
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function link(className, text, destination) {
    const anchor = element('a', className, text);
    anchor.href = destination;
    return anchor;
  }

  function button(className, label) {
    const control = element('button', className, label);
    control.type = 'button';
    return control;
  }

  function categoryFor(entry) {
    return categories.find(({ key }) => key === entry.category);
  }

  function entryLocation(id) {
    return '#entry/' + encodeURIComponent(id);
  }

  function excerpt(entry) {
    if (entry.summary) return entry.summary;
    const prose = entry.body.replace(/\s+/g, ' ').trim();
    const characters = Array.from(prose);
    return characters.length > 76 ? characters.slice(0, 76).join('') + '…' : prose;
  }

  function selectFilters(container, options, section, onChange) {
    container.setAttribute('role', 'group');
    container.setAttribute('aria-label', '按栏目筛选');
    container.replaceChildren(...options.map(({ key, label }) => {
      const control = button('filter-button', label);
      control.dataset.filter = key;
      control.setAttribute('aria-pressed', String(key === filters[section]));

      control.addEventListener('click', () => {
        filters[section] = key;
        container.querySelectorAll('.filter-button').forEach((item) => {
          item.setAttribute('aria-pressed', String(item.dataset.filter === key));
        });
        onChange();
      });

      return control;
    }));
  }

  function renderRows(container, records, emptyMessage) {
    if (records.length === 0) {
      container.replaceChildren(element('p', 'empty-state', emptyMessage));
      return;
    }

    container.replaceChildren(...records.map((entry) => {
      const item = element('article', 'journal-row');
      const date = element('time', 'journal-date', entry.date);
      date.dateTime = entry.date;
      const copy = element('div', 'journal-row-copy');
      const category = categoryFor(entry);
      const metadata = element('p', 'journal-meta');
      const label = element('span', 'journal-category', category.label);
      label.dataset.group = category.group;
      metadata.append(label);
      if (entry.sample) metadata.append(element('span', 'sample-label', '示例'));

      const title = element('h3', 'journal-title');
      title.append(link('journal-row-link', entry.title, entryLocation(entry.id)));
      copy.append(metadata, title);

      const summary = excerpt(entry);
      if (summary) copy.append(element('p', 'journal-summary', summary));

      item.append(date, copy);
      if (paper) item.append(paper.stampButton(entry));
      return item;
    }));
  }

  function renderFeature(container, entry, details) {
    if (!container) return;

    const kicker = element('p', 'feature-kicker', details.kicker);
    const title = element('h3', 'feature-title', entry?.title || details.title);
    const summary = element('p', 'feature-summary', entry ? excerpt(entry) : details.summary);
    const action = link('feature-link', details.action, details.location);

    if (entry?.sample) kicker.append(element('span', 'sample-label', '示例'));
    container.replaceChildren(kicker, title, summary, action);
  }

  function homeSelection() {
    const selected = filters.home;
    if (selected === 'stamps') return entries.filter(entry => paper.marked(entry.id));
    return entries.filter((entry) => selected === 'all' || categoryFor(entry).group === selected);
  }

  function renderHomeRows() {
    const matches = homeSelection();
    const collecting = filters.home === 'stamps';
    renderRows(homeStream, collecting ? matches : matches.slice(0, 8), collecting
      ? '点一下手记旁的贴纸，选一枚喜欢的，就能在这里找到它。'
      : '这个栏目还没有更新。');
    const shuffle = document.getElementById('lucky-read');
    if (shuffle) shuffle.disabled = !matches.length;
  }

  function renderHome() {
    const latestIn = (category) => {
      const matching = entries.filter((entry) => entry.category === category);
      return matching.find((entry) => !entry.sample) || matching[0];
    };
    const thesis = latestIn('thesis');
    const reading = latestIn('reading');

    renderFeature(document.querySelector('#feature-work'), thesis, {
      kicker: '正在做的论文',
      title: '论文进度',
      summary: '在这里记录研究问题、实验和阶段成果。',
      action: '查看论文进度',
      location: '#project'
    });

    renderFeature(document.querySelector('#feature-life'), reading, {
      kicker: '最近的读书笔记',
      title: '读书笔记',
      summary: '留下一段摘录，或者写写读完后的想法。',
      action: reading ? '阅读笔记' : '逛逛生活栏目',
      location: reading ? entryLocation(reading.id) : '#life'
    });

    renderHomeRows();
  }

  function createPage({ section, title, summary, backText, backLocation }) {
    const page = element('div', 'inner-page');
    const header = element('header', 'page-header');
    const heading = element('h1', 'page-title', title);
    heading.tabIndex = -1;

    page.append(link('back-link', backText, backLocation));
    if (section) header.append(element('p', 'page-kicker', section));
    header.append(heading);
    if (summary) header.append(element('p', 'page-summary', summary));
    page.append(header);
    contentView.replaceChildren(page);

    return page;
  }

  function renderArchive(group) {
    const { title, summary } = archives[group];
    const page = createPage({ title, summary, backText: '返回首页', backLocation: '#home' });
    paper?.decorateArchive(page, group);

    if (group === 'work') {
      const thesis = element('aside', 'thesis-note');
      thesis.append(
        element('h2', '', '正在做的论文'),
        element('p', '', '查看按日期整理的研究笔记和阶段进展。'),
        link('feature-link', '查看论文进度', '#project')
      );
      page.append(thesis);
    }

    const sectionTitle = element('h2', 'section-title', '更新记录');
    const archiveFilters = element('div', 'archive-filters');
    const list = element('div', 'journal-list');
    list.setAttribute('aria-live', 'polite');
    page.append(sectionTitle, archiveFilters, list);

    function updateList() {
      const selected = filters[group];
      const matches = entries.filter((entry) => {
        return categoryFor(entry).group === group && (selected === 'all' || entry.category === selected);
      });
      renderRows(list, matches, '这个栏目还没有更新。');
    }

    selectFilters(archiveFilters, [
      { key: 'all', label: '全部' },
      ...categories.filter((category) => category.group === group)
    ], group, updateList);
    updateList();
  }

  function renderProject() {
    const thesisEntries = entries.filter(({ category }) => category === 'thesis');
    const current = thesisEntries.find((entry) => !entry.sample);
    const page = createPage({
      section: '工作与学业',
      title: '论文进度',
      summary: '记录研究问题、实验过程和阶段成果。',
      backText: '返回工作与学业',
      backLocation: '#work'
    });
    paper?.decorateArchive(page, 'project');

    const note = element('aside', 'thesis-note');
    if (current) {
      note.append(
        element('h2', '', '最新进展'),
        link('journal-row-link', current.title, entryLocation(current.id))
      );
      const summary = excerpt(current);
      if (summary) note.append(element('p', '', summary));
    } else {
      note.append(
        element('h2', '', '开始记录论文'),
        element('p', '', '写第一篇论文记录时，可以先说明想研究的问题、目前做到哪里，以及下一步要验证什么。')
      );
    }

    const list = element('div', 'journal-list');
    renderRows(list, thesisEntries, '还没有论文记录。');
    page.append(note, element('h2', 'section-title', '论文记录'), list);
  }

  function renderBody(text) {
    const body = element('div', 'article-body');

    for (const block of text.split(/\n\s*\n/)) {
      const lines = block.trim().split(/\r?\n/);
      if (!lines[0]) continue;

      const heading = lines[0].match(/^#{1,3}\s+(.+)$/);
      if (heading && lines.length === 1) {
        body.append(element('h2', '', heading[1]));
      } else if (lines.every((line) => /^[-*]\s+/.test(line))) {
        const list = element('ul');
        list.append(...lines.map((line) => element('li', '', line.replace(/^[-*]\s+/, ''))));
        body.append(list);
      } else {
        const paragraph = element('p');
        lines.forEach((line, index) => {
          if (index > 0) paragraph.append(element('br'));
          paragraph.append(document.createTextNode(line));
        });
        body.append(paragraph);
      }
    }

    return body;
  }

  function renderEntry(entry) {
    const category = categoryFor(entry);
    const fromThesis = category.key === 'thesis';
    const page = createPage({
      section: category.label + (entry.sample ? ' · 示例' : ''),
      title: entry.title,
      backText: fromThesis ? '返回论文进度' : '返回' + archives[category.group].title,
      backLocation: fromThesis ? '#project' : '#' + category.group
    });

    const date = element('time', 'journal-date', entry.date);
    date.dateTime = entry.date;
    if (paper) {
      const header = page.querySelector('.page-header');
      header.classList.add('entry-with-stamp');
      header.append(paper.stampButton(entry));
    }
    page.querySelector('.page-header').append(date);
    page.append(renderBody(entry.body || entry.summary));

    if (!entry.sample) {
      const actions = element('div', 'entry-actions');
      const edit = button('feature-link', '编辑这篇');
      edit.addEventListener('click', () => {
        document.dispatchEvent(new CustomEvent('journal:edit', { detail: { id: entry.id } }));
      });
      actions.append(edit);
      page.append(actions);
    }
  }

  function renderMissing() {
    createPage({
      title: '找不到这篇记录',
      summary: '这篇记录可能已移除，或者在另一份手记中。',
      backText: '返回首页',
      backLocation: '#home'
    });
  }

  function currentRoute() {
    const hash = location.hash.slice(1);
    if (!hash || hash === 'home') return { type: 'home', nav: 'home' };
    if (hash === 'work' || hash === 'life') return { type: hash, nav: hash };
    if (hash === 'project') return { type: 'project', nav: 'work' };

    if (hash.startsWith('entry/')) {
      try {
        const id = decodeURIComponent(hash.slice('entry/'.length));
        const entry = entries.find((record) => record.id === id);
        if (entry) return { type: 'entry', entry, nav: categoryFor(entry).group };
      } catch {
        return { type: 'missing' };
      }
    }

    return { type: 'missing' };
  }

  function refresh(moveFocus = false) {
    const route = currentRoute();
    const onHome = route.type === 'home';
    const onArchive = ['work', 'life', 'project'].includes(route.type);
    const mode = onHome || onArchive ? route.nav : null;
    main.dataset.layout = onHome ? 'home' : onArchive ? 'archive' : 'plain';
    hero.hidden = mode === null;
    homeCopy.hidden = !onHome;
    archiveCopy.hidden = !onArchive;
    homeView.hidden = !onHome;
    contentView.hidden = onHome;

    document.querySelectorAll('[data-nav]').forEach((anchor) => {
      if (anchor.dataset.nav === route.nav) {
        anchor.setAttribute('aria-current', 'page');
      } else {
        anchor.removeAttribute('aria-current');
      }
    });

    switch (route.type) {
      case 'home':
        renderHome();
        break;
      case 'work':
      case 'life':
        renderArchive(route.type);
        break;
      case 'project':
        renderProject();
        break;
      case 'entry':
        renderEntry(route.entry);
        break;
      default:
        renderMissing();
    }

    const heading = onHome ? homeHeading : contentView.querySelector('h1');
    if (onArchive) {
      heading.id = 'hero-archive-title';
      archiveCopy.replaceChildren(
        contentView.querySelector('.back-link'),
        contentView.querySelector('.page-header')
      );
    } else {
      archiveCopy.replaceChildren();
    }
    hero.setAttribute('aria-labelledby', onArchive ? heading.id : homeHeading.id);

    const previousMode = mascotScene.dataset.mode ?? null;
    if (previousMode !== mode) {
      if (mode === null) delete mascotScene.dataset.mode;
      else mascotScene.dataset.mode = mode;
      document.dispatchEvent(new CustomEvent('journal:route', {
        detail: { mode, route: route.type }
      }));
    }

    document.title = onHome ? siteTitle : heading.textContent + ' · ' + siteTitle;
    if (moveFocus && heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }

  window.JournalApp = {
    getEntries: () => entries.map((entry) => ({ ...entry })),
    setEntries(records) {
      entries = normalizeEntries(records);
      refresh();
    },
    getCategories: () => categories.map((category) => ({ ...category })),
    openEntry(id) {
      const locationHash = entryLocation(id);
      if (location.hash === locationHash) {
        refresh(true);
      } else {
        location.hash = locationHash;
      }
    },
    refresh: () => refresh()
  };

  selectFilters(homeFilters, [
    { key: 'all', label: '全部' },
    { key: 'work', label: '工作与学业' },
    { key: 'life', label: '生活' },
    ...(paper ? [{ key: 'stamps', label: '贴纸夹' }] : [])
  ], 'home', renderHomeRows);

  paper?.enableShuffle(document.getElementById('lucky-read'), homeSelection);
  homeStream.setAttribute('aria-live', 'polite');
  document.querySelector('.skip-link')?.addEventListener('click', (event) => {
    event.preventDefault();
    main.focus({ preventScroll: true });
    main.scrollIntoView();
  });
  window.addEventListener('hashchange', () => refresh(true));
  refresh();
})();
