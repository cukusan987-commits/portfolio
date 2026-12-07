/* V2-1 作品类别：主页四个入口 + #category/<id> 分类浏览视图。
   数据只读 window.WORKS_INDEX（唯一作品源），不新建作品对象。 */
(function () {
  'use strict';
  var overlay, grid, filters, empty, titleEl, descEl, subsEl, noEl, brandsEl, kickerEl;
  var current = '', currentBrand = '', currentSub = '', lastFocus = null;
  /* t52：小类筛选（与品牌筛选可组合）；标签按实际子类 */
  var SUB_LABELS = {wechat:'公众号', xhs:'小红书', video:'短视频', 'short-video':'短视频', platform:'其他渠道',
    poster:'海报', menu:'菜单', material:'门店物料', escreen:'展架电子屏', lightbox:'展架电子屏',
    'brand-kv':'品牌主视觉', 'brand-book':'品牌手册', 'brand-story':'品牌故事', naming:'命名 Slogan',
    launch:'新品上市', festival:'节日营销', campaign:'品牌活动', ecommerce:'电商内容', expo:'展会与活动', gift:'礼盒营销', site:'官网内容'};
  function typeKey(w, catId) {
    var cs = w.categories || [];
    for (var i = 0; i < cs.length; i++) if (cs[i].id === catId) return cs[i].sub || w.sub || 'other';
    return (w.type === 'xhs' || w.type === 'wechat') ? w.type : (w.sub || 'other');
  }
  function typeLabel(k) { return SUB_LABELS[k] || k; }
  var CAT_ORDER = ['brand-building', 'marketing', 'online', 'offline'];

  function ix() { return window.WORKS_INDEX || {}; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
    });
  }
  function brands() { return ix().brands || {}; }
  function brandName(id) {
    return (brands()[id] && brands()[id].name) || id;
  }
  function categoryList() { return ix().categories || []; }
  function categoryById(id) {
    var cs = categoryList();
    for (var i = 0; i < cs.length; i++) if (cs[i].id === id) return cs[i];
    return null;
  }
  function works() { return (ix().works || []).filter(function (w) { return w.public !== false && !w.hidden && w.ownership !== '待核实'; }); }
  function inCategory(w, id) {
    var cs = w.categories || [];
    for (var i = 0; i < cs.length; i++) if (cs[i].id === id) return true;
    return false;
  }
  function worksIn(id) { return works().filter(function (w) { return inCategory(w, id); }); }

  /* t32 F3：所有入口统一「可见数」口径（待核实默认隐藏不计），并标注共 N 件 */
  function catStats(c) {
    var vis = 0, byVis = {};
    worksIn(c.id).forEach(function (w) { vis++; byVis[w.brand] = (byVis[w.brand] || 0) + 1; });
    return { vis: vis, total: c.count || 0, hidden: (c.count || 0) - vis, byBrand: byVis };
  }

  function renderHome() {
    var host = document.getElementById('cats');
    if (!host) return;
    var cs = categoryList().slice().sort(function (a, b) {
      return CAT_ORDER.indexOf(a.id) - CAT_ORDER.indexOf(b.id);
    });
    host.innerHTML = cs.map(function (c) {
      var bs = c.brands || {};
      var bids = Object.keys(bs);
      var single = bids.length === 1;
      var sec = { 'brand-building': 'brand', 'marketing': 'campaign', 'online': 'online', 'offline': 'offline' }[c.id] || 'brand';
      var href = single ? '#brand/' + bids[0] + '/' + sec : '#category/' + c.id;
      var subs = (c.subs || []).map(function (s) { return '<span>' + esc(s) + '</span>'; }).join('');
      var names = bids.map(brandName).join(' / ');
      return '<a class="cat cat-link rv" id="cat-' + esc(c.id) + '" data-cat="' + esc(c.id) + '" href="' + esc(href) + '">' +
        '<span class="no">' + esc(c.no) + '</span>' +
        '<span class="head"><h3><em>' + esc(c.en) + '</em>' + esc(c.title) + '</h3>' +
          '<span class="desc">' + esc(c.desc) + '</span>' +
          '<span class="subs" aria-label="子类">' + subs + '</span></span>' +
        '<span class="tail">' +
          '<span class="cat-brands">' + esc(names) + '</span>' +
          '<span class="cat-go">' + (single ? '前往品牌页' : '浏览分类') + ' <span aria-hidden="true">→</span></span></span>' +
        '</a>';
    }).join('');
    var hint = document.querySelector('#categories .head-r .hint');
    var count = document.querySelector('#categories .head-r .count');
    if (hint) hint.textContent = '作品类别 01—04 · 按品牌在上方';
    if (count) count.textContent = '04 / 04 · CATEGORIES';
  }

  function renderFilters(c) {
    if (!filters) return;
    var st = catStats(c);
    var bs = st.byBrand;
    /* V4.3 收尾：公开页不展示素材数量，筛选按钮只留纯标签 */
    var all = '<button type="button" class="catv-filter" data-brand="" aria-pressed="' + (currentBrand === '' ? 'true' : 'false') + '">全部</button>';
    var rest = Object.keys(c.brands || {}).sort(function (a, b) { return ((bs[b] || 0) - (bs[a] || 0)) || a.localeCompare(b); }).map(function (id) {
      return '<button type="button" class="catv-filter" data-brand="' + esc(id) + '" aria-pressed="' + (currentBrand === id ? 'true' : 'false') + '">' +
        esc(brandName(id)) + '</button>';
    }).join('');
    var keys = {};
    worksIn(c.id).forEach(function (w) { var k = typeKey(w, c.id); keys[k] = (keys[k] || 0) + 1; });
    var subAll = '<button type="button" class="catv-filter" data-sub="" aria-pressed="' + (currentSub === '' ? 'true' : 'false') + '">全部类型</button>';
    var subs = Object.keys(keys).sort(function (a, b) { return keys[b] - keys[a]; }).map(function (k) {
      return '<button type="button" class="catv-filter" data-sub="' + esc(k) + '" aria-pressed="' + (currentSub === k ? 'true' : 'false') + '">' +
        esc(typeLabel(k)) + '</button>';
    }).join('');
    filters.innerHTML = '<span class="catv-frow"><span class="catv-flabel">品牌</span>' + all + rest + '</span><span class="catv-frow"><span class="catv-flabel">类型</span>' + subAll + subs + '</span>';
    filters.querySelectorAll('button[data-brand]').forEach(function (b) {
      b.addEventListener('click', function () {
        currentBrand = b.dataset.brand || '';
        renderFilters(c);
        renderGrid(c);
      });
    });
    filters.querySelectorAll('button[data-sub]').forEach(function (b) {
      b.addEventListener('click', function () {
        currentSub = b.dataset.sub || '';
        renderFilters(c);
        renderGrid(c);
      });
    });
  }

  function card(w) {
    if (w.type === 'text' || !w.cover) {
      var hrefT = '#brand/' + w.brand + '/' + (w.section || 'brand');
      return '<a class="bx-card catv-card catv-card--text" data-work="' + esc(w.id) + '" data-brand="' + esc(w.brand) + '" href="' + esc(hrefT) + '">' +
        '<span class="catv-text"><i>TEXT / 原文</i><b>' + esc(w.title) + '</b><em>' + esc(brandName(w.brand) + ' · ' + (w.theme || '')) + '</em>' +
        '<p>' + esc(w.summary || w.body || '') + '</p></span></a>';
    }
    var social = w.type === 'xhs' || w.type === 'wechat';
    var socLabel = w.type === 'wechat' ? '公众号' : '小红书';
    /* 线下分类：角标给确认的物料类型，避免把渠道当成物料；其他分类保留渠道角标 */
    var badge = '';
    if (current === 'offline') badge = typeLabel(typeKey(w, 'offline'));
    else badge = social ? socLabel : '';
    var srcLabel = social ? ('原文 · ' + socLabel + ' ↗') : '';
    var href = social ? (w.url || w.link || '') : ('#brand/' + w.brand + '/' + (w.section || ''));
    if (!social && href === '#brand/' + w.brand + '/') href = '#brand/' + w.brand;
    var target = social ? ' target="_blank" rel="noopener"' : '';
    var meta = brandName(w.brand) + ' · ' + (social ? (w.date || '') : (w.sub === 'brand-site' ? '官网内容' : (w.theme || '')));
    var shape = w.shape || 'portrait';
    /* 分类卡按封面原比例出高（w/h 为封面尺寸；公众号 2.35:1、长图按原比），不裁切作品；极端比例改用 contain */
    var im = (w.images && w.images[0]) || {};
    var iw = w.w || im.w || 0, ih = w.h || im.h || 0;
    var figCls = '', figStyle = '';
    if (iw && ih) {
      var ar = iw / ih;
      if (ar >= 0.5 && ar <= 2.6) figStyle = ' style="aspect-ratio:' + iw + '/' + ih + '"';
      else { figCls = ' is-contain'; figStyle = ' style="aspect-ratio:' + (ar < 0.5 ? '3/4' : '4/3') + '"'; }
    }
    return '<a class="bx-card catv-card" data-shape="' + esc(shape) + '" data-work="' + esc(w.id) + '" data-brand="' + esc(w.brand) + '" href="' + esc(href) + '"' + target + '>' +
      '<span class="bx-fig' + figCls + '"' + figStyle + '><img src="' + esc(w.cover) + '" alt="' + esc(w.title) + '" loading="lazy" decoding="async"></span>' +
      (badge ? '<span class="bx-badge">' + esc(badge) + '</span>' : '') +
      '<span class="bx-cap"><b>' + esc(w.title) + '</b><em>' + esc(meta) + '</em>' +
      (srcLabel ? '<em class="catv-src">' + esc(srcLabel) + '</em>' : '') + '</span>' +
      '</a>';
  }

  function gridCols(n) {
    if (n <= 1) return 1;
    if (n <= 3) return n;
    if (n === 4) return 4;
    if (n <= 6) return 3;
    var best = 4, bestScore = Infinity;
    for (var c = 4; c <= 6; c++) {
      var rows = Math.ceil(n / c), last = n - (rows - 1) * c;
      if (last === 1) continue;
      var score = rows * 10 + Math.abs(last - c);
      if (score < bestScore) { best = c; bestScore = score; }
    }
    return best;
  }
  /* t2：图片实际尺寸与索引 w/h 有偏差时（仅 3 件缩略图），按真实比例校正，保证卡片不裁切 */
  function fitCardFig(cardEl) {
    var fig = cardEl.querySelector('.bx-fig');
    var img = fig && fig.querySelector('img');
    if (!fig || !img || !img.naturalWidth) return;
    var ar = img.naturalWidth / img.naturalHeight;
    if (ar >= 0.5 && ar <= 2.6) {
      fig.style.aspectRatio = img.naturalWidth + '/' + img.naturalHeight;
      fig.classList.remove('is-contain');
    } else {
      fig.style.aspectRatio = (ar < 0.5 ? '3/4' : '4/3');
      fig.classList.add('is-contain');
    }
  }
  function syncCardFigs() {
    if (!grid) return;
    var cards = grid.querySelectorAll('.catv-card');
    for (var i = 0; i < cards.length; i++) {
      var img = cards[i].querySelector('.bx-fig img');
      if (!img) continue;
      if (img.complete && img.naturalWidth) fitCardFig(cards[i]);
      else img.addEventListener('load', (function (c) { return function () { fitCardFig(c); }; })(cards[i]), {passive: true});
    }
  }

  function renderGrid(c) {
    var ws = worksIn(c.id);
    if (currentBrand) ws = ws.filter(function (w) { return w.brand === currentBrand; });
    if (currentSub) ws = ws.filter(function (w) { return typeKey(w, c.id) === currentSub; });
    ws.sort(function (a, b) {
      var da = a.date || '', db = b.date || '';
      if (da !== db) return db.localeCompare(da);
      var oa = CAT_ORDER.indexOf(a.categories && a.categories[0] && a.categories[0].id);
      return (a.brand || '').localeCompare(b.brand || '') || String(a.title || '').localeCompare(String(b.title || ''));
    });
    if (brandsEl) brandsEl.textContent = Object.keys(c.brands || {}).map(brandName).join(' / ');
    if (grid) {
      grid.style.setProperty('--cat-cols', gridCols(ws.length));
      grid.innerHTML = ws.map(card).join('');
      syncCardFigs();
    }
    if (empty) empty.hidden = ws.length > 0;
    if (grid) grid.hidden = ws.length === 0;
  }

  function open(id) {
    var c = categoryById(id);
    if (!c) return false;
    currentSub = '';
    if (!overlay) overlay = document.getElementById('catv');
    if (!overlay) return false;
    current = id;
    currentBrand = '';
    overlay.classList.add('open');
    overlay.setAttribute('aria-hidden', 'false');
    overlay.inert = false;
    overlay.scrollTop = 0;
    document.body.classList.add('catv-open');
    syncBarHeight();
    if (noEl) noEl.textContent = c.no || '';
    if (titleEl) titleEl.textContent = c.title || '';
    if (descEl) descEl.textContent = c.desc || '';
    if (kickerEl) kickerEl.textContent = 'CATEGORY ' + (c.no || '') + ' / 作品类别';
    if (subsEl) subsEl.innerHTML = (c.subs || []).map(function (s) { return '<span>' + esc(s) + '</span>'; }).join('');
    lastFocus = document.activeElement;
    renderFilters(c);
    renderGrid(c);
    setTimeout(function () {
      var back = document.getElementById('catvBack');
      if (back) back.focus();
    }, 60);
    return true;
  }

  function hide() {
    if (!overlay) overlay = document.getElementById('catv');
    if (!overlay || !overlay.classList.contains('open')) return;
    overlay.classList.remove('open');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.inert = true;
    document.body.classList.remove('catv-open');
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
  }

  function close() {
    if (!overlay || !overlay.classList.contains('open')) return;
    hide();
    if (location.hash.indexOf('#category/') === 0) location.hash = '#categories';
  }

  function syncBarHeight() {
    /* t2：筛选区吸顶在返回栏之下——用返回栏实际高度做 top 偏移 */
    if (!overlay) return;
    var bar = overlay.querySelector('.catv-bar');
    if (bar) overlay.style.setProperty('--catv-bar-h', bar.offsetHeight + 'px');
  }

  function init() {
    overlay = document.getElementById('catv');
    grid = document.getElementById('catvGrid');
    filters = document.getElementById('catvFilters');
    empty = document.getElementById('catvEmpty');
    titleEl = document.getElementById('catvTitle');
    descEl = document.getElementById('catvDesc');
    subsEl = document.getElementById('catvSubs');
    noEl = document.getElementById('catvNo');
    brandsEl = document.getElementById('catvBrands');
    kickerEl = document.getElementById('catvKicker');
    if (overlay) overlay.inert = true;
    renderHome();
    var back = document.getElementById('catvBack');
    var closeBtn = document.getElementById('catvClose');
    if (back) back.addEventListener('click', close);
    if (closeBtn) closeBtn.addEventListener('click', close);
    window.addEventListener('resize', syncBarHeight, {passive: true});
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && overlay && overlay.classList.contains('open')) close();
      if (e.key === 'Tab' && overlay && overlay.classList.contains('open')) {
        var focusables = overlay.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])');
        if (!focusables.length) return;
        var first = focusables[0], last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  }

  window.CategoryView = {
    renderHome: renderHome,
    open: open,
    hide: hide,
    close: close,
    isOpen: function () { return !!(overlay && overlay.classList.contains('open')); }
  };
  /* 脚本在 </body> 前执行，DOM 已就绪；立即绑定，保证深链 syncRoute 能打开 */
  init();
})();
