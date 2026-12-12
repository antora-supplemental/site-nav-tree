/**
 * Top proxy horizontal scrollbar for the site nav tree.
 * The proxy is a fixed outer element (never scrolled). A hidden native
 * scroller inside it carries wheel/touch/keyboard scrolling, while the
 * painted track and thumb are siblings of that scroller, so the thumb stays
 * in place relative to the nav panel and only its offset changes.
 * Sits under the filter (or above the tree when there is no filter) so the
 * bar stays on screen while the tree scrolls vertically. Syncs both ways
 * with nav.nav-menu scrollLeft. Rebinds after SoftNav / UiBus nav swaps.
 */
;(function () {
  'use strict'

  var PANEL = '.nav-container [data-panel=menu]'
  var PROXY_CLASS = 'nav-tree-hscroll'
  var SCROLLER_CLASS = 'nav-tree-hscroll-scroller'
  var SPACER_CLASS = 'nav-tree-hscroll-spacer'
  var TRACK_CLASS = 'nav-tree-hscroll-track'
  var THUMB_CLASS = 'nav-tree-hscroll-thumb'
  var ACTIVE_CLASS = 'is-active'
  var TREE_ID = 'snt-nav-tree'
  var STEP = 40
  var syncing = false
  var scheduled = 0
  var treeObserver = null
  var panelObserver = null
  var resizeObserver = null
  var boundTree = null
  var boundProxy = null
  var boundScroller = null

  function panelEl () {
    return document.querySelector(PANEL)
  }

  function treeEl (panel) {
    if (!panel) return null
    return panel.querySelector('nav.nav-menu.nav-tree-only, nav.nav-menu.valentus-nav-tree-only, nav.nav-menu')
  }

  function filterEl (panel) {
    return panel ? panel.querySelector('.nav-tree-filter') : null
  }

  function proxiesIn (panel) {
    return panel ? [].slice.call(panel.querySelectorAll('.' + PROXY_CLASS)) : []
  }

  function ensureTreeId (tree) {
    if (!tree.id) tree.id = TREE_ID
    return tree.id
  }

  function makeProxy () {
    var proxy = document.createElement('div')
    proxy.className = PROXY_CLASS
    proxy.setAttribute('role', 'scrollbar')
    proxy.setAttribute('aria-orientation', 'horizontal')
    proxy.setAttribute('aria-label', 'Scroll navigation horizontally')
    proxy.tabIndex = -1
    var scroller = document.createElement('div')
    scroller.className = SCROLLER_CLASS
    scroller.setAttribute('aria-hidden', 'true')
    var spacer = document.createElement('div')
    spacer.className = SPACER_CLASS
    spacer.setAttribute('aria-hidden', 'true')
    scroller.appendChild(spacer)
    proxy.appendChild(scroller)
    var track = document.createElement('div')
    track.className = TRACK_CLASS
    track.setAttribute('aria-hidden', 'true')
    proxy.appendChild(track)
    var thumb = document.createElement('div')
    thumb.className = THUMB_CLASS
    thumb.setAttribute('aria-hidden', 'true')
    proxy.appendChild(thumb)
    return proxy
  }

  function placeProxy (panel, proxy) {
    var filter = filterEl(panel)
    var tree = treeEl(panel)
    if (filter && filter.parentNode === panel) {
      if (proxy.previousSibling !== filter) panel.insertBefore(proxy, filter.nextSibling)
      return
    }
    if (tree && tree.parentNode === panel) {
      if (proxy.nextSibling !== tree) panel.insertBefore(proxy, tree)
      return
    }
    if (proxy.parentNode !== panel) panel.appendChild(proxy)
  }

  function ensureProxy (panel) {
    if (!panel) return null
    var list = proxiesIn(panel)
    var proxy = list[0] || null
    for (var i = 1; i < list.length; i++) {
      if (list[i].parentNode) list[i].parentNode.removeChild(list[i])
    }
    if (!proxy) proxy = makeProxy()
    if (!proxy.querySelector('.' + SCROLLER_CLASS)) {
      var scroller = document.createElement('div')
      scroller.className = SCROLLER_CLASS
      scroller.setAttribute('aria-hidden', 'true')
      proxy.insertBefore(scroller, proxy.firstChild || null)
    }
    if (!proxy.querySelector('.' + SPACER_CLASS)) {
      var spacer = document.createElement('div')
      spacer.className = SPACER_CLASS
      spacer.setAttribute('aria-hidden', 'true')
      proxy.querySelector('.' + SCROLLER_CLASS).appendChild(spacer)
    }
    if (!proxy.querySelector('.' + TRACK_CLASS)) {
      var track = document.createElement('div')
      track.className = TRACK_CLASS
      track.setAttribute('aria-hidden', 'true')
      proxy.appendChild(track)
    }
    if (!proxy.querySelector('.' + THUMB_CLASS)) {
      var thumb = document.createElement('div')
      thumb.className = THUMB_CLASS
      thumb.setAttribute('aria-hidden', 'true')
      proxy.appendChild(thumb)
    }
    placeProxy(panel, proxy)
    return proxy
  }

  function scrollerEl (proxy) {
    return proxy ? proxy.querySelector('.' + SCROLLER_CLASS) : null
  }

  function spacerEl (proxy) {
    return proxy ? proxy.querySelector('.' + SPACER_CLASS) : null
  }

  function thumbEl (proxy) {
    return proxy ? proxy.querySelector('.' + THUMB_CLASS) : null
  }

  function paintThumb (proxy, tree) {
    var thumb = thumbEl(proxy)
    if (!thumb || !proxy || !tree) return
    var trackW = Math.max(0, proxy.clientWidth - 12)
    var max = maxScroll(tree)
    var ratio = tree.scrollWidth > 0 ? tree.clientWidth / tree.scrollWidth : 1
    var thumbW = Math.max(24, Math.round(trackW * ratio))
    if (thumbW > trackW) thumbW = trackW
    var travel = Math.max(0, trackW - thumbW)
    var x = max > 0 ? Math.round((tree.scrollLeft / max) * travel) : 0
    thumb.style.width = thumbW + 'px'
    thumb.style.transform = 'translateX(' + x + 'px)'
  }

  function maxScroll (el) {
    if (!el) return 0
    return Math.max(0, (el.scrollWidth || 0) - (el.clientWidth || 0))
  }

  function setAria (proxy, tree) {
    if (!proxy || !tree) return
    var max = maxScroll(tree)
    var now = Math.round(tree.scrollLeft || 0)
    proxy.setAttribute('aria-controls', ensureTreeId(tree))
    proxy.setAttribute('aria-valuemin', '0')
    proxy.setAttribute('aria-valuemax', String(Math.round(max)))
    proxy.setAttribute('aria-valuenow', String(Math.min(Math.round(max), Math.max(0, now))))
  }

  function hideNativeBar (tree, on) {
    if (!tree) return
    if (on) tree.setAttribute('data-snt-hscroll-proxy', 'on')
    else tree.removeAttribute('data-snt-hscroll-proxy')
    var hbar = Math.max(0, (tree.offsetHeight || 0) - (tree.clientHeight || 0))
    if (on && hbar > 0) tree.style.marginBottom = '-' + hbar + 'px'
    else tree.style.marginBottom = ''
  }

  function syncFromTree () {
    var panel = panelEl()
    var tree = treeEl(panel)
    var proxy = boundProxy || (panel && panel.querySelector('.' + PROXY_CLASS))
    var scroller = scrollerEl(proxy)
    if (!tree || !proxy || !scroller || syncing) return
    syncing = true
    scroller.scrollLeft = tree.scrollLeft
    syncing = false
    setAria(proxy, tree)
    paintThumb(proxy, tree)
  }

  function syncFromProxy () {
    var panel = panelEl()
    var tree = treeEl(panel)
    var proxy = boundProxy
    var scroller = scrollerEl(proxy)
    if (!tree || !proxy || !scroller || syncing) return
    syncing = true
    tree.scrollLeft = scroller.scrollLeft
    scroller.scrollLeft = tree.scrollLeft
    syncing = false
    setAria(proxy, tree)
    paintThumb(proxy, tree)
  }

  function updateMetrics () {
    var panel = panelEl()
    var tree = treeEl(panel)
    var proxy = ensureProxy(panel)
    if (!panel || !tree || !proxy) return
    bindTree(tree, proxy)
    var spacer = spacerEl(proxy)
    var overflow = maxScroll(tree) > 1
    if (spacer) {
      var width = overflow
        ? Math.max(tree.scrollWidth - tree.clientWidth + proxy.clientWidth, proxy.clientWidth + 1)
        : proxy.clientWidth
      spacer.style.width = width + 'px'
    }
    proxy.classList.toggle(ACTIVE_CLASS, overflow)
    if (overflow) {
      proxy.hidden = false
      proxy.removeAttribute('hidden')
      proxy.tabIndex = 0
      proxy.setAttribute('aria-hidden', 'false')
    } else {
      proxy.hidden = true
      proxy.setAttribute('hidden', '')
      proxy.tabIndex = -1
      proxy.setAttribute('aria-hidden', 'true')
      if (scrollerEl(proxy)) scrollerEl(proxy).scrollLeft = 0
    }
    hideNativeBar(tree, overflow)
    if (overflow) syncFromTree()
    else setAria(proxy, tree)
    paintThumb(proxy, tree)
  }

  function scheduleSync () {
    if (scheduled) return
    scheduled = window.requestAnimationFrame(function () {
      scheduled = 0
      updateMetrics()
    })
  }

  function onProxyKey (e) {
    var tree = treeEl(panelEl())
    if (!tree) return
    var max = maxScroll(tree)
    var next = tree.scrollLeft
    if (e.key === 'ArrowRight') next += STEP
    else if (e.key === 'ArrowLeft') next -= STEP
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = max
    else if (e.key === 'PageDown') next += Math.max(STEP, tree.clientWidth * 0.8)
    else if (e.key === 'PageUp') next -= Math.max(STEP, tree.clientWidth * 0.8)
    else return
    e.preventDefault()
    tree.scrollLeft = Math.max(0, Math.min(max, next))
    syncFromTree()
  }

  function bindThumbDrag (proxy) {
    if (!proxy || proxy.getAttribute('data-snt-thumb-bound') === '1') return
    proxy.setAttribute('data-snt-thumb-bound', '1')
    var dragging = false
    var startX = 0
    var startScroll = 0
    proxy.addEventListener('pointerdown', function (e) {
      var tree = treeEl(panelEl())
      if (!tree) return
      var thumb = thumbEl(proxy)
      var trackW = Math.max(0, proxy.clientWidth - 12)
      var max = maxScroll(tree)
      if (thumb && e.target === thumb) {
        dragging = true
        startX = e.clientX
        startScroll = tree.scrollLeft
        if (thumb.setPointerCapture) thumb.setPointerCapture(e.pointerId)
        e.preventDefault()
        return
      }
      var rect = proxy.getBoundingClientRect()
      var ratio = trackW > 0 ? (e.clientX - rect.left - 6) / trackW : 0
      tree.scrollLeft = Math.max(0, Math.min(max, ratio * max))
      syncFromTree()
    })
    proxy.addEventListener('pointermove', function (e) {
      if (!dragging) return
      var tree = treeEl(panelEl())
      if (!tree) return
      var thumb = thumbEl(proxy)
      var trackW = Math.max(0, proxy.clientWidth - 12)
      var thumbW = thumb ? thumb.getBoundingClientRect().width : 24
      var travel = Math.max(1, trackW - thumbW)
      var max = maxScroll(tree)
      tree.scrollLeft = Math.max(0, Math.min(max, startScroll + ((e.clientX - startX) / travel) * max))
      syncFromTree()
    })
    function endDrag () { dragging = false }
    proxy.addEventListener('pointerup', endDrag)
    proxy.addEventListener('pointercancel', endDrag)
  }

  function bindTree (tree, proxy) {
    if (boundTree === tree && boundProxy === proxy) return
    if (boundTree) {
      boundTree.removeEventListener('scroll', syncFromTree)
    }
    if (boundScroller) boundScroller.removeEventListener('scroll', syncFromProxy)
    if (boundProxy) boundProxy.removeEventListener('keydown', onProxyKey)
    boundTree = tree
    boundProxy = proxy
    boundScroller = scrollerEl(proxy)
    tree.addEventListener('scroll', syncFromTree, { passive: true })
    if (boundScroller) boundScroller.addEventListener('scroll', syncFromProxy, { passive: true })
    proxy.addEventListener('keydown', onProxyKey)
    bindThumbDrag(proxy)
    if (treeObserver) treeObserver.disconnect()
    if (typeof MutationObserver === 'function') {
      treeObserver = new MutationObserver(scheduleSync)
      treeObserver.observe(tree, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] })
    }
    if (resizeObserver) resizeObserver.disconnect()
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(scheduleSync)
      resizeObserver.observe(tree)
      if (proxy) resizeObserver.observe(proxy)
      var panel = panelEl()
      if (panel) resizeObserver.observe(panel)
    }
  }

  function bindPanelObserver () {
    var root = document.querySelector('.nav-container') || document.body
    if (!root || typeof MutationObserver !== 'function') return
    if (panelObserver) panelObserver.disconnect()
    panelObserver = new MutationObserver(function () {
      scheduleSync()
    })
    panelObserver.observe(root, { childList: true, subtree: true })
  }

  function onFilterInput (e) {
    if (e.target && e.target.closest && e.target.closest('.nav-tree-filter')) scheduleSync()
  }

  function init () {
    bindPanelObserver()
    updateMetrics()
  }

  function rebind () {
    boundTree = null
    boundProxy = null
    boundScroller = null
    updateMetrics()
  }

  function wire () {
    if (window.UiBus && window.UiBus.events && typeof window.UiBus.events.on === 'function') {
      window.UiBus.events.on('nav:loaded', rebind)
      window.UiBus.events.on('nav:route', rebind)
    }
    if (typeof bindSoftNavContext === 'function') {
      bindSoftNavContext({ onBoot: init, onLoaded: rebind })
    } else if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init)
    } else {
      init()
    }
    if (window.SoftNav && typeof window.SoftNav.on === 'function') {
      window.SoftNav.on('loaded', rebind)
    } else {
      document.addEventListener('soft-nav:loaded', rebind)
    }
    window.addEventListener('resize', scheduleSync, { passive: true })
    document.addEventListener('input', onFilterInput, true)
    document.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('.nav-item-toggle, .nav-menu-toggle')) {
        window.setTimeout(scheduleSync, 0)
      }
    }, true)
    if (typeof MutationObserver === 'function') {
      var htmlObs = new MutationObserver(scheduleSync)
      htmlObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-valentus-font-size'] })
    }
  }

  wire()
})()
