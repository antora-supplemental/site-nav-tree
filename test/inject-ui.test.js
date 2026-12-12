'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { injectSiteNavTreeStyles, injectSiteNavTreeUi, injectSiteNavTreeHscroll } = require('../lib/inject-ui')

function mockCatalog (partials = {}) {
  const files = []
  for (const [stem, body] of Object.entries(partials)) {
    files.push({ stem, contents: Buffer.from(body), type: 'partial' })
  }
  return {
    findByType (type) {
      return type === 'partial' ? files : []
    },
    addFile () {},
  }
}

test('injectSiteNavTreeStyles appends companion stylesheets to head-meta', () => {
  const uiCatalog = mockCatalog({ 'head-meta': '<meta name="viewport" content="width=device-width">\n' })
  const assets = []
  uiCatalog.addFile = (file) => assets.push(file)
  injectSiteNavTreeStyles(uiCatalog, '_', { filter: false })
  const head = uiCatalog.findByType('partial').find((f) => f.stem === 'head-meta').contents.toString('utf8')
  assert.match(head, /site-nav-tree-overview-label\.css/)
  assert.match(head, /site-nav-tree-mobile-drawer\.css/)
  assert.match(head, /site-nav-tree-scroll\.css/)
  assert.equal(assets.filter((f) => f.path.startsWith('css/site-nav-tree')).length, 3)
})

test('injectSiteNavTreeStyles appends framed theme stylesheet when theme is framed', () => {
  const uiCatalog = mockCatalog({ 'head-meta': '<meta name="viewport" content="width=device-width">\n' })
  const assets = []
  uiCatalog.addFile = (file) => assets.push(file)
  injectSiteNavTreeStyles(uiCatalog, '_', { filter: false, theme: 'framed' })
  const head = uiCatalog.findByType('partial').find((f) => f.stem === 'head-meta').contents.toString('utf8')
  assert.match(head, /site-nav-tree-theme-framed\.css/)
  assert.ok(assets.some((f) => f.path === 'css/site-nav-tree-theme-framed.css'))
})

test('injectSiteNavTreeUi skips script tag when hub footer already loads companion', () => {
  const uiCatalog = mockCatalog({
    'footer-content': `<footer></footer>\n<script src="{{{uiRootPath}}}/js/site-nav-tree-current.js?v=0.6.5" defer></script>\n`,
    'footer-scripts': '<script id="site-script" src="{{{uiRootPath}}}/js/site.js"></script>\n',
  })
  injectSiteNavTreeUi(uiCatalog, '_', { filter: false, injectNavMenu: false })
  const footerScripts = uiCatalog.findByType('partial').find((f) => f.stem === 'footer-scripts').contents.toString('utf8')
  const footerContent = uiCatalog.findByType('partial').find((f) => f.stem === 'footer-content').contents.toString('utf8')
  assert.equal((footerScripts.match(/site-nav-tree-current/g) || []).length, 0)
  assert.equal((footerContent.match(/site-nav-tree-current/g) || []).length, 1)
})

test('injectSiteNavTreeHscroll appends the proxy script once', () => {
  const uiCatalog = mockCatalog({
    'footer-scripts': '<script id="site-script" src="{{{uiRootPath}}}/js/site.js"></script>\n',
  })
  const assets = []
  uiCatalog.addFile = (file) => assets.push(file)
  injectSiteNavTreeHscroll(uiCatalog, '_')
  injectSiteNavTreeHscroll(uiCatalog, '_')
  const footerScripts = uiCatalog.findByType('partial').find((f) => f.stem === 'footer-scripts').contents.toString('utf8')
  assert.equal((footerScripts.match(/nav-tree-hscroll\.js/g) || []).length, 1)
  assert.ok(assets.some((f) => f.path === 'js/nav-tree-hscroll.js'))
})

test('injectSiteNavTreeUi also injects the horizontal scroll proxy script', () => {
  const uiCatalog = mockCatalog({
    'footer-scripts': '<script id="site-script" src="{{{uiRootPath}}}/js/site.js"></script>\n',
  })
  injectSiteNavTreeUi(uiCatalog, '_', { filter: false, injectNavMenu: false, injectStyles: false })
  const footerScripts = uiCatalog.findByType('partial').find((f) => f.stem === 'footer-scripts').contents.toString('utf8')
  assert.match(footerScripts, /nav-tree-hscroll\.js\?v=/)
})
