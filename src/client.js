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
    const typedInto = !toggle && (live.nodeName === 'INPUT' || live.nodeName === 'TEXTAREA');
    const before = typedInto ? live.defaultValue : null;
    const wasChecked = toggle && live.hasAttribute('checked');
    for (const attribute of Array.from(live.attributes)) {
      if (!next.hasAttribute(attribute.name)) live.removeAttribute(attribute.name);
    }
    for (const attribute of Array.from(next.attributes)) {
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

  if (typeof document === 'undefined') {
    module.exports = { morph };
    return;
  }

  const root = document.getElementById('rx-root');
  const status = document.getElementById('rx-status');
  let pending = Promise.resolve();

  function swap(html, mode) {
    const template = document.createElement('template');
    template.innerHTML = html;
    morph(root, template.content, mode, document.activeElement);
  }

  if (root.hasAttribute('data-rx-live')) {
    const source = new EventSource(location.pathname);
    source.addEventListener('render', event => swap(event.data, 'push'));
  }

  function send(kind, action, value, form) {
    const fields = form ? new URLSearchParams(new FormData(form)) : new URLSearchParams();
    fields.set('__rx_kind', kind);
    fields.set('__rx_action', action);
    fields.set('__rx_value', value);
    fields.set('__rx_token', root.dataset.rxToken);
    pending = pending.then(async () => {
      root.setAttribute('aria-busy', 'true');
      status.textContent = '';
      try {
        const response = await fetch(location.pathname + location.search, { method: 'POST', body: fields, credentials: 'same-origin' });
        if (!response.ok) {
          status.textContent = response.status === 401 ? 'Session expired. Reload this page.' : await response.text();
          return;
        }
        swap(await response.text(), kind);
      } catch (_) {
        status.textContent = 'Could not send the event.';
      } finally {
        root.removeAttribute('aria-busy');
      }
    });
  }

  root.addEventListener('click', event => {
    const item = event.target.closest('[data-rx-click]');
    if (item) send('click', item.dataset.rxClick, item.dataset.rxValue, null);
  });
  root.addEventListener('change', event => {
    const item = event.target;
    const value = item.type === 'checkbox' ? (item.checked ? 'on' : '') : item.value;
    if (item.dataset.rxChange) send('change', item.dataset.rxChange, value, null);
  });
  root.addEventListener('submit', event => {
    const form = event.target;
    if (!form.hasAttribute('data-rx-submit')) return;
    event.preventDefault();
    send('submit', form.dataset.rxSubmit, '', form);
  });
})();
