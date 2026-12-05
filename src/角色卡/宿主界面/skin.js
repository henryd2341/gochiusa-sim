const host = window.parent.document;
const scriptId = getScriptId();
const context = () => window.parent.SillyTavern.getContext();
const marker = 'data-gochiusa-town';
const stops = [];
let view,
  away,
  disabledChat,
  disposed = false;

// Check the actual card script, not a display name (imports can be renamed or duplicated).
function chatKey() {
  const ctx = context();
  const card = ctx.characters[ctx.characterId];
  const scripts = card?.data?.extensions?.tavern_helper?.scripts;
  if (
    ctx.groupId ||
    !ctx.getCurrentChatId() ||
    !Array.isArray(scripts) ||
    !scripts.some(s => s.id === scriptId && s.enabled)
  )
    return null;
  return JSON.stringify([card.avatar, ctx.getCurrentChatId()]);
}
function el(tag, cls, text) {
  const n = host.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function button(label, fn, cls = 'btn') {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
}
function parseActions(raw) {
  const block = /<options\s*>([\s\S]*?)(?:<\/options\s*>|$)/i.exec(raw)?.[1] || '';
  return block
    .trim()
    .split(/\r?\n/)
    .map(x => x.trim())
    .filter(Boolean)
    .map((line, i) => {
      const m = /^(?:[【[(]([^】\])]+)[】\])]|([^:：]{1,12})[:：])\s*(.+)$/.exec(line);
      return m ? [m[1] || m[2], m[3]] : [String(i + 1).padStart(2, '0'), line.replace(/^(?:[-*]|\d+[.)、])\s*/, '')];
    });
}
function story(raw) {
  return (
    /<(?:context|content)>([\s\S]*?)<\/(?:context|content)>/i.exec(raw)?.[1] ??
    raw.replace(/<(options|updatevariable|think|thinking)>[\s\S]*?(?:<\/\1>|$)/gi, '')
  ).trim();
}
function preferences() {
  try {
    return JSON.parse(localStorage.getItem('gochiusa.frontend.settings.v2')) || {};
  } catch {
    return {};
  }
}
function statusFloat() {
  const node = el('aside', 'gt-ui gt-float'),
    grip = el('button', 'gt-grip', '⠿'),
    sections = el('div', 'gt-float-sections');
  node.setAttribute('aria-label', '小镇悬浮窗');
  grip.type = 'button';
  grip.title = '拖动悬浮窗，或用方向键移动';
  grip.setAttribute('aria-label', grip.title);
  node.append(grip, sections);
  let data = {};
  function section(name, fill) {
    const details = el('details'),
      content = el('div', 'gt-float-content');
    details.append(el('summary', '', name), content);
    sections.append(details);
    const render = () => {
      if (!details.open) return;
      content.replaceChildren();
      fill(content);
    };
    details.ontoggle = render;
    return render;
  }
  const world = section('世界', content => {
    const w = data.世界 || {};
    const fields = el('dl');
    for (const label of ['时间', '地点', '季节', '天气'])
      fields.append(el('dt', '', label), el('dd', '', w['当前' + label] || '—'));
    content.append(fields);
    const events = Object.entries(w.近期事务 || {});
    if (events.length) {
      content.append(el('strong', '', '近期事务'));
      for (const [name, desc] of events) content.append(el('p', '', name + '：' + desc));
    }
  });
  const shops = section('店铺人气', content => {
    for (const [name, color] of [
      ['Rabbit House', 'cocoa'],
      ['甘兔庵', 'chiya'],
      ['Fleur de Lapin', 'syaro'],
      ['Bright Bunny', 'fuyu'],
    ]) {
      const row = el('div', 'shop-popularity-row'),
        meter = el('progress'),
        value = data.店铺人气?.[name];
      meter.max = 100;
      meter.value = Number(value) || 0;
      meter.style.setProperty('--gt-meter-color', 'var(--clr-' + color + ')');
      meter.setAttribute('aria-label', name + '人气');
      row.append(el('span', '', name), meter, el('span', '', value == null ? '—' : value + '%'));
      content.append(row);
    }
  });
  const viewport = host.documentElement,
    topBar = host.getElementById('top-bar');
  function place(x, y) {
    node.style.left = Math.max(0, Math.min(x, viewport.clientWidth - node.offsetWidth)) + 'px';
    node.style.top =
      Math.max(topBar?.getBoundingClientRect().bottom || 0, Math.min(y, viewport.clientHeight - node.offsetHeight)) +
      'px';
  }
  let dx, dy;
  grip.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    dx = e.clientX - node.offsetLeft;
    dy = e.clientY - node.offsetTop;
    grip.setPointerCapture(e.pointerId);
  };
  grip.onpointermove = e => {
    if (grip.hasPointerCapture(e.pointerId)) place(e.clientX - dx, e.clientY - dy);
  };
  grip.onkeydown = e => {
    const step = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key];
    if (!step) return;
    e.preventDefault();
    place(node.offsetLeft + step[0], node.offsetTop + step[1]);
  };
  const size = new window.parent.ResizeObserver(() => place(node.offsetLeft, node.offsetTop));
  size.observe(node);
  size.observe(viewport);
  return {
    node,
    update(next) {
      data = next;
      world();
      shops();
    },
    close() {
      size.disconnect();
      node.remove();
    },
  };
}
function mount(key) {
  const chat = host.querySelector('#chat'),
    form = host.querySelector('#form_sheld');
  if (!chat || !form) return;
  const current = () => view === session && key === chatKey();
  const style = el('style'),
    bar = el('header', 'gt-ui gt-head'),
    dock = el('details', 'gt-ui gt-dock');
  const dialog = el('dialog', 'gt-ui gt-dialog'),
    title = el('h2'),
    body = el('div', 'gt-body');
  let tab = '',
    person = PROFILES[0].name,
    stats = {},
    turn = -1,
    lastRaw,
    busy = false,
    inFullscreen = false;
  let readTimer,
    stateTimer,
    query = '',
    depth = 40,
    request = 0;
  const prefs = preferences();
  const floating = statusFloat();
  const session = {
    key,
    refresh,
    toggleBusy,
    close,
    afterStateUpdate() {
      clearTimeout(stateTimer);
      stateTimer = setTimeout(refresh, 0);
    },
  };
  // A second iframe can start before the old one's pagehide. Retire its UI synchronously.
  host.querySelector('.gt-head[data-gochiusa-owner]')?.dispatchEvent(new Event('gochiusa-retire'));
  bar.setAttribute('data-gochiusa-owner', scriptId);
  bar.addEventListener(
    'gochiusa-retire',
    () => {
      dispose();
    },
    { once: true },
  );
  view = session;
  const brand = el('div', 'gt-brand'),
    img = el('img');
  img.src = LOGO;
  img.alt = '';
  const identity = el('div');
  identity.append(el('strong', 'brand-main', '木结构小镇'), el('span', 'brand-sub', 'WOOD-FRAMED TOWN'));
  brand.append(img, identity);
  const nav = el('nav');
  nav.setAttribute('aria-label', '小镇工具');
  const full = button('全屏', async () => {
    try {
      if (host.fullscreenElement) await host.exitFullscreen();
      else {
        inFullscreen = true;
        await host.documentElement.requestFullscreen();
        if (!current() && inFullscreen && host.fullscreenElement === host.documentElement) await host.exitFullscreen();
      }
    } catch {
      inFullscreen = false;
      toastr.warning('当前浏览器不支持全屏，仍可在酒馆中游玩。');
    }
  });
  function fullChange() {
    if (!host.fullscreenElement) inFullscreen = false;
    full.textContent = host.fullscreenElement ? '退出全屏' : '全屏';
  }
  nav.append(
    button('手记', () => open('手记')),
    button('人物', () => open('人物')),
    button('菜单', () => open('菜单')),
    full,
  );
  bar.append(brand, nav);
  const summary = el('summary'),
    opts = el('div', 'gt-options');
  dock.open = true;
  dock.append(summary, opts);
  const dh = el('header');
  title.id = 'gt-panel-title';
  dialog.setAttribute('aria-labelledby', title.id);
  dh.append(
    title,
    button('关闭', () => dialog.close()),
  );
  dialog.append(dh, body);
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    tab = '';
    request++;
    clearInterval(readTimer);
  });
  chat.before(bar);
  form.before(dock);
  host.body.append(floating.node, dialog);
  host.head.append(style);
  host.addEventListener('fullscreenchange', fullChange);
  function theme() {
    host.body.setAttribute(marker, prefs.theme === 'theme-midnight-salon' ? 'night' : 'day');
    // The style belongs to this chat alone; do not change inline styles on the host.
    style.textContent =
      CSS +
      '\nbody[data-gochiusa-town]{--gt-size:' +
      ({ small: '.92rem', large: '1.12rem' }[prefs.fontScale] || '1rem') +
      '}';
  }
  function choose(prop, value) {
    prefs[prop] = value;
    try {
      localStorage.setItem('gochiusa.frontend.settings.v2', JSON.stringify({ ...preferences(), [prop]: value }));
    } catch {
      /* Storage is optional; keep the choice for this chat. */
    }
    theme();
    panel();
  }
  function close() {
    request++;
    floating.close();
    clearInterval(readTimer);
    clearTimeout(stateTimer);
    host.removeEventListener('fullscreenchange', fullChange);
    if (dialog.open) dialog.close();
    if (!host.querySelector('.gt-head[data-gochiusa-owner]') || bar.isConnected) host.body.removeAttribute(marker);
    if (inFullscreen && host.fullscreenElement === host.documentElement) void host.exitFullscreen().catch(() => {});
    for (const n of [bar, dock, dialog, style]) n.remove();
    if (view === session) view = undefined;
  }
  function toggleBusy(v) {
    busy = v;
    for (const b of opts.children) b.disabled = v;
  }
  function input(text, send) {
    if (!current()) return;
    const field = host.getElementById('send_textarea'),
      sendButton = host.getElementById('send_but');
    if (!field || field.disabled) return;
    if (field.value.trim() && field.value !== text) {
      toastr.info('输入框里已有草稿，未覆盖。');
      field.focus();
      return;
    }
    field.value = text;
    field.dispatchEvent(new window.parent.Event('input', { bubbles: true }));
    field.focus();
    // Never run a model-supplied slash command or macro as a one-click action.
    if (
      send &&
      !busy &&
      !/^\s*\//.test(text) &&
      !text.includes('{{') &&
      sendButton?.getClientRects().length &&
      !host.querySelector('#send_form.no-connection')
    )
      sendButton.click();
  }
  function refresh() {
    if (!current()) return;
    const id = getLastMessageId();
    const latest = id >= 0 ? getChatMessages(id)[0] : null;
    const raw = latest?.role === 'assistant' && !latest.is_hidden ? latest.message : '';
    if (raw !== lastRaw || turn !== id) {
      lastRaw = raw;
      turn = id;
      const actions = parseActions(raw);
      opts.replaceChildren(
        ...actions.map(([label, text]) => {
          const b = button('', () => input(text, true), 'option-card');
          b.append(el('strong', '', label), el('span', '', text));
          b.disabled = busy;
          return b;
        }),
      );
      dock.hidden = !actions.length;
    }
    statsUpdate(id >= 0 ? getVariables({ type: 'message', message_id: id }).stat_data : null);
  }
  function statsUpdate(data) {
    if (!current()) return;
    stats = data || {};
    floating.update(stats);
    const world = stats.世界 || {};
    summary.textContent = ['可选行动 · ' + opts.childElementCount, world.当前地点, world.当前时间]
      .filter(Boolean)
      .join('　/　');
    if (dialog.open && ['手记', '人物'].includes(tab)) panel();
  }
  function open(name) {
    if (!current()) return;
    tab = name;
    panel();
    if (!dialog.open) dialog.showModal();
  }
  function list(parent, rows) {
    for (const [k, v] of Object.entries(rows || {})) parent.append(el('p', '', k + '　' + String(v)));
  }
  function panel() {
    request++;
    clearInterval(readTimer);
    title.textContent = tab;
    body.replaceChildren();
    if (tab === '菜单') {
      const links = el('div', 'gt-row');
      for (const name of ['历史', '世界书', '设置']) links.append(button(name, () => open(name)));
      body.append(
        links,
        el('h3', '', '酒馆界面'),
        button('恢复酒馆原貌', () => {
          disabledChat = key;
          close();
        }),
      );
    } else if (tab === '手记') {
      const w = stats.世界;
      if (!w) {
        body.append(el('p', '', '本层还没有世界状态。'));
        return;
      }
      body.append(
        el('p', 'brand-sub', 'TOWN JOURNAL'),
        el('h3', '', w.当前地点),
        el('p', '', [w.当前时间, w.当前季节, w.当前天气].filter(Boolean).join(' · ')),
        el('h3', '', '近期事务'),
      );
      if (!Object.keys(w.近期事务 || {}).length) body.append(el('p', '', '暂无待办。'));
      list(body, w.近期事务);
      body.append(el('h3', '', '店铺人气'));
      list(body, stats.店铺人气);
    } else if (tab === '人物') {
      const tabs = el('div', 'gt-row');
      for (const p of PROFILES) {
        const b = button(
          p.name,
          () => {
            person = p.name;
            panel();
          },
          'char-chip',
        );
        b.style.setProperty('--chip-color', p.color);
        b.setAttribute('aria-pressed', String(person === p.name));
        tabs.append(b);
      }
      const p = PROFILES.find(p => p.name === person),
        info = stats[person] || {};
      const box = el('div', 'gt-profile');
      box.style.setProperty('--chip-color', p.color);
      const portrait = el('img');
      portrait.alt = '';
      portrait.width = 64;
      portrait.height = 64;
      portrait.addEventListener('error', () => portrait.remove(), { once: true });
      portrait.src = 'https://files.catbox.moe/' + p.avatarCode + '.png';
      box.append(portrait, el('h3', '', p.name), el('p', '', p.summary));
      body.append(box, tabs);
      list(body, Object.fromEntries(['心情状态', '当前位置', '着装'].map(k => [k, info[k] || '—'])));
      body.append(el('h3', '', '关键物品'));
      for (const [name, item] of Object.entries(info.关键物品 || {}))
        body.append(el('p', '', name + ' × ' + item.数量 + '　' + item.描述));
    } else if (tab === '设置') {
      for (const [label, prop, choices, def] of [
        ['主题', 'theme', { 'theme-latte-noir': '奶油白昼', 'theme-midnight-salon': '午夜沙龙' }, 'theme-latte-noir'],
        ['正文字号', 'fontScale', { small: '小', medium: '中', large: '大' }, 'medium'],
        ['历史阅读模式', 'displayMode', { instant: '即时', segment: '分段', typewriter: '打字机' }, 'instant'],
      ]) {
        const row = el('div', 'gt-row');
        for (const [v, name] of Object.entries(choices)) {
          const b = button(name, () => choose(prop, v));
          b.classList.toggle('active', (prefs[prop] || def) === v);
          b.setAttribute('aria-pressed', String(b.classList.contains('active')));
          row.append(b);
        }
        body.append(el('h3', '', label), row);
      }
    } else if (tab === '历史') {
      const search = el('input');
      search.type = 'search';
      search.placeholder = '搜索历史消息';
      search.setAttribute('aria-label', search.placeholder);
      search.value = query;
      const results = el('div');
      const show = () => {
        results.replaceChildren();
        const last = getLastMessageId();
        const msgs =
          last < 0 ? [] : getChatMessages(Math.max(0, last - depth + 1) + '-' + last, { hide_state: 'unhidden' });
        for (const m of msgs.reverse().filter(m => (m.name + m.message).toLowerCase().includes(query.toLowerCase()))) {
          const text = story(m.message),
            item = el('details');
          item.append(el('summary', '', m.name + ' · ' + text.slice(0, 48)));
          item.append(
            button('阅读', () => {
              tab = '阅读';
              title.textContent = m.name;
              body.replaceChildren(button('返回历史', () => open('历史')));
              const p = el('p', 'gt-record');
              body.append(p);
              if (
                prefs.displayMode === 'typewriter' &&
                !window.parent.matchMedia('(prefers-reduced-motion: reduce)').matches
              ) {
                let n = 0;
                readTimer = setInterval(() => {
                  p.textContent = text.slice(0, (n += 4));
                  if (n >= text.length) clearInterval(readTimer);
                }, 25);
              } else
                p.textContent = prefs.displayMode === 'segment' ? text.replace(/([。！？])(?=[^\n])/g, '$1\n') : text;
            }),
            button('引用到输入框', () => {
              dialog.close();
              input(text, false);
            }),
          );
          results.append(item);
        }
        if (last + 1 > depth)
          results.append(
            button('加载更早消息', () => {
              depth += 40;
              show();
            }),
          );
      };
      search.oninput = () => {
        query = search.value;
        show();
      };
      body.append(search, results);
      show();
    } else if (tab === '世界书') {
      const bind = getCharWorldbookNames('current'),
        names = [...new Set([bind.primary, ...bind.additional].filter(Boolean))];
      if (!names.length) {
        body.append(el('p', '', '这张卡没有绑定世界书。'));
        return;
      }
      const select = el('select'),
        result = el('div'),
        filter = el('input');
      select.setAttribute('aria-label', '绑定的世界书');
      filter.type = 'search';
      filter.placeholder = '搜索条目';
      filter.setAttribute('aria-label', filter.placeholder);
      for (const name of names) select.append(el('option', '', name));
      async function load() {
        const serial = ++request,
          name = select.value;
        result.textContent = '读取中…';
        try {
          const entries = await getWorldbook(name);
          if (serial !== request || !current()) return;
          function show() {
            result.replaceChildren();
            for (const e of entries.filter(e => (e.name + e.content).includes(filter.value))) {
              const d = el('details'),
                label = el('label'),
                box = el('input');
              box.type = 'checkbox';
              box.checked = e.enabled;
              box.onchange = async () => {
                if (!current() || serial !== request) return;
                const enabled = box.checked;
                box.disabled = true;
                try {
                  await updateWorldbookWith(name, rows =>
                    rows.map(row => (row.uid === e.uid ? { ...row, enabled } : row)),
                  );
                  e.enabled = enabled;
                } catch {
                  box.checked = e.enabled;
                  toastr.error('未能保存条目开关。');
                } finally {
                  box.disabled = false;
                }
              };
              label.append(box, ' 启用条目');
              d.append(el('summary', '', e.name), label, el('p', 'gt-record', e.content));
              result.append(d);
            }
          }
          filter.oninput = show;
          show();
        } catch {
          if (serial === request) result.textContent = '读取失败，请重新打开世界书。';
        }
      }
      select.onchange = load;
      body.append(select, filter, result);
      void load();
    }
  }
  theme();
  fullChange();
  refresh();
}
function sync() {
  if (disposed) return;
  const key = chatKey();
  if (view && view.key !== key) view.close();
  if (away !== key) disabledChat = undefined;
  away = key;
  if (key && !view && disabledChat !== key) {
    try {
      mount(key);
    } catch (error) {
      view?.close();
      console.error('[木结构小镇] 挂载失败', error);
    }
  }
}
function dispose() {
  disposed = true;
  view?.close();
  for (const stop of stops.splice(0)) stop();
}
function on(event, fn) {
  stops.push(eventOn(event, fn).stop);
}
export function start() {
  window.addEventListener('pagehide', dispose, { once: true });
  on(tavern_events.CHAT_CHANGED, sync);
  on(getButtonEvent('切换小镇界面'), () => {
    if (!chatKey()) return;
    if (view) {
      disabledChat = view.key;
      view.close();
    } else {
      disabledChat = undefined;
      sync();
    }
  });
  for (const ev of [
    'MESSAGE_RECEIVED',
    'MESSAGE_SENT',
    'MESSAGE_EDITED',
    'MESSAGE_SWIPED',
    'MESSAGE_DELETED',
    'MESSAGE_UPDATED',
    'CHARACTER_MESSAGE_RENDERED',
  ]) {
    on(tavern_events[ev], () => view?.refresh());
  }
  on(tavern_events.GENERATION_STARTED, () => view?.toggleBusy(true));
  on(tavern_events.GENERATION_ENDED, () => {
    view?.toggleBusy(false);
    view?.refresh();
  });
  on(tavern_events.GENERATION_STOPPED, () => view?.toggleBusy(false));
  sync();
  void waitGlobalInitialized('Mvu')
    .then(() => {
      if (!disposed) on(Mvu.events.VARIABLE_UPDATE_ENDED, () => view?.afterStateUpdate());
    })
    .catch(error => console.warn('[木结构小镇] 状态更新不可用', error));
}
