'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const src = fs.readFileSync(path.join(__dirname, '..', 'ui', 'js', 'nav-tree-hscroll.js'), 'utf8')

function makeEl (tag, attrs = {}) {
  const classes = new Set(String(attrs.class || '').split(/\s+/).filter(Boolean))
  const listeners = {}
  const el = {
    tagName: String(tag).toUpperCase(),
    children: [],
    parentNode: null,
    id: attrs.id || '',
    hidden: !!attrs.hidden,
    tabIndex: attrs.tabIndex == null ? 0 : attrs.tabIndex,
    scrollLeft: 0,
    scrollWidth: attrs.scrollWidth || 0,
    clientWidth: attrs.clientWidth || 0,
    offsetHeight: attrs.offsetHeight || 0,
    clientHeight: attrs.clientHeight || 0,
    style: {},
    _attrs: { ...attrs },
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, on) => {
        if (on === undefined) {
          if (classes.has(c)) classes.delete(c)
          else classes.add(c)
        } else if (on) classes.add(c)
        else classes.delete(c)
        el.className = [...classes].join(' ')
      },
      contains: (c) => classes.has(c),
    },
    get className () { return [...classes].join(' ') },
    set className (v) {
      classes.clear()
      String(v || '').split(/\s+/).filter(Boolean).forEach((x) => classes.add(x))
    },
    setAttribute (k, v) {
      el._attrs[k] = String(v)
      if (k === 'hidden') el.hidden = true
      if (k === 'id') el.id = String(v)
    },
    getAttribute (k) { return k in el._attrs ? el._attrs[k] : null },
    removeAttribute (k) {
      delete el._attrs[k]
      if (k === 'hidden') el.hidden = false
    },
    appendChild (c) {
      c.parentNode = el
      el.children.push(c)
      return c
    },
    insertBefore (c, ref) {
      c.parentNode = el
      const i = el.children.indexOf(ref)
      if (i < 0) el.children.push(c)
      else el.children.splice(i, 0, c)
      return c
    },
    removeChild (c) {
      el.children = el.children.filter((x) => x !== c)
      c.parentNode = null
      return c
    },
    querySelector (sel) {
      return el.querySelectorAll(sel)[0] || null
    },
    querySelectorAll (sel) {
      const parts = String(sel).split(',').map((s) => s.trim()).filter(Boolean)
      const out = []
      const walk = (node) => {
        for (const child of node.children) {
          if (parts.some((part) => matches(child, part))) out.push(child)
          walk(child)
        }
      }
      walk(el)
      return out
    },
    addEventListener (type, fn) {
      listeners[type] = listeners[type] || []
      listeners[type].push(fn)
    },
    removeEventListener (type, fn) {
      listeners[type] = (listeners[type] || []).filter((x) => x !== fn)
    },
    dispatch (type, event) {
      for (const fn of listeners[type] || []) fn(event || { type, target: el })
    },
    closest (sel) {
      let n = el
      while (n) {
        if (matches(n, sel)) return n
        n = n.parentNode
      }
      return null
    },
    get nextSibling () {
      if (!el.parentNode) return null
      const i = el.parentNode.children.indexOf(el)
      return el.parentNode.children[i + 1] || null
    },
    get previousSibling () {
      if (!el.parentNode) return null
      const i = el.parentNode.children.indexOf(el)
      return i > 0 ? el.parentNode.children[i - 1] : null
    },
  }
  el.className = attrs.class || ''
  return el
}

function matches (node, sel) {
  if (!node || !sel) return false
  if (sel.startsWith('.')) return node.classList.contains(sel.slice(1))
  if (sel.includes('.')) {
    const [tag, ...cls] = sel.split('.')
    if (tag && node.tagName !== tag.toUpperCase()) return false
    return cls.every((c) => node.classList.contains(c))
  }
  return node.tagName === sel.toUpperCase()
}

test('nav-tree-hscroll.js creates one proxy, syncs scrollLeft, and skips duplicates', () => {
  const panel = makeEl('div', { class: 'nav-panel-menu', 'data-panel': 'menu' })
  const filter = makeEl('div', { class: 'nav-tree-filter' })
  const tree = makeEl('nav', {
    class: 'nav-menu nav-tree-only',
    scrollWidth: 420,
    clientWidth: 280,
    offsetHeight: 400,
    clientHeight: 400,
  })
  panel.appendChild(filter)
  panel.appendChild(tree)

  const container = makeEl('div', { class: 'nav-container' })
  container.appendChild(panel)

  const raf = []
  const ctx = {
    document: {
      readyState: 'complete',
      documentElement: makeEl('html'),
      body: makeEl('body'),
      querySelector (sel) {
        if (sel === '.nav-container [data-panel=menu]') return panel
        if (sel === '.nav-container') return container
        return null
      },
      createElement: (t) => makeEl(t),
      addEventListener () {},
    },
    window: null,
    MutationObserver: function () {
      this.observe = function () {}
      this.disconnect = function () {}
    },
    ResizeObserver: function () {
      this.observe = function () {}
      this.disconnect = function () {}
    },
    requestAnimationFrame (fn) { raf.push(fn); return raf.length },
    setTimeout (fn) { fn(); return 1 },
    addEventListener () {},
  }
  ctx.window = ctx
  ctx.document.defaultView = ctx
  vm.createContext(ctx)
  vm.runInContext(src, ctx)

  const proxies = panel.querySelectorAll('.nav-tree-hscroll')
  assert.equal(proxies.length, 1)
  const proxy = proxies[0]
  assert.equal(proxy.classList.contains('is-active'), true)
  assert.equal(tree.getAttribute('data-snt-hscroll-proxy'), 'on')
  assert.equal(proxy.previousSibling, filter)
  assert.equal(proxy.nextSibling, tree)

  const scroller = proxy.querySelector('.nav-tree-hscroll-scroller')
  const thumb = proxy.querySelector('.nav-tree-hscroll-thumb')
  assert.ok(scroller, 'hidden native scroller exists')
  assert.ok(thumb, 'painted thumb exists')
  assert.equal(thumb.parentNode, proxy, 'thumb is a sibling of the scroller, not inside scrolled content')
  assert.equal(scroller.querySelector('.nav-tree-hscroll-thumb'), null)

  tree.scrollLeft = 60
  tree.dispatch('scroll')
  assert.equal(scroller.scrollLeft, 60)
  assert.equal(proxy.scrollLeft, 0, 'the proxy itself never scrolls')

  scroller.scrollLeft = 25
  scroller.dispatch('scroll')
  assert.equal(tree.scrollLeft, 25)
  assert.equal(proxy.scrollLeft, 0)

  vm.runInContext(src, ctx)
  assert.equal(panel.querySelectorAll('.nav-tree-hscroll').length, 1)
})
