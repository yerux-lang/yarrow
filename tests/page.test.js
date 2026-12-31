// The part of src/client.js that only runs in a page, on a stand-in for the browser: what each listener sends.
// Run with `node tests/page.test.js`.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

class Element {
  constructor(name, attributes = {}) {
    this.nodeType = 1;
    this.nodeName = name;
    this.map = new Map(Object.entries(attributes));
    this.children = [];
    this.listeners = {};
    this.style = {};
    this.value = attributes.value || '';
    this.hidden = 'hidden' in attributes;
    this.classList = { add: c => { this.cls = c; }, remove: () => { this.cls = undefined; } };
    this.dataset = {};
    for (const [key, value] of this.map) {
      if (key.startsWith('data-')) this.dataset[key.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = value;
    }
  }
  getAttribute(name) { return this.map.has(name) ? this.map.get(name) : null; }
  hasAttribute(name) { return this.map.has(name); }
  setAttribute(name, value) { this.map.set(name, value); }
  removeAttribute(name) { this.map.delete(name); }
  addEventListener(kind, run) { (this.listeners[kind] = this.listeners[kind] || []).push(run); }
  fire(kind, event) { for (const run of this.listeners[kind] || []) run(event); }
  matches(selector) {
    return selector.split(',').some(one => {
      const attribute = one.match(/^\[([\w-]+)\]$/);
      if (attribute) return this.map.has(attribute[1]);
      if (one.startsWith('.')) return (this.map.get('class') || '') === one.slice(1);
      return one === 'a[href]' && this.nodeName === 'A' && this.map.has('href');
    });
  }
  closest(selector) { return this.matches(selector) ? this : null; }
  querySelectorAll(selector) { return this.children.filter(child => child.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  contains(item) { return this.children.includes(item); }
  appendChild(item) { this.children.push(item); return item; }
  getBoundingClientRect() { return { left: 2, top: 3 }; }
  remove() {}
}

const button = new Element('BUTTON', {
  'data-rx-click': 'go', 'data-rx-pointer': '1', 'data-rx-loading': '1', 'data-rx-once': '1', 'data-rx-mount': 'seen',
  'data-rx-hotkey': 'Ctrl+k', 'data-rx-hotkey-action': 'short', 'data-rx-paste': 'pasted'
});
const ticker = new Element('DIV', { 'data-rx-every': '10', 'data-rx-every-action': 'tick' });
const menu = new Element('DIV', { class: 'rx-context', hidden: 'hidden' });
const area = new Element('DIV', { 'data-rx-context': '1' });
area.children.push(menu);
const root = new Element('MAIN', { 'data-rx-token': 't', 'data-rx-report': '' });
root.children.push(button, ticker, area, menu);
const body = new Element('BODY');
const page = new Element('HTML');
const stored = new Map();
const sent = [];
const timers = [];
const document = new Element('#document');
Object.assign(document, {
  documentElement: page,
  body,
  getElementById: id => (id === 'rx-root' ? root : id === 'rx-status' ? new Element('P') : null),
  createElement: name => {
    const made = new Element(name.toUpperCase());
    if (name === 'template') made.content = { childNodes: [] };
    return made;
  }
});
// the answer changes nothing, so the fake tree has nothing to be morphed into
root.firstChild = null;
root.insertBefore = () => {};
const window = new Element('#window');
window.localStorage = { getItem: key => (stored.has(key) ? stored.get(key) : null), setItem: (k, v) => stored.set(k, v) };
const context = {
  document, window, console, URLSearchParams, WeakMap, Map, Set, Promise, Array, Math, Number, String, Date, Object,
  location: { pathname: '/', search: '' },
  history: {},
  navigator: {},
  fetch: (url, options) => {
    sent.push({ url, body: options && options.body });
    return Promise.resolve({ ok: false, status: 422, headers: { get: () => null }, text: () => Promise.resolve('no') });
  },
  setTimeout: () => 0,
  clearTimeout: () => {},
  setInterval: (run, pause) => { timers.push({ run, pause }); return timers.length; },
  clearInterval: () => {}
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/client.js'), 'utf8'), context);

const settle = () => new Promise(done => setImmediate(done));
const actions = () => sent.filter(s => s.url === '/').map(s => s.body.get('__rx_action') + ':' + s.body.get('__rx_value'));
const event = (target, more = {}) => Object.assign({ target, button: 0, preventDefault() { this.defaultPrevented = true; } }, more);

(async () => {
  await settle();
  assert.deepStrictEqual(actions(), ['seen:'], 'mount is sent when the page is shown');
  assert.strictEqual(timers[0].pause, 500, 'a timer is never faster than twice a second');
  timers[0].run();
  await settle();
  assert.deepStrictEqual(actions().slice(1), ['tick:']);

  root.fire('click', event(button, { clientX: 12, clientY: 13, ctrlKey: true }));
  assert.strictEqual(button.disabled, true, 'a loading button is disabled while on its way');
  root.fire('click', event(button, { clientX: 12, clientY: 13 }));
  await settle();
  assert.strictEqual(button.disabled, false);
  const click = sent.filter(s => s.url === '/' && s.body.get('__rx_action') === 'go');
  assert.strictEqual(click.length, 1, 'the second click is ignored');
  assert.deepStrictEqual(['x', 'y', 'ctrl', 'shift'].map(n => click[0].body.get(n)), ['10', '10', '1', '']);

  document.fire('keydown', event(root, { key: 'k', ctrlKey: true }));
  root.fire('paste', event(button, { clipboardData: { getData: () => 'hello' } }));
  await settle();
  assert.deepStrictEqual(actions().slice(-2), ['short:', 'pasted:hello']);

  root.fire('contextmenu', event(area, { clientX: 40, clientY: 50 }));
  assert.strictEqual(menu.hidden, false);
  assert.strictEqual(menu.style.left, '40px');
  document.fire('keydown', event(root, { key: 'Escape' }));
  assert.strictEqual(menu.hidden, true);

  const toggle = new Element('BUTTON', { 'data-rx-color-toggle': '1' });
  root.fire('click', event(toggle));
  assert.strictEqual(page.getAttribute('data-theme'), 'dark');
  assert.strictEqual(stored.get('rx:__theme'), 'dark');

  window.fire('error', { message: 'boom', filename: 'a.js', lineno: 3 });
  assert.strictEqual(sent[sent.length - 1].url, '/_yarrow/error');
  assert.strictEqual(sent[sent.length - 1].body, '/ boom a.js:3');
  console.log('page: mount, timers, loading, pointer, shortcuts, paste, context menu, colours, error reports');
})().catch(problem => { console.error(problem); process.exit(1); });

// every key, and the storage of the tab
{
  const { anyKeyTarget, storedFields, keepStore } = require('../src/client.js');
  const assert = require('assert');
  const item = { getAttribute: () => 'key' };
  const at = { closest: () => item };
  assert.strictEqual(anyKeyTarget({ key: 'a', target: at }).key, 'a');
  assert.strictEqual(anyKeyTarget({ key: 's', ctrlKey: true, target: at }).key, 'ctrl+s');
  assert.strictEqual(anyKeyTarget({ key: 'Shift', target: at }), null);
  assert.strictEqual(anyKeyTarget({ key: 'a', isComposing: true, target: at }), null);
  const store = values => ({ getItem: k => (k in values ? values[k] : null), setItem: (k, v) => { values[k] = v; }, removeItem: k => { delete values[k]; }, values });
  const local = store({ 'rx:theme': 'dark' });
  const tab = store({ 'rx:draft': 'x' });
  assert.deepStrictEqual(storedFields('theme ~draft', local, tab), [['theme', 'dark'], ['draft', 'x']]);
  keepStore('~draft=&~step=2&theme=light', local, tab);
  assert.deepStrictEqual(tab.values, { 'rx:step': '2' });
  assert.deepStrictEqual(local.values, { 'rx:theme': 'light' });
  console.log('page: every key and the storage of the tab');
}

// the tab under `App.state_per_tab`
{
  const { takeTab, keepTab, streamAddress } = require('../src/client.js');
  const assert = require('assert');
  const values = {};
  const storage = { getItem: k => (k in values ? values[k] : null), setItem: (k, v) => { values[k] = v; }, removeItem: k => { delete values[k]; } };
  keepTab(storage, 'abc');
  assert.strictEqual(takeTab(storage), 'abc');
  // a page that holds it leaves nothing for a duplicate of its tab
  assert.strictEqual(takeTab(storage), '');
  keepTab(storage, '');
  assert.deepStrictEqual(values, {});
  const refused = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
  assert.strictEqual(takeTab(refused), '');
  keepTab(refused, 'abc');
  assert.strictEqual(streamAddress('/a', ''), '/a');
  assert.strictEqual(streamAddress('/a', 'ff01'), '/a?_rx_tab=ff01');
  console.log('page: the identifier of the tab');
}
