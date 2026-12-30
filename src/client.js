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

  // Where Tab goes inside an overlay: the first or last control wraps around. Returns the element to focus, or null.
  function trapTab(controls, active, backwards) {
    if (controls.length === 0) return null;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (backwards && (active === first || !controls.includes(active))) return last;
    if (!backwards && (active === last || !controls.includes(active))) return first;
    return null;
  }

  // The `localStorage` entries of `names` (the page's `data-rx-store`) that are there, as [name, value].
  function storedFields(names, storage) {
    return names.split(' ').filter(name => name !== '')
      .map(name => [name, storage.getItem('rx:' + name)]).filter(pair => pair[1] !== null);
  }

  // Writes what the server sent back (`X-Yarrow-Store`); an empty value removes the entry.
  function keepStore(header, storage) {
    for (const [name, value] of new URLSearchParams(header)) {
      if (value === '') storage.removeItem('rx:' + name);
      else storage.setItem('rx:' + name, value);
    }
  }

  // The `X-Yarrow-Do` header as a list of {kind, value}; a download carries the name to save it under.
  function commands(header) {
    const list = [];
    for (const [kind, value] of new URLSearchParams(header)) {
      if (kind === 'as') {
        const last = list[list.length - 1];
        if (last && last.kind === 'download') last.name = value;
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

  if (typeof document === 'undefined') {
    module.exports = { notice, morph, localTarget, keyTarget, trapTab, storedFields, keepStore, commands, perform, mayAct, watchBuild };
    return;
  }

  const root = document.getElementById('rx-root');
  const status = document.getElementById('rx-status');
  const offline = notice(document.getElementById('rx-offline'), (run, wait) => setTimeout(run, wait), clearTimeout);
  let pending = Promise.resolve();

  function swap(html, mode) {
    const template = document.createElement('template');
    template.innerHTML = html;
    morph(root, template.content, mode, document.activeElement);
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
    const stream = new EventSource(location.pathname);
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
    const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + location.pathname;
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
  function visit(href, push) {
    forget();
    pending = pending.then(async () => {
      try {
        const response = await fetch(href, { credentials: 'same-origin', headers: { Accept: 'text/html' } });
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
        root.toggleAttribute('data-rx-live', next.hasAttribute('data-rx-live'));
        root.toggleAttribute('data-rx-socket', next.hasAttribute('data-rx-socket'));
        root.replaceChildren(...next.childNodes);
        if (next.hasAttribute('data-rx-store')) root.setAttribute('data-rx-store', next.getAttribute('data-rx-store'));
        else root.removeAttribute('data-rx-store');
        listen();
        recall();
        if (push) window.scrollTo(0, 0);
      } catch (_) {
        location.assign(href);
      }
    });
  }

  // Hands the server what this browser kept for the page; the server takes it in once per session.
  function recall() {
    let kept = [];
    try {
      kept = storedFields(root.getAttribute('data-rx-store') || '', window.localStorage);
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

  // elements marked `once` whose event is on its way
  const busy = new Set();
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
    visit: url => location.assign(url),
    open: url => window.open(url, '_blank', 'noopener,noreferrer')
  };
  window.addEventListener('offline', () => offline.lost(0));
  window.addEventListener('online', () => offline.back());

  function send(kind, action, value, form, extra, source_item) {
    const held = source_item && source_item.hasAttribute('data-rx-once') ? source_item : null;
    if (held) busy.add(held);
    // a form with a file chooser goes as multipart, any other one urlencoded
    const files = form && form.querySelector('input[type=file]');
    const fields = files ? new FormData(form) : form ? new URLSearchParams(new FormData(form)) : new URLSearchParams();
    for (const [name, content] of extra || []) fields.set(name, content);
    fields.set('__rx_kind', kind);
    fields.set('__rx_action', action);
    fields.set('__rx_value', value);
    fields.set('__rx_token', root.dataset.rxToken);
    const path = location.pathname + location.search;
    pending = pending.then(async () => {
      // the visitor left the page the event came from
      if (path !== location.pathname + location.search) { busy.delete(held); return; }
      root.setAttribute('aria-busy', 'true');
      status.textContent = '';
      try {
        const response = await fetch(path, { method: 'POST', body: fields, credentials: 'same-origin' });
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
          try { keepStore(store, window.localStorage); } catch (_) {}
        }
        const next = response.headers.get('X-Yarrow-Location');
        const asked = commands(response.headers.get('X-Yarrow-Do') || '');
        if (next) {
          visit(next, true);
          pending = pending.then(() => perform(asked, env));
        } else {
          swap(await response.text(), kind);
          perform(asked, env);
        }
      } catch (_) {
        status.textContent = 'Could not send the event.';
        offline.lost(0);
      } finally {
        root.removeAttribute('aria-busy');
        busy.delete(held);
      }
    });
  }

  function changed(item) {
    const value = item.type === 'checkbox' ? (item.checked ? 'on' : '') : item.value;
    if (item.dataset.rxChange) send('change', item.dataset.rxChange, value, null);
  }

  root.addEventListener('click', event => {
    const href = localTarget(event.target.closest('a[href]'), event);
    if (href) {
      event.preventDefault();
      visit(href, true);
      return;
    }
    const item = event.target.closest('[data-rx-click]');
    if (!item) return;
    if (!mayAct(item, busy, text => window.confirm(text))) { event.preventDefault(); return; }
    send('click', item.dataset.rxClick, item.dataset.rxValue, null, null, item);
  });
  root.addEventListener('change', event => {
    const item = event.target;
    clearTimeout(timers.get(item));
    timers.delete(item);
    changed(item);
  });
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
    if (event.key === 'Escape') {
      if (overlay) send('click', overlay.dataset.rxEscape, '', null);
      return;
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
  recall();
})();
