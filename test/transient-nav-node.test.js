'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const SRC = fs.readFileSync(path.join(__dirname, '..', 'ui', 'js', 'site-nav-tree-current.js'), 'utf8')

class El {
  constructor (tagName, { cls = [], attrs = {}, text = '' } = {}) {
    this.tagName = tagName
    this.children = []
    this.parentNode = null
    this._attrs = { ...attrs }
    this._text = text
    this._classes = new Set(cls)
    const self = this
    this.classList = {
      add: (...c) => c.forEach((x) => self._classes.add(x)),
      remove: (...c) => c.forEach((x) => self._classes.delete(x)),
      contains: (c) => self._classes.has(c),
      toggle: (c, force) => {
        if (force === true) { self._classes.add(c); return true }
        if (force === false) { self._classes.delete(c); return false }
        return self._classes.has(c) ? (self._classes.delete(c), false) : (self._classes.add(c), true)
      },
    }
  }

  get className () {
    return [...this._classes].join(' ')
  }

  set className (v) {
    this._classes = new Set(String(v || '').split(/\s+/).filter(Boolean))
  }

  append (...kids) {
    kids.forEach((k) => this.appendChild(k))
    return this
  }

  appendChild (k) {
    k.parentNode = this
    this.children.push(k)
    return k
  }

  removeChild (k) {
    const i = this.children.indexOf(k)
    if (i >= 0) {
      this.children.splice(i, 1)
      k.parentNode = null
    }
    return k
  }

  get textContent () {
    return this._text + this.children.map((c) => c.textContent).join('')
  }

  set textContent (v) {
    this._text = String(v == null ? '' : v)
    this.children = []
  }

  get parentElement () {
    return this.parentNode
  }

  getAttribute (n) {
    return n in this._attrs ? this._attrs[n] : null
  }

  setAttribute (n, v) {
    this._attrs[n] = String(v)
  }

  removeAttribute (n) {
    delete this._attrs[n]
  }

  contains (el) {
    for (let n = el; n; n = n.parentNode) if (n === this) return true
    return false
  }

  closest (sel) {
    const parts = sel.split(',').map((s) => s.trim())
    for (let n = this; n; n = n.parentNode) {
      if (parts.some((p) => matches(n, p))) return n
    }
    return null
  }

  addEventListener () {}

  querySelectorAll (sel) {
    const direct = /^:scope\s*>\s*/.test(sel)
    const parts = sel.replace(/^:scope\s*>\s*/, '').split(',').map((s) => s.trim())
    const out = []
    const walk = (n) => {
      n.children.forEach((c) => {
        if (parts.some((p) => matchesChain(c, p))) out.push(c)
        if (!direct) walk(c)
      })
    }
    walk(this)
    return out
  }

  querySelector (sel) {
    return this.querySelectorAll(sel)[0] || null
  }
}

function matchesChain (el, sel) {
  const segs = sel.split(/\s*>\s*/).map((s) => s.trim()).filter(Boolean)
  if (!segs.length) return false
  let cur = el
  for (let i = segs.length - 1; i >= 0; i--) {
    if (!cur || !matches(cur, segs[i])) return false
    cur = cur.parentNode
  }
  return true
}

function matches (el, sel) {
  let s = sel
  const notRe = /:not\(([^)]+)\)/g
  const nots = []
  s = s.replace(notRe, (_, inner) => {
    nots.push(inner)
    return ''
  })
  for (const neg of nots) {
    if (matches(el, neg)) return false
  }
  const m = /^([a-z0-9]*)((?:\.[\w-]+)*)((?:\[[^\]]+\])*)$/i.exec(s)
  if (!m) return false
  if (m[1] && el.tagName !== m[1].toUpperCase()) return false
  if (m[2]) {
    const clsOk = m[2].split('.').filter(Boolean).every((c) => el.classList.contains(c))
    if (!clsOk) return false
  }
  if (m[3]) {
    for (const am of m[3].matchAll(/\[([\w-]+)(?:=['"]?([^'"\]]*)['"]?)?\]/g)) {
      const val = el.getAttribute(am[1])
      if (am[2] !== undefined ? val !== am[2] : val == null) return false
    }
  }
  return true
}

function item ({ label, href, kids = [], depth = 0, cls = [] }) {
  const li = new El('LI', { cls: ['nav-item', ...cls] })
  li.setAttribute('data-depth', String(depth))
  if (kids.length) li.append(new El('BUTTON', { cls: ['nav-item-toggle'] }))
  if (href) {
    const a = new El('A', { cls: ['nav-link'], attrs: { href } })
    a.append(new El('SPAN', { cls: ['nav-text'], text: label }))
    li.append(a)
  } else {
    li.append(new El('SPAN', { cls: ['nav-text'], text: label }))
  }
  if (kids.length) li.append(new El('UL', { cls: ['nav-list'] }).append(...kids))
  return li
}

function createBus () {
  const eventMap = Object.create(null)
  const stateMap = Object.create(null)
  const values = Object.create(null)
  return {
    events: {
      on (name, fn) { ;(eventMap[name] || (eventMap[name] = [])).push(fn); return () => {} },
      emit (name, detail) { for (const fn of (eventMap[name] || []).slice()) fn(detail) },
    },
    state: {
      get (k) { return values[k] },
      set (k, v) {
        const prev = values[k]
        if (Object.is(prev, v) && k in values) return
        values[k] = v
        for (const fn of (stateMap[k] || []).slice()) fn(v, prev)
      },
      watch (k, fn) {
        ;(stateMap[k] || (stateMap[k] = [])).push(fn)
        if (k in values) fn(values[k], undefined)
        return () => {}
      },
    },
  }
}

function boot ({ pathname = '/home/glossary/', preSetTransient = null } = {}) {
  const letterE = item({ label: 'E', href: '/home/glossary/letters/e/', depth: 2 })
  const glossary = item({ label: 'Glossary', href: '/home/glossary/', kids: [letterE], depth: 1 })
  const nomenclature = item({ label: 'Nomenclature', href: '/home/nomenclature/', depth: 1 })
  const homeRoot = item({ label: 'Home', href: '/home/', kids: [nomenclature, glossary], depth: 0 })

  const navMenu = new El('NAV', { cls: ['nav-menu'] }).append(new El('UL', { cls: ['nav-list'] }).append(homeRoot))
  const panel = new El('DIV', { cls: ['nav-panel-menu'], attrs: { 'data-panel': 'menu' } }).append(navMenu)
  const navContainer = new El('DIV', { cls: ['nav-container'] }).append(panel)

  const storage = Object.create(null)
  const bus = createBus()
  if (preSetTransient) bus.state.set('nav.transient', preSetTransient)

  const document = {
    readyState: 'complete',
    documentElement: new El('HTML'),
    createElement: (tag) => new El(tag.toUpperCase()),
    querySelector (sel) {
      if (sel === '.nav-container [data-panel=menu]') return panel
      return null
    },
    querySelectorAll () { return [] },
    addEventListener () {},
  }
  const ctx = {
    document,
    URL,
    UiBus: bus,
    console: { warn () {}, log () {} },
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (fn) => fn(),
    sessionStorage: {
      getItem: (k) => (k in storage ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v) },
    },
    location: { href: 'http://hub.test' + pathname, pathname, origin: 'http://hub.test' },
    addEventListener () {},
  }
  ctx.window = ctx
  vm.createContext(ctx)
  vm.runInContext(SRC, ctx)
  return { ctx, bus, panel, homeRoot, glossary, letterE, nomenclature, storage }
}

test('nav:route with transientNode injects temporary term under parent letter without persisting letter expansion', () => {
  const s = boot()
  s.bus.events.emit('nav:route', {
    url: '/home/glossary/entity/',
    transientNode: {
      parentUrl: '/home/glossary/letters/e/',
      url: '/home/glossary/entity/',
      label: 'entity',
    },
  })

  const transientLi = s.letterE.querySelector('li.nav-item[data-snt-transient="1"]')
  assert.ok(transientLi, 'transient term li should be appended under E')
  assert.equal(transientLi.getAttribute('data-depth'), '3')
  assert.equal(transientLi.querySelector('a.nav-link').textContent, 'entity')
  assert.ok(transientLi.classList.contains('is-current-page'))
  assert.ok(s.letterE.classList.contains('is-active'))
  assert.ok(s.letterE.classList.contains('is-current-path'))
  assert.ok(s.glossary.classList.contains('is-active'))
  assert.ok(s.glossary.classList.contains('is-current-path'))
  assert.ok(s.homeRoot.classList.contains('is-active'))

  const expanded = JSON.parse(s.storage['site-nav-tree:expanded-v3'] || '[]')
  assert.ok(!expanded.some((k) => k.includes('/home/glossary/letters/e/')), 'transient letter must not persist in expanded storage')
})

test('leaving transient term via nav:route or nav:loaded removes transient li and temporary ul', () => {
  const s = boot()
  s.bus.events.emit('nav:route', {
    url: '/home/glossary/entity/',
    transientNode: {
      parentUrl: '/home/glossary/letters/e/',
      url: '/home/glossary/entity/',
      label: 'entity',
    },
  })
  assert.ok(s.letterE.querySelector('ul[data-snt-transient-list="1"]'))

  s.bus.events.emit('nav:route', {
    url: '/home/glossary/letters/e/',
    transientNode: null,
  })
  assert.equal(s.letterE.querySelector('li.nav-item[data-snt-transient="1"]'), null)
  assert.equal(s.letterE.querySelector('ul[data-snt-transient-list="1"]'), null)
  assert.ok(s.letterE.classList.contains('is-current-page'))

  // Re-insert then leave via SoftNav nav:loaded to another page
  s.bus.events.emit('nav:route', {
    url: '/home/glossary/entity/',
    transientNode: {
      parentUrl: '/home/glossary/letters/e/',
      url: '/home/glossary/entity/',
      label: 'entity',
    },
  })
  s.bus.events.emit('nav:loaded', { url: '/home/nomenclature/' })
  assert.equal(s.panel.querySelector('li.nav-item[data-snt-transient="1"]'), null)
  assert.ok(s.nomenclature.classList.contains('is-current-page'))
})

test('late-loading site-nav-tree replays pre-set UiBus state nav.transient', () => {
  const s = boot({
    pathname: '/home/glossary/entity/',
    preSetTransient: {
      parentUrl: '/home/glossary/letters/e/',
      url: '/home/glossary/entity/',
      label: 'entity',
    },
  })
  const transientLi = s.letterE.querySelector('li.nav-item[data-snt-transient="1"]')
  assert.ok(transientLi)
  assert.ok(transientLi.classList.contains('is-current-page'))
})
