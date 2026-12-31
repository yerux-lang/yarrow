// The script of every yarrow page. Edit this file and run `python3 tools/gen_client.py`.
(function () {
  const keyOf = node => node.nodeType === 1 ? node.getAttribute('data-rx-key') : null;
  const same = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyOf(a) === keyOf(b);

  // Makes the element `live` read like `next`, keeping the node and, where the server did not change it, what
  // the visitor has typed. `mode` is what caused the update: 'submit', 'change', 'click' or 'push'.
  function sync(live, next, mode, focused) {
    if (live.nodeType !== 1) {
      if (live.nodeValue !== next.nodeValue) live.nodeValue = next.nodeValue;
      return;
    }
    const toggle = live.nodeName === 'INPUT' && (live.type === 'checkbox' || live.type === 'radio');
    // the value of a file chooser cannot be written; keep what the visitor picked
    if (live.nodeName === 'INPUT' && live.type === 'file') {
      if (mode === 'submit') live.value = '';
      return;
    }
    const typedInto = !toggle && (live.nodeName === 'INPUT' || live.nodeName === 'TEXTAREA');
    const before = typedInto ? live.defaultValue : null;
    const wasChecked = toggle && live.hasAttribute('checked');
    // a disclosure is opened and closed by the visitor; a menu is closed by the server, with each answer
    const owned = live.nodeName === 'DETAILS' && !(live.getAttribute('class') || '').split(' ').includes('rx-menu');
    for (const attribute of Array.from(live.attributes)) {
      if (owned && attribute.name === 'open') continue;
      if (!next.hasAttribute(attribute.name)) live.removeAttribute(attribute.name);
    }
    for (const attribute of Array.from(next.attributes)) {
      if (owned && attribute.name === 'open') continue;
      if (live.getAttribute(attribute.name) !== attribute.value) live.setAttribute(attribute.name, attribute.value);
    }
    if (toggle) {
      const checked = next.hasAttribute('checked');
      if (mode === 'submit' || checked !== wasChecked || (mode === 'change' && live === focused)) live.checked = checked;
      return;
    }
    if (typedInto) {
      const area = live.nodeName === 'TEXTAREA';
      const server = area ? next.textContent : next.getAttribute('value') || '';
      if (area) live.textContent = server;
      const editing = mode === 'change' && live === focused;
      if (mode === 'submit' || (server !== before && !editing)) live.value = server;
      return;
    }
    morph(live, next, mode, focused);
    if (live.nodeName === 'SELECT' && live !== focused) {
      for (const option of Array.from(live.childNodes)) {
        if (option.nodeType === 1 && option.hasAttribute('selected')) live.value = option.getAttribute('value');
      }
    }
  }

  // Brings the children of `live` to those of `next`. Children with a key are matched by it, wherever they
  // moved; the others by position and name.
  function morph(live, next, mode, focused) {
    const wanted = Array.from(next.childNodes);
    const stays = new Set(wanted.map(keyOf).filter(key => key !== null));
    const keyed = new Map();
    for (const child of Array.from(live.childNodes)) {
      if (keyOf(child) !== null) keyed.set(keyOf(child), child);
    }
    let cursor = live.firstChild;
    for (const target of wanted) {
      // a keyed child that is going away must not make the ones after it move (a moved field loses focus)
      while (cursor && keyOf(cursor) !== null && !stays.has(keyOf(cursor))) {
        const gone = cursor;
        cursor = cursor.nextSibling;
        live.removeChild(gone);
      }
      const key = keyOf(target);
      let match = null;
      if (key !== null) {
        const found = keyed.get(key);
        if (found && same(found, target)) {
          match = found;
          keyed.delete(key);
        }
      } else if (cursor && same(cursor, target)) {
        match = cursor;
      }
      if (!match) {
        live.insertBefore(target, cursor);
        continue;
      }
      if (match === cursor) cursor = cursor.nextSibling;
      else live.insertBefore(match, cursor);
      sync(match, target, mode, focused);
    }
    while (cursor) {
      const gone = cursor;
      cursor = cursor.nextSibling;
      live.removeChild(gone);
    }
  }

  // The address a click on `anchor` should load in place, or null to leave it to the browser.
  function localTarget(anchor, event) {
    if (!anchor || event.defaultPrevented || event.button !== 0) return null;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return null;
    if (anchor.getAttribute('target') || anchor.hasAttribute('download')) return null;
    const href = anchor.getAttribute('href') || '';
    return href.startsWith('/') && !href.startsWith('//') && !href.includes('#') ? href : null;
  }

  // Keys that can send an event from the element that has the focus (`data-rx-on-<key>`).
  const KEYS = ['Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

  // The element and action a key press asks for, or null. Not while an input method is composing text.
  function keyTarget(event) {
    if (event.isComposing || event.defaultPrevented || !KEYS.includes(event.key)) return null;
    if (event.ctrlKey || event.metaKey || event.altKey || !event.target || !event.target.closest) return null;
    const item = event.target.closest('[data-rx-on-' + event.key.toLowerCase() + ']');
    return item ? { item, action: item.getAttribute('data-rx-on-' + event.key.toLowerCase()) } : null;
  }

  // The element that wants every key, its action and the key's name, or null.
  function anyKeyTarget(event) {
    if (event.isComposing || event.defaultPrevented || !event.target || !event.target.closest) return null;
    if (['Control', 'Shift', 'Alt', 'Meta', 'Dead', 'Unidentified'].includes(event.key)) return null;
    const item = event.target.closest('[data-rx-on-anykey]');
    return item ? { item, action: item.getAttribute('data-rx-on-anykey'), key: keyName(event) } : null;
  }

  // Where Tab goes inside an overlay: the first or last control wraps around. Returns the element to focus, or null.
  function trapTab(controls, active, backwards) {
    if (controls.length === 0) return null;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (backwards && (active === first || !controls.includes(active))) return last;
    if (!backwards && (active === last || !controls.includes(active))) return first;
    return null;
  }

  // The stored entries of `names` (the page's `data-rx-store`) that are there, as [name, value]. A name that starts
  // with `~` is kept in `sessionStorage` (`tab`), the others in `localStorage`.
  function storedFields(names, storage, tab) {
    return names.split(' ').filter(name => name !== '').map(name => {
      const short = name.replace(/^~/, '');
      const place = name === short ? storage : tab;
      return [short, place ? place.getItem('rx:' + short) : null];
    }).filter(pair => pair[1] !== null);
  }

  // Writes what the server sent back (`X-Yarrow-Store`); an empty value removes the entry.
  function keepStore(header, storage, tab) {
    for (const [name, value] of new URLSearchParams(header)) {
      const short = name.replace(/^~/, '');
      const place = name === short ? storage : tab;
      if (!place) continue;
      if (value === '') place.removeItem('rx:' + short);
      else place.setItem('rx:' + short, value);
    }
  }

  // The `X-Yarrow-Do` header as a list of {kind, value}; a download carries the name to save it under.
  function commands(header) {
    const list = [];
    for (const [kind, value] of new URLSearchParams(header)) {
      if (kind === 'as') {
        const last = list[list.length - 1];
        if (last && ['download', 'set', 'call'].includes(last.kind)) last.name = value;
      } else list.push({ kind, value });
    }
    return list;
  }

  // Does what the server asked for (`State.effects`), with the parts of the browser in `env`.
  function perform(list, env) {
    const find = name => Array.from(env.root.querySelectorAll('[name],[id]'))
      .find(item => item.getAttribute('name') === name || item.getAttribute('id') === name);
    for (const { kind, value, name } of list) {
      if (kind === 'focus' || kind === 'scroll') {
        const item = find(value);
        if (!item) continue;
        if (kind === 'focus') item.focus();
        else item.scrollIntoView({ block: 'nearest' });
      } else if (kind === 'copy') {
        // a browser that refuses says so in the status line
        if (!env.clipboard) env.fail('Could not copy.');
        else env.clipboard.writeText(value).catch(() => env.fail('Could not copy.'));
      } else if (kind === 'download') {
        if (value.startsWith('/') && !value.startsWith('//')) env.download(value, name || '');
      } else if (kind === 'title') env.title(value);
      else if (kind === 'toast') env.toast(value);
      else if (kind === 'alert') env.alert(value);
      else if (kind === 'run') env.run(value);
      else if (kind === 'set') {
        const item = find(value);
        if (item) item.value = name || '';
      } else if (kind === 'call') env.call(value, name || '');
      else if (/^https?:\/\//i.test(value)) {
        if (kind === 'visit') env.visit(value);
        else if (kind === 'open') env.open(value);
      }
    }
  }

  // Whether an event of `item` may be sent: not while `once` holds it, and only if the visitor confirms.
  function mayAct(item, busy, ask) {
    if (!item || !item.getAttribute) return true;
    if (busy.has(item)) return false;
    const question = item.getAttribute('data-rx-confirm');
    return question === null || ask(question);
  }

  // Under `dev`: asks which build is serving, and reloads the page when it is another one. While the server is
  // restarted nothing answers, and it goes on asking.
  function watchBuild(build, ask, reload, later) {
    const turn = () => ask('/_yarrow/dev')
      .then(response => (response.ok ? response.text() : build))
      .then(now => (now === build ? later(turn, 500) : reload()), () => later(turn, 500));
    return turn();
  }

  // Shows `banner` while the server cannot be reached: after `wait` milliseconds, so that a stream or a socket
  // that closes and comes back at once says nothing.
  function notice(banner, later, cancel) {
    let waiting = null;
    return {
      lost(wait) {
        if (!banner || !banner.hidden || (waiting !== null && wait > 0)) return;
        cancel(waiting);
        waiting = null;
        if (wait > 0) waiting = later(() => { waiting = null; banner.hidden = false; }, wait);
        else banner.hidden = false;
      },
      back() {
        if (!banner) return;
        cancel(waiting);
        waiting = null;
        banner.hidden = true;
      }
    };
  }

  // The name a shortcut is compared by: the modifiers held and the key, in lower case.
  function keyName(event) {
    const key = event.key || '';
    let name = '';
    if (event.ctrlKey) name += 'ctrl+';
    if (event.altKey) name += 'alt+';
    if (event.metaKey) name += 'meta+';
    if (event.shiftKey && key.length > 1) name += 'shift+';
    return name + key.toLowerCase();
  }

  // Whether a shortcut may fire from where the focus is: a plain character belongs to the field being typed in.
  function shortcutAllowed(event) {
    if (event.isComposing || event.defaultPrevented) return false;
    if (event.ctrlKey || event.altKey || event.metaKey || (event.key || '').length > 1) return true;
    const at = event.target;
    return !(at && (at.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(at.nodeName)));
  }

  // Whether an event of `item` comes too soon after the last one (`data-rx-throttle`).
  function throttled(item, last, now) {
    const pause = Number(item && item.getAttribute && item.getAttribute('data-rx-throttle')) || 0;
    if (pause <= 0) return false;
    if (last.has(item) && now - last.get(item) < pause) return true;
    last.set(item, now);
    return false;
  }

  // The fields of a click on an element that asks where it was (`data-rx-pointer`).
  function pointerFields(event, box) {
    const held = key => (key ? '1' : '');
    return [['x', String(Math.round(event.clientX - box.left))], ['y', String(Math.round(event.clientY - box.top))],
      ['shift', held(event.shiftKey)], ['ctrl', held(event.ctrlKey)], ['alt', held(event.altKey)], ['meta', held(event.metaKey)]];
  }

  // Compares the elements that have `mount` or `unmount` actions now with those `known`: the actions to send.
  function lifecycle(known, present) {
    const sent = [];
    const here = new Set(present);
    for (const [item, was] of Array.from(known)) {
      const same_ = here.has(item) && item.getAttribute('data-rx-mount') === was.mount;
      if (same_) continue;
      known.delete(item);
      if (was.unmount) sent.push(was.unmount);
    }
    for (const item of present) {
      const mount = item.getAttribute('data-rx-mount');
      const unmount = item.getAttribute('data-rx-unmount');
      if (known.has(item)) {
        known.get(item).unmount = unmount;
        continue;
      }
      known.set(item, { mount, unmount });
      if (mount) sent.push(mount);
    }
    return sent;
  }

  // The row to ask for when a windowed sheet shows rows it was not given (`data-rx-rows`), or null.
  function wantedRow(box) {
    const number = name => Number(box.getAttribute(name)) || 0;
    const height = number('data-rx-row') || 36;
    const first = number('data-rx-first');
    const count = number('data-rx-count');
    const total = number('data-rx-total');
    const top = Math.max(0, Math.min(total - 1, Math.floor(box.scrollTop / height)));
    const seen = Math.ceil(box.clientHeight / height);
    const last = Math.min(total, top + seen);
    return top < first || last > first + count ? top : null;
  }

  // The tab's identifier (`data-rx-tab`) is in `sessionStorage` only while no page holds it: it is taken out on
  // load and put back when the page goes. A reload finds it; a tab duplicated from a live one does not, and
  // gets a state of its own instead of writing over the other's.
  function takeTab(storage) {
    try {
      const id = storage.getItem('rx:__tab') || '';
      storage.removeItem('rx:__tab');
      return id;
    } catch (_) {
      return '';
    }
  }

  function keepTab(storage, id) {
    try {
      if (id) storage.setItem('rx:__tab', id);
    } catch (_) {}
  }

  // The address of the stream of a live page, which says in its query which tab it is.
  function streamAddress(base, id) {
    return id ? base + '?_rx_tab=' + encodeURIComponent(id) : base;
  }

  if (typeof document === 'undefined') {
    module.exports = { takeTab, keepTab, streamAddress, wantedRow, anyKeyTarget, keyName, shortcutAllowed, throttled, pointerFields, lifecycle, notice, morph, localTarget, keyTarget, trapTab, storedFields, keepStore, commands, perform, mayAct, watchBuild };
    return;
  }

  const root = document.getElementById('rx-root');
  const status = document.getElementById('rx-status');
  const offline = notice(document.getElementById('rx-offline'), (run, wait) => setTimeout(run, wait), clearTimeout);
  let pending = Promise.resolve();

  // under `App.state_per_tab`, the tab this page is
  let tab = '';
  const booting = root.hasAttribute('data-rx-boot');
  if (root.hasAttribute('data-rx-tab')) {
    let stored = '';
    try { stored = takeTab(window.sessionStorage); } catch (_) {}
    tab = booting ? stored : root.getAttribute('data-rx-tab');
  }
  // the tab to name in a request
  function named() {
    if (tab) return tab;
    try { return window.sessionStorage.getItem('rx:__tab') || 'new'; } catch (_) { return 'new'; }
  }
  const put = () => { try { keepTab(window.sessionStorage, tab); } catch (_) {} };
  const hold = () => { try { if (tab) takeTab(window.sessionStorage); } catch (_) {} };
  window.addEventListener('pagehide', put);
  // a page the browser puts to sleep may be thrown away without another word
  document.addEventListener('freeze', put);
  window.addEventListener('pageshow', hold);
  document.addEventListener('resume', hold);

  function swap(html, mode) {
    const template = document.createElement('template');
    template.innerHTML = html;
    morph(root, template.content, mode, document.activeElement);
    settled();
  }

  // elements with `mount` or `unmount` actions that are in the page, and the timers of `every`
  const known = new Map();
  const ticking = new Map();
  let mounts = 0;
  // true from the moment a page is left until the next one is shown
  let departing = false;

  function act(action, value) {
    send('click', action, value || '', null);
  }

  // After the page changed: send what appeared or left, and start or stop the timers.
  function settled() {
    // the answer to an earlier event must not bring back what is being left
    if (departing) return;
    for (const action of lifecycle(known, Array.from(root.querySelectorAll('[data-rx-mount],[data-rx-unmount]')))) {
      // an action that makes its element again each time must not run for ever
      if (mounts++ < 100) act(action);
    }
    const present = new Set(root.querySelectorAll('[data-rx-every]'));
    for (const [item, timer] of Array.from(ticking)) {
      if (present.has(item)) continue;
      clearInterval(timer);
      ticking.delete(item);
    }
    for (const item of present) {
      if (ticking.has(item)) continue;
      let waiting = false;
      ticking.set(item, setInterval(() => {
        if (document.hidden || waiting || !root.contains(item)) return;
        waiting = true;
        act(item.getAttribute('data-rx-every-action'));
        pending = pending.then(() => { waiting = false; });
      }, Math.max(500, Number(item.getAttribute('data-rx-every')) || 500)));
    }
  }

  // Before another page takes this one's place.
  function leaving() {
    departing = true;
    // told to the page being left, even when the address has already changed (back and forward)
    for (const action of lifecycle(known, [])) send('click', action, '', null, null, null, shown);
    for (const timer of ticking.values()) clearInterval(timer);
    ticking.clear();
    mounts = 0;
  }

  let source = null;
  let shown = location.pathname + location.search;

  function listen() {
    if (source) source.close();
    source = null;
    offline.back();
    if (!root.hasAttribute('data-rx-live')) return;
    source = root.hasAttribute('data-rx-socket') && window.WebSocket ? channel() : events();
  }

  function events() {
    const stream = new EventSource(streamAddress(location.pathname, tab));
    stream.addEventListener('open', () => offline.back());
    // the browser waits some seconds before it opens another one
    stream.addEventListener('error', () => offline.lost(8000));
    stream.addEventListener('render', event => swap(event.data, 'push'));
    stream.addEventListener('goto', event => {
      stream.close();
      visit(event.data, true);
    });
    return stream;
  }

  // The same over a WebSocket. It comes back when it is closed, later each time nothing arrives, and gives way
  // to server-sent events when it never opens.
  function channel() {
    const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + streamAddress(location.pathname, tab);
    let socket = null;
    let retry = null;
    let done = false;
    let opened = false;
    let delay = 500;
    const handle = {
      close() {
        done = true;
        clearTimeout(retry);
        socket.close();
      }
    };
    function open() {
      socket = new WebSocket(url);
      socket.onopen = () => {
        opened = true;
        offline.back();
      };
      socket.onmessage = event => {
        if (done) return;
        delay = 500;
        const body = event.data.slice(1);
        if (event.data[0] === 'r') swap(body, 'push');
        else if (event.data[0] === 'g') {
          handle.close();
          visit(body, true);
        }
      };
      socket.onclose = () => {
        if (done) return;
        if (!opened) {
          done = true;
          if (source === handle) source = events();
          return;
        }
        offline.lost(4000);
        retry = setTimeout(open, delay);
        delay = Math.min(delay * 2, 10000);
      };
    }
    open();
    return handle;
  }

  const timers = new Map();

  function forget() {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  }

  // Shows another page of the application in place of this one.
  function visit(href, push, first) {
    forget();
    leaving();
    pending = pending.then(async () => {
      try {
        const headers = { Accept: 'text/html', 'X-Yarrow-Tab': named() };
        const response = await fetch(href, { credentials: 'same-origin', headers });
        if (!response.ok) throw new Error('not shown');
        const page = new DOMParser().parseFromString(await response.text(), 'text/html');
        const next = page.getElementById('rx-root');
        if (!next) throw new Error('not a page');
        // a guarded page answers with another one
        const at = response.redirected ? new URL(response.url).pathname : href;
        if (push) history.pushState(null, '', at);
        else if (at !== href) history.replaceState(null, '', at);
        shown = location.pathname + location.search;
        document.title = page.title;
        status.textContent = '';
        root.dataset.rxToken = next.dataset.rxToken;
        root.removeAttribute('data-rx-boot');
        if (next.getAttribute('data-rx-tab')) {
          tab = next.getAttribute('data-rx-tab');
          root.setAttribute('data-rx-tab', tab);
        }
        root.toggleAttribute('data-rx-live', next.hasAttribute('data-rx-live'));
        root.toggleAttribute('data-rx-socket', next.hasAttribute('data-rx-socket'));
        root.replaceChildren(...next.childNodes);
        if (next.hasAttribute('data-rx-store')) root.setAttribute('data-rx-store', next.getAttribute('data-rx-store'));
        else root.removeAttribute('data-rx-store');
        departing = false;
        listen();
        recall();
        settled();
        if (push) window.scrollTo(0, 0);
      } catch (_) {
        // loading it again would only bring back the empty page
        if (first) {
          departing = false;
          status.textContent = 'Could not load the page. Reload to try again.';
        } else location.assign(href);
      }
    });
  }

  // Hands the server what this browser kept for the page; the server takes it in once per session.
  function recall() {
    let kept = [];
    try {
      kept = storedFields(root.getAttribute('data-rx-store') || '', window.localStorage, window.sessionStorage);
    } catch (_) {
      return;
    }
    if (kept.length) send('restore', 'restore', '', null, kept);
  }

  listen();
  if (root.dataset.rxDev) {
    watchBuild(root.dataset.rxDev, url => fetch(url, { cache: 'no-store' }), () => location.reload(),
      (next, wait) => setTimeout(next, wait));
  }
  window.addEventListener('popstate', () => {
    if (location.pathname + location.search !== shown) visit(location.pathname + location.search, false);
  });

  // how many events in a row were asked for by the server (`Effect.Run`)
  let chained = 0;
  // elements marked `once` whose event is on its way
  const busy = new Set();
  // when each throttled element last sent
  const last = new WeakMap();
  const env = {
    root,
    get clipboard() { return navigator.clipboard; },
    fail: message => { status.textContent = message; },
    download(path, name) {
      const link = document.createElement('a');
      link.href = path;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
    },
    title: value => { document.title = value; },
    toast(message) {
      const note = document.createElement('div');
      note.className = 'rx-toast';
      note.setAttribute('role', 'status');
      note.textContent = message;
      let box = document.getElementById('rx-toasts');
      if (!box) {
        box = document.createElement('div');
        box.id = 'rx-toasts';
        document.body.appendChild(box);
      }
      box.appendChild(note);
      setTimeout(() => note.remove(), 4000);
    },
    alert: message => window.alert(message),
    run: action => {
      // answers that ask for another event again and again stop here
      if (chained++ < 100) act(action);
    },
    call: (name, value) => window.dispatchEvent(new CustomEvent('yarrow:call', { detail: { name, value } })),
    visit: url => location.assign(url),
    open: url => window.open(url, '_blank', 'noopener,noreferrer')
  };
  window.addEventListener('offline', () => offline.lost(0));
  window.addEventListener('online', () => offline.back());

  // `from` is the page a last event is for; what the server answers to it is not shown
  function send(kind, action, value, form, extra, source_item, from) {
    const held = source_item && source_item.hasAttribute('data-rx-once') ? source_item : null;
    if (held) busy.add(held);
    const waits = held && held.hasAttribute('data-rx-loading') ? held : null;
    // a form with a file chooser goes as multipart, any other one urlencoded
    const files = form && form.querySelector('input[type=file]');
    const fields = files ? new FormData(form) : form ? new URLSearchParams(new FormData(form)) : new URLSearchParams();
    for (const [name, content] of extra || []) fields.set(name, content);
    fields.set('__rx_kind', kind);
    fields.set('__rx_action', action);
    fields.set('__rx_value', value);
    const path = from || location.pathname + location.search;
    const locked = waits ? (waits.nodeName === 'FORM' ? Array.from(waits.querySelectorAll('button')) : [waits]).filter(b => !b.disabled) : [];
    for (const button of locked) {
      button.disabled = true;
      button.classList.add('rx-loading');
    }
    const chosen = files && Array.from(form.querySelectorAll('input[type=file]')).some(input => input.files && input.files.length);
    const release = () => {
      for (const button of locked) {
        button.disabled = false;
        button.classList.remove('rx-loading');
      }
      busy.delete(held);
    };
    pending = pending.then(async () => {
      // the visitor left the page the event came from
      if (!from && path !== location.pathname + location.search) { release(); return; }
      root.setAttribute('aria-busy', 'true');
      status.textContent = '';
      // read now: an answer before this one may have given another
      fields.set('__rx_token', root.dataset.rxToken);
      const headers = tab ? { 'X-Yarrow-Tab': tab } : {};
      try {
        const response = chosen && window.XMLHttpRequest ? await uploaded(path, fields, headers) :
          await fetch(path, { method: 'POST', body: fields, headers, credentials: 'same-origin' });
        offline.back();
        const token = response.headers.get('X-Yarrow-Token');
        if (token) root.dataset.rxToken = token;
        if (!response.ok) {
          status.textContent = response.status === 401 ? 'Session expired. Reload this page.' : await response.text();
          return;
        }
        const store = response.headers.get('X-Yarrow-Store');
        if (store) {
          // a browser that refuses to keep it still shows the answer
          try { keepStore(store, window.localStorage, window.sessionStorage); } catch (_) {}
        }
        if (from) return;
        const next = response.headers.get('X-Yarrow-Location');
        const asked = commands(response.headers.get('X-Yarrow-Do') || '');
        if (!asked.some(one => one.kind === 'run')) chained = 0;
        if (next) {
          visit(next, true);
          pending = pending.then(() => perform(asked, env));
        } else {
          swap(await response.text(), kind);
          perform(asked, env);
        }
      } catch (problem) {
        if (problem && problem.cancelled) status.textContent = 'Upload cancelled.';
        else {
          status.textContent = 'Could not send the event.';
          offline.lost(0);
        }
      } finally {
        root.removeAttribute('aria-busy');
        release();
      }
    });
  }

  // A form with files goes with XMLHttpRequest, which says how much was sent; a bar with a button to give up.
  function uploaded(path, body, headers) {
    return new Promise((done, fail) => {
      const request = new XMLHttpRequest();
      const box = document.createElement('div');
      box.className = 'rx-toast';
      const bar = document.createElement('progress');
      bar.max = 1;
      bar.value = 0;
      bar.setAttribute('aria-label', 'Upload');
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = 'Cancel';
      cancel.addEventListener('click', () => request.abort());
      box.appendChild(bar);
      box.appendChild(cancel);
      document.body.appendChild(box);
      const end = () => box.remove();
      request.upload.addEventListener('progress', event => {
        if (event.lengthComputable) bar.value = event.loaded / event.total;
      });
      request.addEventListener('load', () => {
        end();
        done({
          ok: request.status >= 200 && request.status < 300,
          status: request.status,
          headers: { get: name => request.getResponseHeader(name) },
          text: () => Promise.resolve(request.responseText)
        });
      });
      request.addEventListener('error', () => { end(); fail(new Error('not sent')); });
      request.addEventListener('abort', () => { end(); fail({ cancelled: true }); });
      request.open('POST', path);
      for (const name of Object.keys(headers || {})) request.setRequestHeader(name, headers[name]);
      request.send(body);
    });
  }

  function changed(item) {
    const value = item.type === 'checkbox' ? (item.checked ? 'on' : '') : item.value;
    if (item.dataset.rxChange && !throttled(item, last, Date.now())) send('change', item.dataset.rxChange, value, null);
  }

  root.addEventListener('click', event => {
    if (event.target.closest('[data-rx-prevent]')) event.preventDefault();
    if (event.target.closest('[data-rx-color-toggle]')) toggleColors();
    const href = localTarget(event.target.closest('a[href]'), event);
    if (href) {
      event.preventDefault();
      visit(href, true);
      return;
    }
    const item = event.target.closest('[data-rx-click],[data-rx-stop]');
    if (!item || !item.hasAttribute('data-rx-click')) return;
    if (!mayAct(item, busy, text => window.confirm(text))) { event.preventDefault(); return; }
    if (throttled(item, last, Date.now())) return;
    const extra = item.hasAttribute('data-rx-pointer') ? pointerFields(event, item.getBoundingClientRect()) : null;
    send('click', item.dataset.rxClick, item.dataset.rxValue || '', null, extra, item);
  });
  root.addEventListener('change', event => {
    const item = event.target;
    clearTimeout(timers.get(item));
    timers.delete(item);
    changed(item);
  });
  // scroll does not bubble: it is taken on its way down
  const asking = new Set();
  function sight(box) {
    const row = wantedRow(box);
    if (row === null || asking.has(box)) return;
    asking.add(box);
    send('change', box.getAttribute('data-rx-rows'), String(row), null);
    pending = pending.then(() => {
      asking.delete(box);
      // the visitor may have gone on while the rows came
      if (root.contains(box) && wantedRow(box) !== null && wantedRow(box) !== row) sight(box);
    });
  }
  root.addEventListener('scroll', event => {
    const box = event.target;
    if (box && box.getAttribute && box.getAttribute('data-rx-rows')) sight(box);
  }, true);
  // live fields are checked while the visitor types, once they pause
  root.addEventListener('input', event => {
    const item = event.target;
    if (!item.dataset.rxDebounce) return;
    clearTimeout(timers.get(item));
    timers.set(item, setTimeout(() => {
      timers.delete(item);
      changed(item);
    }, Number(item.dataset.rxDebounce)));
  });
  document.addEventListener('keydown', event => {
    const overlay = root.querySelector('[data-rx-escape]');
    if (event.key === 'Tab' && overlay) {
      const controls = Array.from(overlay.querySelectorAll('a[href],button,input,select,textarea,summary')).filter(c => !c.disabled);
      const target = trapTab(controls, document.activeElement, event.shiftKey);
      if (target) {
        event.preventDefault();
        target.focus();
      }
      return;
    }
    if (event.key === 'Escape' && closeMenus()) return;
    if (shortcutAllowed(event)) {
      const name = keyName(event);
      const owner = Array.from(root.querySelectorAll('[data-rx-hotkey]'))
        .find(item => item.getAttribute('data-rx-hotkey').toLowerCase() === name);
      if (owner) {
        event.preventDefault();
        if (!throttled(owner, last, Date.now())) act(owner.getAttribute('data-rx-hotkey-action'));
        return;
      }
    }
    if (event.key === 'Escape') {
      if (overlay) send('click', overlay.dataset.rxEscape, '', null);
      return;
    }
    const any = anyKeyTarget(event);
    if (any && !throttled(any.item, last, Date.now())) {
      // after the key has done its work, so that the field holds what was typed
      const at = event.target;
      setTimeout(() => send('click', any.action, any.key, null, [['input', at.value === undefined ? '' : at.value]]), 0);
    }
    const hit = keyTarget(event);
    if (!hit) return;
    event.preventDefault();
    clearTimeout(timers.get(hit.item));
    timers.delete(hit.item);
    send('click', hit.action, hit.item.value === undefined ? '' : hit.item.value, null);
  });
  // an input that asks for it tells the server when the visitor leaves it
  root.addEventListener('focusout', event => {
    const item = event.target;
    if (!item || !item.getAttribute || !item.getAttribute('data-rx-on-blur')) return;
    clearTimeout(timers.get(item));
    timers.delete(item);
    send('click', item.getAttribute('data-rx-on-blur'), item.value === undefined ? '' : item.value, null);
  });
  root.addEventListener('submit', event => {
    const form = event.target;
    if (!form.hasAttribute('data-rx-submit')) return;
    event.preventDefault();
    if (!mayAct(form, busy, text => window.confirm(text))) return;
    forget();
    send('submit', form.dataset.rxSubmit, '', form, null, form);
  });
  function closeMenus() {
    let closed = false;
    for (const menu of root.querySelectorAll('.rx-context')) {
      if (menu.hidden) continue;
      menu.hidden = true;
      closed = true;
    }
    return closed;
  }
  document.addEventListener('click', () => closeMenus());
  root.addEventListener('contextmenu', event => {
    const area = event.target.closest('[data-rx-context]');
    const menu = area && area.querySelector('.rx-context');
    if (!menu) return;
    event.preventDefault();
    closeMenus();
    menu.hidden = false;
    menu.style.left = event.clientX + 'px';
    menu.style.top = event.clientY + 'px';
  });

  function toggleColors() {
    const page = document.documentElement;
    const now = page.getAttribute('data-theme') ||
      (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = now === 'dark' ? 'light' : 'dark';
    page.setAttribute('data-theme', next);
    try { window.localStorage.setItem('rx:__theme', next); } catch (_) {}
  }
  try {
    const chosen = window.localStorage.getItem('rx:__theme');
    if (chosen === 'light' || chosen === 'dark') document.documentElement.setAttribute('data-theme', chosen);
  } catch (_) {}

  root.addEventListener('paste', event => {
    const item = event.target.closest && event.target.closest('[data-rx-paste]');
    if (!item || !event.clipboardData) return;
    act(item.getAttribute('data-rx-paste'), event.clipboardData.getData('text').slice(0, 8000));
  });
  root.addEventListener('dragover', event => {
    if (event.target.closest && event.target.closest('[data-rx-drop]')) event.preventDefault();
  });
  root.addEventListener('drop', event => {
    const area = event.target.closest && event.target.closest('[data-rx-drop]');
    const input = area && area.querySelector('input[type=file]');
    if (!input || !event.dataTransfer || !event.dataTransfer.files.length) return;
    event.preventDefault();
    input.files = event.dataTransfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });

  // errors of this script or the page's own go to `App.on_browser_error`, a few for each page load
  if (root.hasAttribute('data-rx-report')) {
    let reports = 0;
    const tell = text => {
      if (reports++ >= 5) return;
      fetch('/_yarrow/error', { method: 'POST', body: String(text).slice(0, 2000), credentials: 'same-origin' }).catch(() => {});
    };
    window.addEventListener('error', event => tell(location.pathname + ' ' + event.message + ' ' + (event.filename || '') + ':' + (event.lineno || 0)));
    window.addEventListener('unhandledrejection', event => tell(location.pathname + ' ' + (event.reason && event.reason.stack || event.reason)));
  }

  if (booting) visit(shown, false, true);
  else {
    recall();
    settled();
  }
})();
