// The keyed diff of src/client.js on a small stand-in for the DOM. Run with `node tests/morph.test.js`.
'use strict';
const assert = require('assert');
const { morph, wantedRow } = require('../src/client.js');

class Node {
  constructor(name, attributes = {}, children = [], text = '') {
    this.nodeType = name === '#text' ? 3 : 1;
    this.nodeName = name;
    this.nodeValue = text;
    this.map = new Map(Object.entries(attributes));
    this.childNodes = [];
    this.parent = null;
    this.moves = 0;
    this.value = attributes.value || '';
    for (const child of children) this.insertBefore(child, null);
  }
  get attributes() { return Array.from(this.map, ([name, value]) => ({ name, value })); }
  get defaultValue() { return this.map.get('value') || ''; }
  getAttribute(name) { return this.map.has(name) ? this.map.get(name) : null; }
  hasAttribute(name) { return this.map.has(name); }
  setAttribute(name, value) { this.map.set(name, value); }
  removeAttribute(name) { this.map.delete(name); }
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() {
    const siblings = this.parent ? this.parent.childNodes : [];
    return siblings[siblings.indexOf(this) + 1] || null;
  }
  removeChild(child) {
    this.childNodes.splice(this.childNodes.indexOf(child), 1);
    child.parent = null;
  }
  insertBefore(child, before) {
    if (child.parent) { child.parent.removeChild(child); child.moves += 1; }
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    this.childNodes.splice(at, 0, child);
    child.parent = this;
  }
}

const text = value => new Node('#text', {}, [], value);
const item = (key, label) => new Node('LI', { 'data-rx-key': key }, [text(label)]);
const list = items => new Node('UL', {}, items);
const labels = node => node.childNodes.map(child => child.firstChild.nodeValue);

{
  const live = list([item('1', 'one'), item('2', 'two'), item('3', 'three')]);
  const [one, two, three] = live.childNodes;
  morph(live, list([item('2', 'TWO'), item('3', 'three')]), 'click', null);
  assert.deepStrictEqual(labels(live), ['TWO', 'three']);
  assert.strictEqual(live.childNodes[0], two, 'a kept item keeps its node');
  assert.strictEqual(two.moves + three.moves, 0, 'removing the first item moves nothing');
  assert.strictEqual(one.parent, null);
}
{
  const live = list([item('1', 'one'), item('2', 'two')]);
  const [one, two] = live.childNodes;
  morph(live, list([item('3', 'new'), item('2', 'two'), item('1', 'one')]), 'push', null);
  assert.deepStrictEqual(labels(live), ['new', 'two', 'one']);
  assert.strictEqual(live.childNodes[1], two);
  assert.strictEqual(live.childNodes[2], one);
}
{
  const input = value => new Node('INPUT', { name: 'q', value });
  const form = child => new Node('FORM', {}, [child]);
  let field = input('');
  field.value = 'half typed';
  morph(form(field), form(input('')), 'push', field);
  assert.strictEqual(field.value, 'half typed', 'a push keeps what is being typed');
  const live = form(field);
  morph(live, form(input('')), 'submit', field);
  assert.strictEqual(field.value, '', 'a submit takes what the server says');
  field.value = 'newer';
  morph(live, form(input('older')), 'change', field);
  assert.strictEqual(field.value, 'newer', 'a change does not undo later typing');
  morph(live, form(input('from the server')), 'push', null);
  assert.strictEqual(field.value, 'from the server');
}
console.log('morph: keyed moves, removals and typed input ok');
{
  const box = checked => {
    const node = new Node('INPUT', checked ? { checked: 'checked' } : {});
    node.type = 'checkbox';
    node.checked = checked;
    return node;
  };
  const wrap = child => new Node('LABEL', {}, [child]);
  const field = box(false);
  const live = wrap(field);
  field.checked = true;
  morph(live, wrap(box(false)), 'push', null);
  assert.strictEqual(field.checked, true, 'a push keeps what the visitor ticked');
  morph(live, wrap(box(false)), 'submit', null);
  assert.strictEqual(field.checked, false, 'a submit takes what the server says');
  morph(live, wrap(box(true)), 'push', null);
  assert.strictEqual(field.checked, true);
}
console.log('morph: checkboxes ok');
{
  const { localTarget } = require('../src/client.js');
  const link = attributes => new Node('A', attributes);
  const click = extra => Object.assign({ button: 0, defaultPrevented: false }, extra);
  assert.strictEqual(localTarget(link({ href: '/totals' }), click()), '/totals');
  assert.strictEqual(localTarget(link({ href: '//elsewhere.example/x' }), click()), null);
  assert.strictEqual(localTarget(link({ href: 'https://elsewhere.example/' }), click()), null);
  assert.strictEqual(localTarget(link({ href: '/a', target: '_blank' }), click()), null);
  assert.strictEqual(localTarget(link({ href: '/a' }), click({ ctrlKey: true })), null);
  assert.strictEqual(localTarget(link({ href: '/a' }), click({ button: 1 })), null);
  assert.strictEqual(localTarget(null, click()), null);
}
console.log('navigation: only plain clicks on local links stay in the page');

{
  let seed = 193;
  const nextInt = max => {
    seed = (seed * 48271) % 2147483647;
    return seed % max;
  };
  const generate = () => Array.from({ length: nextInt(24) }, (_, i) => {
    const key = nextInt(16);
    return key < 12 ? item(String(key), `item ${i} / ${key}`) : new Node('LI', {}, [text(`plain ${i}`)]);
  });
  const snapshot = node => node.childNodes.map(child => [child.getAttribute('data-rx-key'), child.firstChild.nodeValue]);
  for (let i = 0; i < 1024; i++) {
    const live = list(generate());
    const next = list(generate());
    const wanted = snapshot(next);
    morph(live, next, 'push', null);
    assert.deepStrictEqual(snapshot(live), wanted, `case ${i}`);
    assert.strictEqual(new Set(live.childNodes).size, wanted.length);
  }
}
console.log('morph: 1024 seeded sibling trees');
{
  const { keyTarget, trapTab } = require('../src/client.js');
  const field = { closest: selector => (selector === '[data-rx-on-enter]' ? field : null), getAttribute: name => (name === 'data-rx-on-enter' ? 'go' : null) };
  const press = (key, extra = {}) => ({ key, target: field, ...extra });
  assert.strictEqual(keyTarget(press('Enter')).action, 'go');
  assert.strictEqual(keyTarget(press('ArrowUp')), null, 'only the keys the element asked for');
  assert.strictEqual(keyTarget(press('Enter', { isComposing: true })), null, 'not while composing');
  assert.strictEqual(keyTarget(press('Enter', { ctrlKey: true })), null);
  assert.strictEqual(keyTarget(press('Tab')), null);
  const [a, b, c] = ['a', 'b', 'c'];
  assert.strictEqual(trapTab([a, b, c], c, false), a);
  assert.strictEqual(trapTab([a, b, c], a, true), c);
  assert.strictEqual(trapTab([a, b, c], b, false), null);
  assert.strictEqual(trapTab([a, b, c], 'outside', false), a);
  assert.strictEqual(trapTab([], a, false), null);
}
{
  const details = (open, cls) => new Node('DETAILS', Object.assign(cls ? { class: cls } : {}, open ? { open: '' } : {}), [text('x')]);
  const live = details(true);
  morph(new Node('DIV', {}, [live]), new Node('DIV', {}, [details(false)]), 'click', null);
  assert.ok(live.hasAttribute('open'), 'a disclosure the visitor opened stays open');
  const menu = details(true, 'rx-menu');
  morph(new Node('DIV', {}, [menu]), new Node('DIV', {}, [details(false, 'rx-menu')]), 'click', null);
  assert.ok(!menu.hasAttribute('open'), 'a menu closes with the answer');
}
{
  const { storedFields, keepStore } = require('../src/client.js');
  const map = new Map([['rx:theme', 'dark'], ['other', 'x']]);
  const storage = { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) };
  assert.deepStrictEqual(storedFields('theme draft', storage), [['theme', 'dark']], 'only the declared names that are there');
  assert.deepStrictEqual(storedFields('', storage), []);
  keepStore('draft=a%20%26%3Cb%3E%2B&theme=', storage);
  assert.strictEqual(map.get('rx:draft'), 'a &<b>+');
  assert.ok(!map.has('rx:theme'), 'an empty value removes the entry');
  assert.strictEqual(map.get('other'), 'x');
}
console.log('storage: localStorage entries kept and handed back');
{
  const { commands, perform, mayAct } = require('../src/client.js');
  const list = commands('focus=email&copy=a%20%26b&download=%2Fapi%2Fr.csv&as=report.csv&title=Done&scroll=end');
  assert.deepStrictEqual(list, [{ kind: 'focus', value: 'email' }, { kind: 'copy', value: 'a &b' },
    { kind: 'download', value: '/api/r.csv', name: 'report.csv' }, { kind: 'title', value: 'Done' },
    { kind: 'scroll', value: 'end' }]);
  assert.deepStrictEqual(commands(''), []);
  const done = [];
  const item = (attributes) => ({
    getAttribute: name => (name in attributes ? attributes[name] : null),
    focus: () => done.push('focus'),
    scrollIntoView: () => done.push('scroll')
  });
  const items = [item({ name: 'email' }), item({ id: 'end' })];
  const env = {
    root: { querySelectorAll: () => items },
    clipboard: { writeText: text => { done.push('copy ' + text); return Promise.resolve(); } },
    fail: message => done.push(message),
    download: (path, name) => done.push('download ' + path + ' ' + name),
    title: value => done.push('title ' + value)
  };
  perform(list.concat([{ kind: 'download', value: '//other.example/x' }, { kind: 'focus', value: 'gone' }]), env);
  assert.deepStrictEqual(done, ['focus', 'copy a &b', 'download /api/r.csv report.csv', 'title Done', 'scroll']);
  done.length = 0;
  perform([{ kind: 'copy', value: 'x' }], { ...env, clipboard: undefined });
  assert.deepStrictEqual(done, ['Could not copy.']);

  const button = item({ 'data-rx-confirm': 'Delete?' });
  const asked = [];
  assert.strictEqual(mayAct(button, new Set(), text => { asked.push(text); return false; }), false);
  assert.strictEqual(mayAct(button, new Set(), () => true), true);
  assert.strictEqual(mayAct(button, new Set([button]), () => true), false, 'held by `once`');
  assert.strictEqual(mayAct(item({}), new Set(), () => { throw new Error('not asked'); }), true);
  assert.deepStrictEqual(asked, ['Delete?']);
}
console.log('effects: what the server asks of the browser, confirmation and once');
{
  const { notice, perform, commands } = require('../src/client.js');
  const banner = { hidden: true };
  let timer = null;
  const note = notice(banner, run => (timer = run), () => { timer = null; });
  note.lost(4000);
  assert.strictEqual(banner.hidden, true, 'not at once');
  note.back();
  assert.strictEqual(timer, null, 'a connection that comes back says nothing');
  note.lost(4000);
  timer();
  assert.strictEqual(banner.hidden, false);
  note.back();
  assert.strictEqual(banner.hidden, true);
  note.lost(8000);
  note.lost(0);
  assert.strictEqual(banner.hidden, false, 'a failed request does not wait');

  const gone = [];
  perform(commands('visit=https%3A%2F%2Fpay.example%2Fx&open=http%3A%2F%2Fa.example&visit=javascript%3Aalert(1)'),
    { visit: url => gone.push('visit ' + url), open: url => gone.push('open ' + url) });
  assert.deepStrictEqual(gone, ['visit https://pay.example/x', 'open http://a.example']);
  console.log('connection: the banner; effects: other addresses');
}
(async () => {
  const { watchBuild } = require('../src/client.js');
  // the same build, a server that is down, an error page and then another build
  const answers = [() => 'one', () => { throw new Error('down'); }, () => null, () => 'two'];
  const asked = [];
  let reloads = 0;
  let waits = 0;
  const ask = async url => {
    asked.push(url);
    const body = answers.shift()();
    return { ok: body !== null, text: async () => body };
  };
  await new Promise(done => {
    watchBuild('one', ask, () => { reloads++; done(); }, turn => { waits++; setImmediate(turn); });
  });
  assert.deepStrictEqual(asked, Array(4).fill('/_yarrow/dev'));
  assert.strictEqual(waits, 3, 'asks again while nothing changed');
  assert.strictEqual(reloads, 1, 'reloads once, for the other build');
  console.log('dev: the page reloads when another build serves it');
})().catch(problem => { console.error(problem); process.exit(1); });

{
  const { keyName, shortcutAllowed, throttled, pointerFields, lifecycle, commands, perform } = require('../src/client.js');
  const press = (key, more = {}) => Object.assign({ key, target: { nodeName: 'BODY' } }, more);
  assert.strictEqual(keyName(press('K', { ctrlKey: true, shiftKey: true })), 'ctrl+k');
  assert.strictEqual(keyName(press('Enter', { shiftKey: true })), 'shift+enter');
  assert.strictEqual(shortcutAllowed(press('k', { target: { nodeName: 'INPUT' } })), false);
  assert.strictEqual(shortcutAllowed(press('k', { ctrlKey: true, target: { nodeName: 'INPUT' } })), true);
  assert.strictEqual(shortcutAllowed(press('k')), true);
  const slow = new Node('BUTTON', { 'data-rx-throttle': '100' });
  const last = new WeakMap();
  assert.deepStrictEqual([0, 50, 120].map(now => throttled(slow, last, now)), [false, true, false]);
  assert.strictEqual(throttled(new Node('BUTTON'), last, 0), false);
  assert.deepStrictEqual(pointerFields({ clientX: 15.4, clientY: 9, shiftKey: true }, { left: 5, top: 4 }).slice(0, 3),
    [['x', '10'], ['y', '5'], ['shift', '1']]);
  const known = new Map();
  const first = new Node('DIV', { 'data-rx-mount': 'in', 'data-rx-unmount': 'out' });
  assert.deepStrictEqual(lifecycle(known, [first]), ['in']);
  assert.deepStrictEqual(lifecycle(known, [first]), []);
  first.setAttribute('data-rx-mount', 'in2');
  assert.deepStrictEqual(lifecycle(known, [first]), ['out', 'in2']);
  assert.deepStrictEqual(lifecycle(known, []), ['out']);
  const done = [];
  const field = new Node('INPUT', { name: 'q' });
  perform(commands('toast=a&alert=b&set=q&as=new+text&call=c&as=d'), {
    root: { querySelectorAll: () => [field] },
    toast: text => done.push(['toast', text]),
    alert: text => done.push(['alert', text]),
    call: (name, value) => done.push(['call', name, value])
  });
  assert.strictEqual(field.value, 'new text');
  assert.deepStrictEqual(done, [['toast', 'a'], ['alert', 'b'], ['call', 'c', 'd']]);
  console.log('newer events: keys, throttle, pointer, mount and unmount, effects');
}

// a windowed sheet asks for rows only when some in sight were not drawn
{
  const box = (scrollTop, first) => ({
    scrollTop, clientHeight: 360,
    getAttribute: name => ({ 'data-rx-row': '36', 'data-rx-first': String(first), 'data-rx-count': '40', 'data-rx-total': '1000' })[name]
  });
  assert.strictEqual(wantedRow(box(0, 0)), null);
  assert.strictEqual(wantedRow(box(30 * 36, 0)), null);
  assert.strictEqual(wantedRow(box(31 * 36, 0)), 31);
  assert.strictEqual(wantedRow(box(5 * 36, 20)), 5);
  assert.strictEqual(wantedRow(box(999999, 960)), null);
  console.log('windowed sheet: asks for the rows in sight');
}
