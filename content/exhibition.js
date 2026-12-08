/* 品牌页「展览馆」渲染：项目脊梁 + 按 sub 动态成轨（≥3 张才渲染）+ 三种详情弹层。
   依赖 window.WORKS_INDEX（content/works-index.js，构建期生成）。
   t5：品牌不再写死 —— 视图按 works-index 推断：
     · 有作品且非纯 PDF 页 → 'exhibition'（展开廊）
     · 有作品但全部是 PDF 作品集页 → 'chapters'（LOK 的 7 章）
     · 没有作品图 → 'text'（文字页，由 index.html 的 profile 路径渲染）
     需要人工指定时，在 site.js 的品牌条目加 view:'exhibition'|'chapters'|'text' 即可。
   新增作品/项目/板块无需改本文件，重新生成 works-index 后自动成轨。 */
(function () {
  'use strict';

  var SECTION_FALLBACK = {
    projects: ['01', '项目', 'SELECTED PROJECTS'],
    online: ['02', '线上', 'ONLINE / EVIDENCE'],
    offline: ['03', '线下', 'OFFLINE / EVIDENCE'],
    brand: ['04', '品牌建设', 'BRAND BUILDING']
  };
  var NAV_FALLBACK = { projects: '项目', online: '线上', offline: '线下', brand: '品牌' };
  var RAIL_MIN_CARDS = 3;       /* ≥3 件：横向轨；1–2 件：静置网格（t14 F1） */
  /* 旧深链 g-* 的末段（mini / store / merch…）到当前 sub id 的别名 */
  var SUB_ALIAS = {
    wechat: 'wechat', xhs: 'xhs', platform: 'platform', mini: 'platform', ecommerce: 'platform',
    poster: 'poster', store: 'material', merch: 'material', expo: 'expo',
    escreen: 'escreen', lightbox: 'lightbox', product: 'menu', brand: 'brand-kv'
  };

  var st = {
    rails: [],
    imgIO: null,
    secIO: null,
    current: null,
    bound: false,
    fewBound: false
  };

  var D = {
    open: false,
    kind: null,
    work: null,
    project: null,
    stack: [],
    trigger: null,
    viewer: false,
    vList: [],
    vIndex: 0,
    vTrigger: null,
    savedTitle: null,
    scrolls: []
  };

  function index() { return window.WORKS_INDEX || null; }
  function brandMeta(id) { var d = index(); return d && d.brands ? d.brands[id] : null; }
  /* site.js 里的品牌条目（品牌自述与职责说明的唯一来源；原文逐字保留） */
  function siteBrand(id) {
    var list = window.BRANDS || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  /* ---------- t5：数据驱动的品牌视图 ---------- */
  function brandsMeta() { var d = index(); return (d && d.brands) || {}; }
  /* 品牌顺序：优先 site.js 的顺序（视觉习惯），索引里多出来的品牌补在后面 */
  function brandIds() {
    var meta = brandsMeta(), ids = [], order = (window.BRANDS || []).map(function (b) { return b.id; });
    for (var i = 0; i < order.length; i++) if (meta[order[i]]) ids.push(order[i]);
    for (var k in meta) if (ids.indexOf(k) < 0) ids.push(k);
    return ids;
  }
  function viewOf(id) {
    var lb = siteBrand(id);
    if (lb && (lb.view === 'exhibition' || lb.view === 'chapters' || lb.view === 'text')) return lb.view;
    if (lb && lb.v2) return 'exhibition';   /* t48：V2 品牌页可只含社媒内容 */
    var ws = allWorks(id);
    if (!ws.length) return 'text';
    for (var i = 0; i < ws.length; i++) {
      var ims = ws[i].images || [];
      if (!ims.length) return 'exhibition';
      for (var j = 0; j < ims.length; j++) if (ims[j].source !== 'pdf') return 'exhibition';
    }
    return 'chapters';
  }
  function sectionDefs(id) { var d = index(); return (d && d.sections && d.sections[id]) || []; }
  function sectionLabel(secId, idx, def) {
    var fb = SECTION_FALLBACK[secId] || [pad((idx || 0) + 1), secId, String(secId).toUpperCase()];
    if (!def) return fb;
    return [def.no || fb[0], def.title || fb[1], def.en || fb[2]];
  }
  function navLabel(secId, def) { return (def && def.title) || NAV_FALLBACK[secId] || secId; }
  function tagsFor(id) {
    var lb = siteBrand(id), p = lb && lb.profile, ps = (p && p.pillars) || [], out = [];
    for (var i = 0; i < ps.length; i++) {
      var t = ps[i] && (ps[i].zh || ps[i].label);
      if (t && out.indexOf(t) < 0) out.push(t);
    }
    return out;
  }
  /* 旧深链 g-<group>-<item> / <section>-<sub> → 实际轨 id */
  function railId(raw) {
    var s = String(raw == null ? '' : raw).replace(/^#/, '');
    if (s.indexOf('bx-') === 0) return s;
    var m = /^g-([a-z]+)-([a-z0-9]+)$/.exec(s);
    if (m) {
      var grp = m[1];
      if (/marketing|campaign|opening|launch|festival/.test(grp)) return 'bx-projects';
      var sec = /online|wechat|xhs|platform|mini|ecommerce/.test(grp) ? 'online'
        : /offline|poster|store|merch|expo|escreen|lightbox/.test(grp) ? 'offline'
          : /brand|archive|product|language/.test(grp) ? 'brand' : null;
      if (!sec) return null;
      return 'bx-' + sec + '-' + (SUB_ALIAS[m[2]] || m[2]);
    }
    var mm = /^(projects|online|offline|brand|campaign|social)(?:-([a-z0-9]+))?$/.exec(s);
    if (mm) return mm[2] ? 'bx-' + mm[1] + '-' + mm[2] : 'bx-' + (mm[1] === 'social' ? 'campaign' : mm[1]);
    return null;
  }
  function pad(n) { n = String(n); return n.length < 2 ? '0' + n : n; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function allWorks(id) {
    var d = index(), out = [];
    if (!d) return out;
    for (var i = 0; i < d.works.length; i++) {
      var w = d.works[i];
      if (w.brand !== id || w.public === false || w.pending === true) continue;
      if (!w.cover && w.type !== 'text') continue;
      if (w.ownership === '待核实') continue;   /* t29：归属待核实的社媒默认隐藏（数据保留） */
      if (w.type === 'xhs' || w.type === 'wechat') continue;  /* t27 F2：社媒不进画廊，只在社媒区陈列 */
      out.push(w);
    }
    return out;
  }
  /* 社媒条目（xhs/wechat）：只用于「线上传播」的社媒区 */
  function allSocial(id) {
    var d = index(), out = [];
    if (!d) return out;
    for (var i = 0; i < d.works.length; i++) {
      var w = d.works[i];
      if (w.brand !== id || !w.cover || w.public === false || w.pending === true) continue;
      if (w.ownership === '待核实') continue;
      if (w.type !== 'xhs' && w.type !== 'wechat') continue;
      out.push(w);
    }
    return out.sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || '')) || String(b.id).localeCompare(String(a.id));
    });
  }

  function projectList(id) {
    var d = index(), m = brandMeta(id), out = [];
    if (!d || !m) return out;
    var ids = m.projects || [];
    for (var i = 0; i < ids.length; i++) {
      for (var j = 0; j < d.projects.length; j++) {
        if (d.projects[j].id === ids[i]) { out.push(d.projects[j]); break; }
      }
    }
    return out;
  }

  function findWork(id) {
    var d = index();
    if (!d) return null;
    for (var i = 0; i < d.works.length; i++) if (d.works[i].id === id) return d.works[i];
    return null;
  }

  function findProject(id) {
    var d = index();
    if (!d) return null;
    for (var i = 0; i < d.projects.length; i++) if (d.projects[i].id === id) return d.projects[i];
    return null;
  }

  function featuredFirst(ws) {
    var f = [], r = [];
    for (var i = 0; i < ws.length; i++) (ws[i].featured ? f : r).push(ws[i]);
    return f.concat(r);
  }

  function spec(w) {
    return '';
  }

  function badge(w) {
    return '';
  }

  function projectCoverFull(p) {
    var d = index();
    if (!d) return p.cover || '';
    for (var i = 0; i < d.works.length; i++) {
      if (d.works[i].cover === p.cover) return d.works[i].coverFull || p.cover;
    }
    return p.cover || '';
  }

  function heroFor(id, m) {
    var sb = siteBrand(id);
    if (sb && sb.detailHero) return sb.detailHero;
    m = m || brandMeta(id) || {};
    if (m.hero) return m.hero;
    if (sb && sb.hero && sb.hero.kind === 'real' && sb.hero.src) return sb.hero.src;
    var ws = featuredFirst(allWorks(id));
    return ws.length ? (ws[0].coverFull || ws[0].cover) : '';
  }

  // 长图/切片在 3:4 卡里只露顶部；2–3 倍高的图把取景下移到 30%，避免切掉标题。
  function coverImage(w) {
    for (var i = 0; i < w.images.length; i++) {
      if (w.images[i].thumb === w.cover) return w.images[i];
    }
    return null;
  }
  function coverPos(w) {
    var im = coverImage(w);
    if (!im) return 'top';
    if (im.tiles) return 'top';
    var r = im.h / Math.max(1, im.w);
    if (r > 1.9 && r < 3.2) return 'center 30%';
    if (r < 1.15) return 'center';
    return 'top';
  }
  /* 图片固有尺寸（防布局跳动）；CSS 的宽高规则仍然优先，仅作加载前的占位比例 */
  function dimAttr(im) {
    if (!im || !im.w || !im.h) return '';
    return ' width="' + im.w + '" height="' + im.h + '"';
  }

  function card(w, isBrand) {
    var pos = isBrand ? 'center' : coverPos(w);
    var b = badge(w);
    var dim = dimAttr(coverImage(w));
    return '<button type="button" class="bx-card' + (isBrand ? ' bx-card--brand' : '') + '" data-work="' + esc(w.id) + '" aria-label="查看作品：' + esc(w.title) + '（' + esc(spec(w)) + '）">' +
      '<span class="bx-fig' + (isBrand ? ' bx-fig--brand' : '') + '"><img src="' + esc(w.cover) + '" alt="' + esc(w.title) + '" style="object-position:' + esc(pos) + '"' + dim + ' loading="lazy" decoding="async"></span>' +
      (b ? '<span class="bx-badge">' + esc(b) + '</span>' : '') +
      '<span class="bx-cap"><b>' + esc(w.title) + '</b></span>' +
      '</button>';
  }

  function secHead(no, zh, en) {
    return '<header class="bx-sechead"><span class="bx-secno">' + no + '</span><h3>' + esc(zh) + '</h3><span class="bx-secen">' + esc(en) + '</span></header>';
  }

  /* ---------- 数据：section → 多个 sub 轨 ---------- */
  function sectionEntries(brandId) {
    var d = index();
    if (!d) return [];
    var defs = (d.sections && d.sections[brandId]) || [];
    var ws = allWorks(brandId).filter(function (w) { return !w.hidden; });
    var out = [];
    for (var i = 0; i < defs.length; i++) {
      var def = defs[i];
      var secWorks = ws.filter(function (w) { return w.section === def.id; });
      if (!secWorks.length) continue;
      var subs = [], seen = {};
      var defSubs = def.subs || [];
      for (var j = 0; j < defSubs.length; j++) {
        var sd = defSubs[j];
        var list = secWorks.filter((function (id) { return function (w) { return w.sub === id; }; })(sd.id));
        seen[sd.id] = 1;
        if (list.length) subs.push({ id: sd.id, title: sd.title || sd.id, en: sd.en || '', works: list });
      }
      // 数据里出现但 sections 未定义的 sub（新类别）也自动成轨
      for (var k = 0; k < secWorks.length; k++) {
        var w = secWorks[k];
        if (seen[w.sub]) continue;
        seen[w.sub] = 1;
        var extra = secWorks.filter((function (id) { return function (x) { return x.sub === id; }; })(w.sub));
        subs.push({ id: w.sub, title: w.sub, en: '', works: extra });
      }
      subs.forEach(function (s) {
        s.workCount = s.works.length;
        s.imageCount = s.works.reduce(function (n, x) { return n + (x.count || 0); }, 0);
      });
      if (!subs.length) continue;
      out.push({ def: def, section: def.id, works: secWorks, subs: subs, order: i });
    }
    return out;
  }

  function autoSubFor(brandId, entries) {
    var online = null;
    for (var i = 0; i < entries.length; i++) if (entries[i].section === 'online') online = entries[i];
    if (!online) return null;
    var d = index() || {};
    var candidates = online.subs.filter(function (s) { return s.workCount >= RAIL_MIN_CARDS; });
    if (!candidates.length) return null;
    var cfg = d.autoRail;
    var want = typeof cfg === 'string' ? cfg : (cfg && cfg[brandId]);
    if (!want) want = (brandMeta(brandId) || {}).autoRail;
    if (want) {
      for (var a = 0; a < candidates.length; a++) if (candidates[a].id === want) return want;
    }
    var ranked = candidates.slice().sort(function (x, y) {
      return (y.workCount - x.workCount) || (y.imageCount - x.imageCount);
    });
    var top = ranked[0];
    if (!top) return null;
    for (var b = 0; b < ranked.length; b++) {
      if (ranked[b].id === 'xhs' && ranked[b].workCount === top.workCount) return 'xhs';
    }
    return top.id;
  }

  function subHeadHtml(sectionId, sub, withArrows, noCount) {
    var arrows = withArrows ? '<span class="bx-arrows">' +
      '<button type="button" class="bx-arrow" data-bx-dir="-1" aria-label="向前浏览 ' + esc(sub.title) + '">←</button>' +
      '<button type="button" class="bx-arrow" data-bx-dir="1" aria-label="向后浏览 ' + esc(sub.title) + '">→</button>' +
      '</span>' : '';
    return '<div class="bx-subhead"><h4>' + esc(sub.title) + '</h4>' +
      (sub.en && sub.en !== sub.title ? '<span class="bx-suben">' + esc(sub.en) + '</span>' : '') +
      '' +
      arrows + '</div>';
  }

  function subGridHtml(sectionId, sub) {
    // 1–2 件：静置网格，不自动 / 无克隆 / 无箭头（t14 F1）
    return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-' + esc(sub.id) + '">' +
      subHeadHtml(sectionId, sub, false) +
      '<div class="bx-subgrid bx-rail--' + sectionId + '" data-bx-static="1" data-bx-cards="' + sub.works.length + '">' +
      sub.works.map(function (w) { return card(w, sectionId === 'brand'); }).join('') +
      '</div></div>';
  }

  function subRailHtml(sectionId, sub, autoSub) {
    var auto = sectionId === 'online' && sub.id === autoSub;
    var nCards = sub.works.length;
    var sizeCls = nCards <= 3 ? ' is-few' : (nCards >= 10 ? ' is-dense' : '');
    var cls = 'bx-rail bx-rail--' + sectionId + sizeCls;
    return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-' + esc(sub.id) + '">' +
      subHeadHtml(sectionId, sub, true) +
      '<div class="' + cls + '" data-bx-rail="' + esc(sub.id) + '" data-bx-section-rail="' + esc(sectionId) + '" data-bx-auto="' + (auto ? '1' : '0') + '" data-bx-cards="' + nCards + '" aria-label="' + esc(sub.title) + '">' +
      '<div class="bx-track">' + sub.works.map(function (w) { return card(w, sectionId === 'brand'); }).join('') + '</div>' +
      '</div></div>';
  }


  function subItemHtml(sectionId, sub, autoSub) {
    if (sub.workCount >= RAIL_MIN_CARDS) return subRailHtml(sectionId, sub, autoSub);
    return subGridHtml(sectionId, sub);
  }

  /* ---------- t24 四品牌社媒（公开 social-*.js；卡外链，不叠内部详情） ---------- */
  var SOCIAL_INITIAL = 12;
  function socialData(brandId) {
    /* V2-1：works-index 为唯一作品源；社媒是同一索引里的 xhs / wechat 条目 */
    var ix = window.WORKS_INDEX || {};
    var ws = (ix.works || []).filter(function (w) {
      return w.brand === brandId && (w.type === 'xhs' || w.type === 'wechat');
    });
    if (ws.length) {
      var items = ws.map(function (w) {
        var platform = w.platform || (w.type === 'wechat' ? 'wx' : 'xhs');
        return {
          id: w.id, platform: platform, idx: w.idx || 0,
          title: w.title, date: w.date || '', category: w.theme || w.categoryLabel || '',
          cover: w.cover, images: (w.images || []).map(function (im) { return im.full || im.view || im.thumb; }),
          url: w.url || w.link || '', body: w.body || '',
          author: w.author || '', authorUrl: w.authorUrl || '',
          stats: { likes: w.likes || 0 }
        };
      });
      var xhs = items.filter(function (x) { return x.platform === 'xhs'; });
      var wx = items.filter(function (x) { return x.platform === 'wx'; });
      return { brand: brandId, items: items, stats: { total: items.length, xhs: xhs.length, wx: wx.length } };
    }
    return null;
  }
  function socialSorted(brandId, platform) {
    var d = socialData(brandId);
    if (!d) return [];
    return d.items.filter(function (x) { return x.platform === platform; }).slice().sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || '')) || (b.idx - a.idx);
    });
  }
  function socialItems(platform, brandId) { return socialSorted(brandId || 'redger', platform); }
  function socialBy(platform, idx, brandId) {
    var xs = socialItems(platform, brandId || 'redger');
    for (var i = 0; i < xs.length; i++) if (Number(xs[i].idx) === Number(idx)) return xs[i];
    return null;
  }
  function socialDate(it) { return it.date || ''; }
  function socialPhone(it) {
    var likes = it.stats && typeof it.stats.likes === 'number' ? it.stats.likes : 0;
    var author = it.authorUrl
      ? '<a class="sx-author" href="' + esc(it.authorUrl) + '" target="_blank" rel="noopener" aria-label="打开作者主页">@' + esc(it.author || '品牌账号') + ' <span>主页 ↗</span></a>'
      : '<span class="sx-author">@' + esc(it.author || '品牌账号') + '</span>';
    return '<article class="sx-card sx-card--xhs" data-social="' + esc(it.id) + '">' +
      '<a class="sx-main" href="' + esc(it.url) + '" target="_blank" rel="noopener" aria-label="打开小红书笔记：' + esc(it.title) + '">' +
      '<span class="sx-phone"><span class="sx-bar"><span>XIAOHONGSHU / XHS</span><span>#' + pad(it.idx) + '</span></span>' +
      '<span class="sx-cover"><img src="' + esc(it.cover) + '" alt="' + esc(it.title) + '" loading="lazy" decoding="async"></span>' +
      '<span class="sx-body"><span class="sx-title">' + esc(it.title) + '</span>' +
      '<span class="sx-metarow"><em>' + esc(socialDate(it)) + '</em><em>赞 ' + likes + '</em></span></span></span></a>' +
      author + '</article>';
  }
  function socialTweet(it) {
    return '<a class="sx-card sx-card--wx" data-social="' + esc(it.id) + '" href="' + esc(it.url) + '" target="_blank" rel="noopener" aria-label="打开公众号文章：' + esc(it.title) + '">' +
      '<span class="sx-cover"><img src="' + esc(it.cover) + '" alt="' + esc(it.title) + '" loading="lazy" decoding="async"></span>' +
      '<span class="sx-body"><span class="sx-title">' + esc(it.title) + '</span>' +
      '<span class="sx-metarow"><em>' + esc(socialDate(it)) + '</em><em>' + esc(it.category || '公众号') + '</em></span></span></a>';
  }
  function socialInitialSplit(xhs, wx) {
    // 首屏 12 张：有公众号时 8 xhs + 4 wx；纯小红书取 12 xhs
    var ix = Math.min(xhs.length, wx.length ? 8 : SOCIAL_INITIAL);
    var iw = Math.min(wx.length, SOCIAL_INITIAL - ix);
    if (ix + iw < SOCIAL_INITIAL) ix = Math.min(xhs.length, SOCIAL_INITIAL - iw);
    return { xhs: xhs.slice(0, ix), wx: wx.slice(0, iw), ix: ix, iw: iw };
  }
  function socialMoreButton(brandId, total, initial) {
    if (total <= initial) return '';
    return '<div class="sx-morewrap"><button type="button" class="sx-more" data-social-more="' + esc(brandId) + '" data-social-total="' + total + '">显示全部</button></div>';
  }
  function socialCardsBlock(scene, brandId, d, xhs, wx) {
    var init = socialInitialSplit(xhs, wx);
    var total = d.stats.total || xhs.length + wx.length;
    var head = '<p class="bx-socialintro"><b>社媒内容</b> · 小红书与公众号图文；按日期倒序，首屏精选可「显示全部」展开。</p>';
    var grids = '';
    if (xhs.length) {
      grids += '<div class="bx-socialblock"><div class="bx-socialhead"><h4>小红书 / XIAOHONGSHU</h4><span>笔记原文</span></div>' +
        '<div class="sx-grid sx-xhs" data-social-grid="xhs" data-social-brand="' + esc(brandId) + '">' + init.xhs.map(socialPhone).join('') + '</div></div>';
    }
    if (wx.length) {
      grids += '<div class="bx-socialblock"><div class="bx-socialhead"><h4>公众号 / WECHAT</h4><span>原文</span></div>' +
        '<div class="sx-grid sx-wx" data-social-grid="wx" data-social-brand="' + esc(brandId) + '">' + init.wx.map(socialTweet).join('') + '</div></div>';
    }
    var note = '<p class="bx-socialnote"><b>说明</b>社媒内容按日期倒序，首屏精选，其余按「显示全部」展开。</p>';
    var inner = head + grids + socialMoreButton(brandId, total, init.ix + init.iw) + note;
    if (scene === 'text') {
      return '<div class="bx-social sx-socialtext" data-social-brand="' + esc(brandId) + '">' +
        '<div class="sx-texthead"><span>ONLINE / SOCIAL</span><h3>线上传播 · 社媒内容</h3></div>' + inner + '</div>';
    }
    return '<section class="bx-sec bx-social" id="bx-campaign" data-bx-section="campaign">' +
      secHead('05', '传播语言', 'CAMPAIGN & SOCIAL') + inner + '</section>';
  }
  function socialSection(brandId) {
    var d = socialData(brandId);
    if (!d) return '';
    return socialCardsBlock('section', brandId, d, socialSorted(brandId, 'xhs'), socialSorted(brandId, 'wx'));
  }
  function socialText(brandId) {
    var d = socialData(brandId);
    if (!d) return '';
    return socialCardsBlock('text', brandId, d, socialSorted(brandId, 'xhs'), socialSorted(brandId, 'wx'));
  }
  window.__socialText = socialText;
  function socialShowAll(brandId) {
    var d = socialData(brandId);
    if (!d) return;
    var all = { xhs: socialSorted(brandId, 'xhs'), wx: socialSorted(brandId, 'wx') };
    var grids = document.querySelectorAll('[data-social-grid]');
    for (var i = 0; i < grids.length; i++) {
      var g = grids[i];
      if (g.getAttribute('data-social-brand') !== brandId) continue;
      var plat = g.getAttribute('data-social-grid');
      (all[plat] || []).forEach(function (it) {
        if (g.querySelector('[data-social="' + it.id + '"]')) return;
        g.insertAdjacentHTML('beforeend', plat === 'xhs' ? socialPhone(it) : socialTweet(it));
      });
    }
    document.querySelectorAll('[data-social-more]').forEach(function (b) {
      if (b.getAttribute('data-social-more') === brandId) b.parentNode.style.display = 'none';
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-social-more]') : null;
    if (b) { e.preventDefault(); socialShowAll(b.getAttribute('data-social-more')); }
  });
  function socialMini(it, platform) {
    var cls = 'sx-mini' + (platform === 'wx' ? ' sx-mini--wx' : '');
    return '<a class="' + cls + '" data-social="' + esc(it.id) + '" href="' + esc(it.url) + '" target="_blank" rel="noopener" aria-label="打开原文：' + esc(it.title) + '">' +
      '<span class="sx-cover"><img src="' + esc(it.cover) + '" alt="' + esc(it.title) + '" loading="lazy" decoding="async"></span><b>' + esc(it.title) + '</b></a>';
  }
  function socialCase(caseId) {
    var map = {
      'redger-opening': { label: '开业传播', xhs: [1, 2, 3, 4], wx: [1, 2, 3, 4] },
      'redger-launch': { label: '上新传播', xhs: [5, 6, 7], wx: [5, 6, 7, 8, 9] },
      'redger-brandbook': { label: '品牌叙事', xhs: [10], wx: [10] }
    };
    var m = map[caseId];
    if (!m) return '';
    var phones = m.xhs.map(function (n) { var it = socialBy('xhs', n, 'redger'); return it ? socialMini(it, 'xhs') : ''; }).filter(Boolean);
    var tweets = m.wx.map(function (n) { var it = socialBy('wx', n, 'redger'); return it ? socialMini(it, 'wx') : ''; }).filter(Boolean);
    if (!phones.length && !tweets.length) return '';
    return '<h5>07 / 社媒内容</h5><div class="sx-case">' +
      '<div class="sx-casehead"><b>' + esc(m.label) + '</b><span>社媒内容</span></div>' +
      (phones.length ? '<div class="sx-casegrid">' + phones.join('') + '</div>' : '') +
      (tweets.length ? '<div class="sx-casegrid sx-casegrid--wx">' + tweets.join('') + '</div>' : '') +
      '</div>';
  }
  window.__socialCase = socialCase;

  /* ---------- 品牌自述（本人原文，逐字保留）+ 职责与分工 ---------- */
  function voiceBlock(b) {
    var lb = siteBrand(b.id);
    var p = lb && lb.profile;
    if (!p) return '';
    var arc = p.archive;
    var paras = [];
    var title = '';
    if (Array.isArray(arc)) { paras = arc; title = p.archiveTitle || ''; }
    else if (arc && typeof arc === 'object') { paras = arc.paragraphs || []; title = arc.title || ''; }
    paras = paras.filter(function (x) { return typeof x === 'string' && x.trim(); });
    if (!paras.length) return '';
    return '<section class="bx-voice" data-bx-voice="1">' +
      '<p class="bx-voicenote">BRAND VOICE / 品牌自述</p>' +
      (title ? '<h3 class="bx-voicetitle">' + esc(title) + '</h3>' : '') +
      '<div class="bx-voicegrid">' +
      '<div class="bx-voicebody">' + paras.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') + '</div>' +
      dutyBlock(b) +
      '</div></section>';
  }

  function dutyBlock(b) {
    var lb = siteBrand(b.id);
    var p = lb && lb.profile;
    var d = p && p.duties;
    if (!d) return '';
    var paras = d.paragraphs || [];
    var intro = d.intro || paras[0] || '';
    var team = (d.team || []).filter(function (t) {
      return typeof t === 'string' && t.trim() && intro.indexOf(t) < 0;
    });
    var bound = (d.boundary || []).filter(function (t) { return typeof t === 'string' && t.trim(); });
    var mine = d.mine || [];
    if (!intro && !mine.length && !team.length && !bound.length) return '';
    var mineHtml = '';
    if (mine.length && mine[0] && typeof mine[0] === 'object' && mine[0].k) {
      mineHtml = mine.map(function (g) {
        return '<div class="bx-dutygroup"><b>' + esc(g.k) + '</b><ul>' +
          (g.v || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
      }).join('');
    } else if (mine.length) {
      mineHtml = '<ul>' + mine.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    }
    var out = '<aside class="bx-duty"><h5>职责与分工 / ROLE &amp; SCOPE</h5>';
    if (intro) out += '<p class="bx-dutyintro">' + esc(intro) + '</p>';
    out += mineHtml;
    if (team.length) {
      out += '<div class="bx-dutyteam"><b>团队完成</b><ul>' +
        team.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    }
    if (bound.length) {
      out += '<div class="bx-dutyteam"><b>说明</b><ul>' +
        bound.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    }
    return out + '</aside>';
  }

  function html(b, m) {
    var ws = allWorks(b.id);
    var entries = sectionEntries(b.id);
    var projects = projectList(b.id);
    var tags = tagsFor(b.id);
    var autoSub = autoSubFor(b.id, entries);
    var out = '<div class="bx bx--hd">';
    var defs = sectionDefs(b.id), defsById = {};
    for (var di = 0; di < defs.length; di++) defsById[defs[di].id] = defs[di];
    var nav = entries.map(function (e) { return e.section; });   /* 数据里有作品的 section */
    if (socialData(b.id)) nav.push('campaign');
    if (projects.length) nav.push('projects');

    // 品牌首屏
    out += '<header class="bx-hero">' +
      '<div class="bx-hero-copy">' +
      '<p class="bx-eyebrow">' + esc(v2.heroKicker || 'BRAND / 品牌') + '</p>' +
      '<h3 class="bx-title">' + titleSpan(b.id, (siteBrand(b.id) || {}).name || m.name || b.name) + '<em>' + esc((siteBrand(b.id) || {}).en || m.en || b.en) + '</em></h3>' +
      '<p class="bx-one">' + esc(m.oneLiner || b.oneLiner) + '</p>' +
      '<div class="bx-meta"><span>' + esc(m.category || b.category) + '</span><span>' + esc(m.years || b.years) + '</span><span>' + esc(m.role || b.role || '品牌文案 / 内容策划') + '</span></div>' +
      (tags.length ? '<div class="bx-tags">' + tags.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
      '</div>' +
      (heroFor(b.id, m) ? '<figure class="bx-herofig"><img src="' + esc(heroFor(b.id, m)) + '" alt="' + esc((m.name || b.name) + ' 品牌视觉') + '" loading="eager" decoding="async"></figure>' : '') +
      '</header>';
    out = out.replace('class="bx-hero v2-hero"', 'class="bx-hero v2-hero' + (heroFor(b.id, m) ? '' : ' bx-hero--solo') + '"');

    // 品牌自述（原文）+ 职责与分工
    out += voiceBlock(b);

    // 页内导航（按实际存在的 section 动态生成）
    out += '<nav class="bx-nav" aria-label="页内导航">' +
      nav.map(function (key) { return '<button type="button" data-bx-jump="' + key + '">' + esc(key === 'campaign' ? ('传播语言 ' + (socialData(b.id) ? socialData(b.id).stats.total : '')) : navLabel(key, defsById[key])) + '</button>'; }).join('') +
      '</nav>';

    // 项目脊梁（静置大图）
    if (projects.length) {
      out += '<section class="bx-sec" id="bx-projects" data-bx-section="projects">' +
        secHead.apply(null, sectionLabel('projects', 0, defsById.projects)) +
        '<div class="bx-spine">' +
        projects.map(function (p) {
          return '<button type="button" class="bx-proj" data-project="' + esc(p.id) + '" aria-label="打开项目：' + esc(p.title) + '">' +
            '<span class="bx-projfig"><img src="' + esc(projectCoverFull(p)) + '" alt="' + esc(p.title) + '" loading="lazy" decoding="async"></span>' +
            '<span class="bx-badge bx-badge--proj">项目</span>' +
            '<span class="bx-projmeta"><b>' + esc(p.title) + '</b><em>' + esc(p.year) + '</em></span>' +
            '</button>';
        }).join('') +
        '</div></section>';
    }

    // 线上 / 线下 / 品牌（以及数据里将来的任何 section）：每个 sub 一条轨
    entries.forEach(function (entry, ei) {
      var sectionId = entry.section;
      var label = sectionLabel(sectionId, entry.order != null ? entry.order : ei, defsById[sectionId]);
      out += '<section class="bx-sec" id="bx-' + sectionId + '" data-bx-section="' + sectionId + '">' +
        secHead(label[0], label[1], label[2]) +
        entry.subs.map(function (sub) { return subItemHtml(sectionId, sub, autoSub); }).join('') +
        '</section>';
    });

    if (socialData(b.id)) out += socialSection(b.id);
    out += '<p class="bx-foot">个人交付：品牌文案撰写与内容策划；团队交付：视觉、拍摄、投放与门店执行。</p>';
    out += '</div>';
    return out;
  }

  /* ---------- 轨道交互 ---------- */
  function overlayOpen() {
    var ov = document.getElementById('ovl');
    var lb = document.getElementById('lb');
    var ix = document.getElementById('idx');
    var bovl = document.getElementById('bovl');
    var wdl = document.getElementById('wdl');
    var viewer = document.getElementById('wdlViewer');
    return (ov && ov.classList.contains('open')) ||
      (lb && lb.classList.contains('open')) ||
      (wdl && wdl.classList.contains('open')) ||
      (viewer && viewer.classList.contains('open')) ||
      (ix && ix.classList.contains('open')) ||
      !(bovl && bovl.classList.contains('open'));
  }

  function stop() {
    for (var i = 0; i < st.rails.length; i++) {
      try { st.rails[i].stop(); } catch (e) { }
    }
    st.rails = [];
    if (st.imgIO) { st.imgIO.disconnect(); st.imgIO = null; }
    if (st.secIO) { st.secIO.disconnect(); st.secIO = null; }
    closeDetail(true);
  }

  function initLazy(root) {
    var bovl = document.getElementById('bovl');
    if (!('IntersectionObserver' in window) || !bovl) return;
    if (st.imgIO) st.imgIO.disconnect();
    var io = new IntersectionObserver(function (ents) {
      for (var i = 0; i < ents.length; i++) {
        if (!ents[i].isIntersecting) continue;
        var img = ents[i].target;
        var src = img.getAttribute('data-src');
        if (src) {
          img.src = src;
          img.removeAttribute('data-src');
        }
        io.unobserve(img);
      }
    }, { root: bovl, rootMargin: '1200px 0px' });
    var imgs = root.querySelectorAll('img[data-src]');
    for (var i = 0; i < imgs.length; i++) io.observe(imgs[i]);
    st.imgIO = io;
  }

  function initSpy(root) {
    var bovl = document.getElementById('bovl');
    if (!('IntersectionObserver' in window) || !bovl) return;
    if (st.secIO) st.secIO.disconnect();
    var secs = root.querySelectorAll('[data-bx-section]');
    if (!secs.length) return;
    var io = new IntersectionObserver(function (ents) {
      for (var i = 0; i < ents.length; i++) {
        var e = ents[i];
        if (!e.isIntersecting) continue;
        var key = e.target.getAttribute('data-bx-section');
        var btns = root.querySelectorAll('[data-bx-jump]');
        for (var j = 0; j < btns.length; j++) {
          btns[j].classList.toggle('is-active', btns[j].getAttribute('data-bx-jump') === key);
        }
      }
    }, { root: bovl, rootMargin: '-24% 0px -62% 0px', threshold: 0 });
    for (var i = 0; i < secs.length; i++) io.observe(secs[i]);
    st.secIO = io;
  }

  function initAutoRail(rail) {
    var cards = rail.querySelectorAll('.bx-card');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    var track = rail.querySelector('.bx-track');
    if (!track) return;
    var n = cards.length;
    if (n < 4) return;                       /* 卡太少不值得循环（数量由数据决定） */
    var trackW = track.scrollWidth || 0;
    var viewW = rail.clientWidth || 0;
    /* 循环范围按数据算：至少铺满两屏，最多复制 3 份 */
    var copies = 1;
    if (trackW > 0 && viewW > 0) copies = Math.min(3, Math.max(1, Math.ceil((viewW * 2) / trackW)));
    var before = track.innerHTML;
    for (var cp = 0; cp < copies; cp++) track.insertAdjacentHTML('beforeend', before);
    var all = track.children;
    for (var i = n; i < all.length; i++) {
      var c = all[i];
      c.setAttribute('aria-hidden', 'true');
      c.setAttribute('tabindex', '-1');
      c.classList.add('bx-clone');
      var f = c.querySelectorAll('button,a');
      for (var j = 0; j < f.length; j++) f[j].setAttribute('tabindex', '-1');
    }
    rail.classList.add('is-auto');

    var target = 0, v = 0, visible = true, hoverTimer = 0, leaveTimer = 0;
    var manualUntil = 0, pausedByClick = false, raf = 0, last = 0, period = 0, pos = 0;

    function baseSpeed() {
      return (window.matchMedia && window.matchMedia('(max-width:900px)').matches) ? 20 : 22;
    }
    function measure() {
      if (track.children.length > n) {
        var p = track.children[n].offsetLeft - track.children[0].offsetLeft;
        period = p > 0 ? p : track.scrollWidth / 2;
      } else {
        period = track.scrollWidth / 2;
      }
    }
    function frame(ts) {
      var now = ts || (window.performance && performance.now ? performance.now() : Date.now());
      var dt = Math.min(64, now - (last || now)) / 1000;
      last = now;
      var sp = baseSpeed();
      if (target !== 0) target = sp;
      if (Math.abs(rail.scrollLeft - pos) > 2) pos = rail.scrollLeft;
      if (overlayOpen() || !visible || document.hidden) {
        v = 0;
        pos = rail.scrollLeft;
      } else if (now > manualUntil) {
        /* t4 F1：箭头点击只暂停 1.4s，到时恢复自动滚动（否则 target=0 会一直停住） */
        if (pausedByClick) { pausedByClick = false; target = sp; }
        v += (target - v) * 0.16;
        if (target === 0 && Math.abs(v) < 0.02) v = 0;
        pos += v * dt;
        if (period > 0 && pos >= period) pos -= period;
        if (pos < 0) pos = 0;
        rail.scrollLeft = pos;
      } else {
        v = 0;
        pos = rail.scrollLeft;
      }
      raf = requestAnimationFrame(frame);
    }
    function start() {
      if (raf) return;
      measure();
      pos = rail.scrollLeft;
      target = baseSpeed(); v = 0; last = 0;
      raf = requestAnimationFrame(frame);
    }
    function halt() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0; v = 0; target = 0;
    }
    function pauseNow() { target = 0; v = 0; pos = rail.scrollLeft; }
    function resumeLater() {
      clearTimeout(leaveTimer);
      leaveTimer = setTimeout(function () { target = baseSpeed(); }, 600);
    }

    rail.addEventListener('pointerenter', function () {
      clearTimeout(leaveTimer);
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(pauseNow, 300);
    });
    rail.addEventListener('pointerleave', function () {
      clearTimeout(hoverTimer);
      clearTimeout(leaveTimer);
      leaveTimer = setTimeout(function () { target = baseSpeed(); }, 600);
    });
    rail.addEventListener('focusin', function () {
      clearTimeout(leaveTimer);
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(pauseNow, 300);
    });
    rail.addEventListener('focusout', function () {
      clearTimeout(hoverTimer);
      clearTimeout(leaveTimer);
      leaveTimer = setTimeout(function () { target = baseSpeed(); }, 600);
    });
    rail.addEventListener('pointerdown', function () {
      clearTimeout(leaveTimer);
      target = 0; v = 0; pos = rail.scrollLeft;
    }, { passive: true });
    rail.addEventListener('pointerup', resumeLater, { passive: true });
    rail.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        manualUntil = (window.performance && performance.now ? performance.now() : Date.now()) + 900;
        v = 0; pos = rail.scrollLeft;
      }
    }, { passive: true });
    window.addEventListener('resize', function () { measure(); }, { passive: true });

    var io = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(function (ents) {
        visible = ents[0] ? ents[0].isIntersecting : true;
      }, { root: document.getElementById('bovl'), threshold: 0.01 });
      io.observe(rail);
    }
    function onResize() { measure(); }
    window.addEventListener('resize', onResize, { passive: true });
    /* t2：点箭头时暂停自动滚动，避免自动播放与手动翻页互相抢滚动 */
    if (rail.parentNode) {
      var hBtns = rail.parentNode.querySelectorAll('.bx-subhead [data-bx-dir]');
      for (var hi = 0; hi < hBtns.length; hi++) {
        hBtns[hi].addEventListener('click', function () {
          manualUntil = ((window.performance && performance.now) ? performance.now() : Date.now()) + 1400;
          pausedByClick = true;
          target = 0; v = 0; pos = rail.scrollLeft;
        });
      }
    }
    start();
    st.rails.push({ stop: function () {
      halt(); clearTimeout(hoverTimer); clearTimeout(leaveTimer);
      if (io) io.disconnect();
      window.removeEventListener('resize', onResize);
    } });
  }

  function initManualRail(rail) {
    var head = rail.parentNode ? rail.parentNode.querySelector('.bx-subhead') : null;
    function step(dir) {
      /* t2：按「下一张卡片」的实际 offset 滚动（等高不等宽轨道），并保留 16px 前一张露边 */
      var cards = rail.querySelectorAll('.bx-card');
      if (!cards.length) return;
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var rect = rail.getBoundingClientRect();
      var cur = rail.scrollLeft;
      var idx = cards.length - 1;
      for (var i = 0; i < cards.length; i++) {
        var off = cards[i].getBoundingClientRect().left - rect.left + cur;
        if (off >= cur - 8) { idx = i; break; }
      }
      var next = Math.max(0, Math.min(cards.length - 1, idx + dir));
      var target = cards[next].getBoundingClientRect().left - rect.left + cur;
      if (dir > 0) target -= 16;
      var max = Math.max(0, rail.scrollWidth - rail.clientWidth);
      target = Math.max(0, Math.min(max, target));
      rail.scrollTo({ left: target, behavior: reduce ? 'auto' : 'smooth' });
    }
    if (head) {
      var btns = head.querySelectorAll('[data-bx-dir]');
      for (var i = 0; i < btns.length; i++) {
        btns[i].addEventListener('click', function (e) {
          e.preventDefault();
          step(parseInt(this.getAttribute('data-bx-dir'), 10) || 1);
        });
      }
    }
    // 鼠标拖拽（触屏走原生滚动）
    var down = false, startX = 0, startLeft = 0, dragged = false;
    rail.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch') return;
      down = true; dragged = false; startX = e.clientX; startLeft = rail.scrollLeft;
      rail.classList.add('is-dragging');
    });
    rail.addEventListener('pointermove', function (e) {
      if (!down) return;
      var dx = e.clientX - startX;
      if (Math.abs(dx) > 5) dragged = true;
      rail.scrollLeft = startLeft - dx;
    });
    function up() {
      if (!down) return;
      down = false;
      rail.classList.remove('is-dragging');
      if (dragged) {
        rail.setAttribute('data-dragged', '1');
        setTimeout(function () { rail.removeAttribute('data-dragged'); }, 30);
      }
    }
    rail.addEventListener('pointerup', up);
    rail.addEventListener('pointerleave', up);
    rail.addEventListener('pointercancel', up);
    rail.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        step(e.key === 'ArrowLeft' ? -1 : 1);
      }
    });
  }

  function initRails(root) {
    var rails = root.querySelectorAll('[data-bx-rail]');
    for (var i = 0; i < rails.length; i++) {
      var rail = rails[i];
      if (rail.getAttribute('data-bx-auto') === '1') initAutoRail(rail);
      initManualRail(rail);
    }
  }

  /* ---------- 详情：三种弹层 ---------- */
  function wdlEls() {
    return {
      wdl: document.getElementById('wdl'),
      body: document.getElementById('wdlBody'),
      counter: document.getElementById('wdlCounter'),
      back: document.getElementById('wdlBack'),
      close: document.getElementById('wdlClose'),
      viewer: document.getElementById('wdlViewer'),
      vImg: document.getElementById('wdlViewerImg'),
      vCap: document.getElementById('wdlViewerCap'),
      vCount: document.getElementById('wdlViewerCount'),
      vClose: document.getElementById('wdlViewerClose'),
      vPrev: document.getElementById('wdlViewerPrev'),
      vNext: document.getElementById('wdlViewerNext')
    };
  }

  function setBovlInert(on) {
    var bovl = document.getElementById('bovl');
    if (!bovl) return;
    if (on) {
      bovl.inert = true;
      bovl.setAttribute('aria-hidden', 'true');
    } else {
      bovl.inert = false;
      bovl.setAttribute('aria-hidden', 'false');
    }
  }

  function openShell(trigger) {
    var el = wdlEls();
    D.trigger = trigger || document.activeElement;
    if (!D.open) {
      D.savedTitle = document.title;
      D.scrolls = [];
      var rails = document.querySelectorAll('[data-bx-rail]');
      for (var i = 0; i < rails.length; i++) D.scrolls.push([rails[i], rails[i].scrollLeft]);
    }
    D.open = true;
    setBovlInert(true);
    el.wdl.classList.add('open');
    el.wdl.setAttribute('aria-hidden', 'false');
    el.wdl.inert = false;
    document.body.style.overflow = 'hidden';
    setTimeout(function () { if (el.close) el.close.focus(); }, 30);
  }

  function closeShell() {
    var el = wdlEls();
    closeViewer(true);
    D.open = false;
    el.wdl.classList.remove('open');
    el.wdl.setAttribute('aria-hidden', 'true');
    el.wdl.inert = true;
    setBovlInert(false);
    if (D.savedTitle) document.title = D.savedTitle;
    if (D.trigger && D.trigger.focus) {
      try { D.trigger.focus({ preventScroll: true }); } catch (e) { D.trigger.focus(); }
    }
    for (var i = 0; i < D.scrolls.length; i++) D.scrolls[i][0].scrollLeft = D.scrolls[i][1];
    D.scrolls = [];
    D.trigger = null;
    D.work = null; D.project = null; D.stack = [];
  }

  function closeDetail(force) {
    if (D.viewer) closeViewer(true);
    if (!D.open) return;
    if (!force && D.stack.length) {
      var prev = D.stack.pop();
      var t = D.trigger;
      D.kind = prev.kind; D.work = prev.work; D.project = prev.project; D.trigger = prev.trigger || t;
      if (D.kind === 'project') renderProject(D.project);
      else renderWork(D.work, true);
      return;
    }
    closeShell();
  }

  function subMetaFor(w) {
    var d = index();
    var defs = (d && d.sections && d.sections[w.brand]) || [];
    for (var i = 0; i < defs.length; i++) {
      if (defs[i].id !== w.section) continue;
      var subs = defs[i].subs || [];
      for (var j = 0; j < subs.length; j++) {
        if (subs[j].id === w.sub) return {
          sectionTitle: defs[i].title || w.section, sectionEn: defs[i].en || '',
          title: subs[j].title || w.sub, en: subs[j].en || ''
        };
      }
      return { sectionTitle: defs[i].title || w.section, sectionEn: defs[i].en || '', title: w.sub, en: '' };
    }
    return { sectionTitle: w.section, sectionEn: '', title: w.sub, en: '' };
  }

  function workContext(w) {
    var entries = sectionEntries(w.brand);
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].section !== w.section) continue;
      for (var j = 0; j < entries[i].subs.length; j++) {
        var s = entries[i].subs[j];
        if (s.id !== w.sub) continue;
        return { index: s.works.indexOf(w), total: s.works.length, sub: s };
      }
    }
    return { index: 0, total: 1, sub: null };
  }

  function imageListFor(w) {
    var list = [];
    for (var i = 0; i < w.images.length; i++) {
      var im = w.images[i];
      if (im.tiles && im.tiles.length) {
        for (var k = 0; k < im.tiles.length; k++) {
          list.push({ src: im.tiles[k].src, w: im.tiles[k].w, h: im.tiles[k].h, page: i + 1, tile: k + 1, tiles: im.tiles.length,
                      alt: w.title + ' · 长图 ' + (i + 1) + ' / ' + (k + 1),
                      cap: w.title + ' · 第 ' + (i + 1) + ' 张 · 切片 ' + (k + 1) + '/' + im.tiles.length });
        }
      } else {
        list.push({ src: im.full || im.view, w: im.w, h: im.h, page: i + 1,
                    alt: w.title + ' · ' + (i + 1) + ' / ' + w.images.length,
                    cap: w.title + ' · ' + (i + 1) + ' / ' + w.images.length });
      }
    }
    return list;
  }

  /* 长图判定：切片图，或高宽比 > 3。详情里这类图必须完整呈现，不能裁切或压扁。 */
  function isTallImage(im) {
    if (!im) return false;
    if (im.tiles && im.tiles.length) return true;
    var w = im.w || 0, h = im.h || 0;
    return w > 0 && (h / w) > 3;
  }

  function tallFigHtml(im, vi, title) {
    return '<button type="button" class="wdl-longfig" data-wdl-img="' + vi + '" aria-label="查看第 ' + (vi + 1) + ' 张（完整长图）">' +
      '<img src="' + esc(im.full || im.view) + '" alt="' + esc(title + ' ' + (vi + 1)) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"></button>';
  }

  function detailVariant(w) {
    var hasTiles = false;
    for (var i = 0; i < w.images.length; i++) if (w.images[i].tiles) hasTiles = true;
    if (w.sub === 'brand-kv') return 'kv';   /* t66：KV 单列原比例阅读 */
    if (hasTiles || w.shape === 'long') return 'long';
    if (w.kind === 'single') return 'single';
    if (w.sub === 'wechat') {
      /* 公众号长图阅读：含长图就整幅连续呈现 */
      for (var j = 0; j < w.images.length; j++) if (isTallImage(w.images[j])) return 'long';
    }
    if (w.sub === 'material' && w.count > 6) return 'book';   /* t47：多页菜单按页顺序、保原比例 */
    if (w.sub === 'xhs') return 'xhs';
    if (w.sub === 'menu') return 'menu';
    if (w.sub === 'brand-book') return 'book';
    if (w.section === 'offline') return 'series';
    return 'grid';
  }

  function galleryHtml(w, variant) {
    var imgs = w.images;
    var out = '', i, im, src, label;
    if (variant === 'single') {
      im = imgs[0];
      src = im.full || im.view;
      return '<div class="wdl-gallery wdl-gallery--single">' +
        '<button type="button" class="wdl-figure wdl-figure--single" data-wdl-img="0" aria-label="查看大图">' +
        '<img src="' + esc(src) + '" alt="' + esc(w.title) + '"' + dimAttr(im) + ' loading="eager" decoding="async"></button>' +
        '<p class="wdl-figcap">双击可缩放</p></div>';
    }
    if (variant === 'kv') {
      out += '<div class="wdl-gallery wdl-gallery--kv">';
      for (i = 0; i < imgs.length; i++) {
        im = imgs[i];
        out += '<button type="button" class="wdl-kvfig" data-wdl-img="' + i + '" aria-label="查看第 ' + (i + 1) + ' 张"><img src="' + esc(im.full || im.view) + '" alt="' + esc(w.title + ' ' + (i + 1)) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"><span class="wdl-cellno">' + pad(i + 1) + '</span></button>';
      }
      out += '</div>';
      return out;
    }
    if (variant === 'long') {
      out += '<div class="wdl-gallery wdl-gallery--long">';
      var vi = 0;
      for (i = 0; i < imgs.length; i++) {
        im = imgs[i];
        if (im.tiles && im.tiles.length) {
          out += '<div class="wdl-longset">';
          for (var k = 0; k < im.tiles.length; k++) {
            out += '<button type="button" class="wdl-longtile" data-wdl-img="' + (vi + k) + '" aria-label="查看第 ' + (i + 1) + ' 张切片 ' + (k + 1) + '"><img src="' + esc(im.tiles[k].src) + '" alt="' + esc(w.title) + ' ' + (i + 1) + '-' + (k + 1) + '"' + dimAttr(im.tiles[k]) + ' loading="lazy" decoding="async"></button>';
          }
          vi += im.tiles.length;
          out += '</div>';
        } else {
          out += '<button type="button" class="wdl-longfig" data-wdl-img="' + vi + '" aria-label="查看第 ' + (i + 1) + ' 张（完整长图）"><img src="' + esc(im.full || im.view) + '" alt="' + esc(w.title) + ' ' + (i + 1) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"></button>';
          vi += 1;
        }
      }
      out += '</div>';
      return out;
    }
    out += '<div class="wdl-gallery wdl-gallery--' + variant + '">';
    if (variant === 'xhs') {
      for (i = 0; i < imgs.length; i++) {
        im = imgs[i];
        if (isTallImage(im)) { out += tallFigHtml(im, i, w.title); continue; }
        out += '<button type="button" class="wdl-cell" data-wdl-img="' + i + '"><img src="' + esc(im.full || im.view) + '" alt="' + esc(w.title) + ' ' + (i + 1) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"><span class="wdl-cellno">' + pad(i + 1) + '</span></button>';
      }
    } else if (variant === 'menu') {
      for (i = 0; i < imgs.length; i++) {
        im = imgs[i];
        out += '<button type="button" class="wdl-page" data-wdl-img="' + i + '"><img src="' + esc(im.full || im.view) + '" alt="' + esc(w.title) + ' ' + (i + 1) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"><span class="wdl-pageno">P.' + pad(i + 1) + '/' + pad(imgs.length) + '</span></button>';
      }
    } else if (variant === 'book') {
      if (imgs.length) {
        im = imgs[0];
        out += '<div class="wdl-bookcover"><button type="button" class="wdl-bookpage" data-wdl-img="0"><img src="' + esc(im.full || im.view) + '" alt="' + esc(w.title) + ' 封面"' + dimAttr(im) + ' loading="lazy" decoding="async"><span class="wdl-pageno">P.' + pad(1) + '</span></button></div>';
      }
      for (i = 1; i < imgs.length; i += 2) {
        out += '<div class="wdl-spread">';
        for (var j = 0; j < 2 && i + j < imgs.length; j++) {
          im = imgs[i + j];
          out += '<button type="button" class="wdl-bookpage" data-wdl-img="' + (i + j) + '"><img src="' + esc(im.full || im.view) + '" alt="' + esc(w.title) + ' ' + (i + j + 1) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"><span class="wdl-pageno">P.' + pad(i + j + 1) + '</span></button>';
        }
        out += '</div>';
      }
    } else {
      // series / grid：等高行，按原比例；长图整幅呈现，不裁切、不压扁
      for (i = 0; i < imgs.length; i++) {
        im = imgs[i];
        if (isTallImage(im)) { out += tallFigHtml(im, i, w.title); continue; }
        out += '<button type="button" class="wdl-cell' + (variant === 'series' ? ' wdl-cell--series' : '') + '" data-wdl-img="' + i + '"><img src="' + esc(im.full || im.view) + '" alt="' + esc(w.title) + ' ' + (i + 1) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"><span class="wdl-cellno">' + pad(i + 1) + '</span></button>';
      }
    }
    out += '</div>';
    return out;
  }

  /* V3 公众号文章详情：单列纵向长图（480–680px），按真实顺序、不裁切、可放大 */
  function articleGalleryHtml(w) {
    var out = '<div class="wdl-gallery wdl-gallery--article">', vi = 0;
    for (var i = 0; i < w.images.length; i++) {
      var im = w.images[i];
      if (im.tiles && im.tiles.length) {
        out += '<div class="wdl-artfig">';
        for (var k = 0; k < im.tiles.length; k++) {
          out += '<button type="button" class="wdl-artimg" data-wdl-img="' + vi + '" aria-label="查看大图"><img src="' + esc(im.tiles[k].src) + '" alt="' + esc(w.title) + '" loading="lazy" decoding="async"></button>';
          vi++;
        }
        out += '</div>';
      } else {
        out += '<button type="button" class="wdl-artimg" data-wdl-img="' + vi + '" aria-label="查看大图"><img src="' + esc(im.full || im.view) + '" alt="' + esc(w.title + ' ' + (i + 1)) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"></button>';
        vi++;
      }
    }
    return out + '</div>';
  }
  function articlePart(w) {
    var onlyCover = w.images.length === 1 && !isTallImage(w.images[0]);
    if (onlyCover && w.url) return '';   /* 只有封面无长图：只给原文链接，不生成空白详情 */
    return articleGalleryHtml(w);
  }

  function renderWork(w, keepScroll) {
    var el = wdlEls();
    var meta = subMetaFor(w);
    var ctx = workContext(w);
    var isSocial = w.type === 'xhs' || w.type === 'wechat';
    var isWx = w.sub === 'wechat';
    var variant = isSocial ? (w.type === 'xhs' ? 'xhs'
      : (function () { for (var i = 0; i < w.images.length; i++) if (isTallImage(w.images[i])) return 'long'; return 'grid'; })())
      : detailVariant(w);
    var brand = (brandMeta(w.brand) || {});
    var project = w.projectId ? findProject(w.projectId) : null;
    var summary = w.summary || w.desc || '';
    var bodyText = (w.body && w.body !== summary) ? w.body : '';
    el.counter.textContent = pad(ctx.index + 1) + ' / ' + pad(ctx.total);
    el.back.textContent = D.stack.length ? '← 返回项目' : '← 返回品牌';
    var metaSpans =
      (w.date ? '<span>' + esc(w.date) + '</span>' : '') +
      (w.theme ? '<span>' + esc(w.theme) + '</span>' : '') +
      (w.role ? '<span>' + esc(w.role) + '</span>' : '') +
      (project ? '<button type="button" class="wdl-projtag" data-open-project="' + esc(project.id) + '">项目：' + esc(project.title) + ' ↗</button>' : '');
    el.body.classList.toggle('wdl--wx', !!isWx);
    el.body.innerHTML =
      '<header class="wdl-head">' +
      '<p class="wdl-kicker">' + esc(brand.en || w.brand) + ' · ' + esc(meta.sectionTitle) + ' / ' + esc(meta.title) + (meta.en ? ' · ' + esc(meta.en) : '') + '</p>' +
      '<h2 id="wdlTitle">' + esc(w.title) + '</h2>' +
      (summary && !isSocial ? '<p class="wdl-lead">' + esc(summary) + '</p>' : '') +
      (bodyText ? '<div class="wdl-bodytext">' + bodyText.split(/\n{2,}|\n/).filter(function (x) { return x.trim(); })
        .map(function (x) { return '<p>' + esc(x.trim()) + '</p>'; }).join('') + '</div>' : '') +
      '<div class="wdl-meta">' + metaSpans + '</div>' +
      (isSocial && w.url ? '<p class="wdl-outlink"><a href="' + esc(w.url) + '" target="_blank" rel="noopener">查看原文 ↗</a></p>' : '') +
      '</header>' +
      (isWx ? articlePart(w) : galleryHtml(w, variant));
    if (!keepScroll) el.body.parentNode.scrollTop = 0;
  }

  function projectGroups(p) {
    var ws = [];
    for (var i = 0; i < (p.workIds || []).length; i++) {
      var w = findWork(p.workIds[i]);
      if (w) ws.push(w);
    }
    var groups = [];
    ['online', 'offline', 'brand', 'campaign'].forEach(function (sec) {
      var sw = ws.filter(function (w) { return w.section === sec; });
      if (!sw.length) return;
      var subs = [], seen = {};
      sw.forEach(function (w) {
        if (seen[w.sub]) return;
        seen[w.sub] = 1;
        var list = sw.filter(function (x) { return x.sub === w.sub; });
        var meta = subMetaFor(w);
        subs.push({ id: w.sub, title: meta.title, en: meta.en, works: list });
      });
      groups.push({ section: sec, works: sw, subs: subs });
    });
    return groups;
  }

  function renderProject(p) {
    var el = wdlEls();
    var b = brandMeta(p.brand) || {};
    var works = [];
    for (var i = 0; i < (p.workIds || []).length; i++) { var w0 = findWork(p.workIds[i]); if (w0) works.push(w0); }
    var groups = projectGroups(p);
    var roles = [], credits = [];
    works.forEach(function (w) {
      if (w.role && roles.indexOf(w.role) < 0) roles.push(w.role);
      if (w.credit && credits.indexOf(w.credit) < 0) credits.push(w.credit);
    });
    var list = projectList(p.brand);
    var pos = 0;
    for (var k = 0; k < list.length; k++) if (list[k].id === p.id) pos = k;
    var prev = list[(pos - 1 + list.length) % list.length];
    var next = list[(pos + 1) % list.length];
    el.counter.textContent = pad(pos + 1) + ' / ' + pad(list.length);
    el.back.textContent = D.stack.length ? '← 返回作品' : '← 返回品牌';
    var secs = [];
    var n = 0;
    function sno() { n += 1; return pad(n); }
    secs.push('<section class="wdl-sec"><h3><span>' + sno() + '</span> 项目摘要</h3><p>' + esc(p.summary || '—') + '</p></section>');
    secs.push('<section class="wdl-sec"><h3><span>' + sno() + '</span> 作品清单</h3>' +
      groups.map(function (g) {
        return '<div class="wdl-group"><p class="wdl-grouplabel">' + esc(g.subs.map(function (s) { return s.title; }).join(' / ')) + '</p>' +
          '<div class="wdl-projgrid">' + g.works.map(function (w) {
            return '<button type="button" class="wdl-projcard" data-work="' + esc(w.id) + '" aria-label="查看作品：' + esc(w.title) + '">' +
              '<span class="wdl-projfig"><img src="' + esc(w.cover) + '" alt="' + esc(w.title) + '" loading="lazy" decoding="async"></span>' +
              '<span class="wdl-projcap"><b>' + esc(w.title) + '</b></span></button>';
          }).join('') + '</div></div>';
      }).join('') + '</section>');
    var strip = socialStripFor(p);
    if (strip) secs.push('<section class="wdl-sec"><h3><span>' + sno() + '</span> 社媒内容</h3>' + strip + '</section>');
    secs.push('<section class="wdl-sec"><h3><span>' + sno() + '</span> 职责与署名</h3>' +
      (roles.length ? '<p><b>负责范围：</b>' + esc(roles.join('；')) + '</p>' : '') +
      (credits.length ? '<p class="wdl-note">' + esc(credits.join('；')) + '</p>' : '') +
      '<p class="wdl-note">部分作品图片为脱敏后的公开版本。</p></section>');
    secs.push('<section class="wdl-sec"><h3><span>' + sno() + '</span> 相邻项目</h3><div class="wdl-adj">' +
      (prev && prev.id !== p.id ? '<button type="button" class="wdl-adjbtn" data-proj-prev="' + esc(prev.id) + '"><img src="' + esc(projectCoverFull(prev)) + '" alt="" loading="lazy" decoding="async"><span>← ' + esc(prev.title) + '</span></button>' : '<span></span>') +
      (next && next.id !== p.id ? '<button type="button" class="wdl-adjbtn" data-proj-next="' + esc(next.id) + '"><img src="' + esc(projectCoverFull(next)) + '" alt="" loading="lazy" decoding="async"><span>' + esc(next.title) + ' →</span></button>' : '<span></span>') +
      '</div></section>');
    el.body.innerHTML =
      '<header class="wdl-projhero">' +
      '<figure class="wdl-projcover"><img src="' + esc(projectCoverFull(p)) + '" alt="' + esc(p.title) + '" loading="eager" decoding="async"></figure>' +
      '<p class="wdl-kicker">' + esc(b.en || p.brand) + ' · 项目</p>' +
      '<h2 id="wdlTitle">' + esc(p.title) + '</h2>' +
      '<p class="wdl-lead">' + esc(p.summary || '') + '</p>' +
      '<div class="wdl-metagrid"><div><b>品牌</b><span>' + esc(b.name || p.brand) + '</span></div>' +
      '<div><b>年份</b><span>' + esc(p.year || '—') + '</span></div>' +
      '<div><b>作品</b><span>' + works.length + ' 件</span></div>' +
      '<div><b>图片</b><span>' + works.reduce(function (n2, w) { return n2 + (w.count || 0); }, 0) + ' 图</span></div></div>' +
      '</header>' + secs.join('');
    el.body.parentNode.scrollTop = 0;
  }

  function openWorkDetail(w, trigger, fromStack) {
    if (!w) return;
    if (fromStack && D.open) {
      D.stack.push({ kind: D.kind, work: D.work, project: D.project, trigger: D.trigger });
    }
    D.kind = 'work'; D.work = w; D.project = null;
    if (!D.open) openShell(trigger); else D.trigger = D.trigger || trigger;
    renderWork(w);
  }

  function openProjectDetail(p, trigger) {
    if (!p) return;
    D.kind = 'project'; D.project = p; D.work = null;
    if (!D.open) openShell(trigger); else D.trigger = D.trigger || trigger;
    renderProject(p);
  }

  function openViewer(list, idx, trigger) {
    var el = wdlEls();
    if (!el.viewer || !list.length) return;
    D.vList = list; D.vIndex = idx; D.vTrigger = trigger || document.activeElement; D.viewer = true;
    setViewer();
    el.viewer.classList.add('open');
    el.viewer.setAttribute('aria-hidden', 'false');
    el.viewer.inert = false;
    setTimeout(function () { if (el.vClose) el.vClose.focus(); }, 20);
  }

  function setViewer() {
    var el = wdlEls();
    var it = D.vList[D.vIndex];
    if (!it) return;
    el.vImg.src = it.src;
    el.vImg.alt = it.alt || '';
    el.vImg.classList.remove('is-zoomed');
    el.vImg.style.transformOrigin = '';
    /* 长图按原始尺寸显示并允许纵向滚动，不压扁 */
    var tall = !!(it.h && it.w && (it.h / it.w) > 2.5);
    if (el.viewer) el.viewer.classList.toggle('is-tall', tall);
    el.vCap.textContent = it.cap || '';
    el.vCount.textContent = pad(D.vIndex + 1) + ' / ' + pad(D.vList.length);
    var multi = D.vList.length > 1;
    el.vPrev.style.visibility = multi ? 'visible' : 'hidden';
    el.vNext.style.visibility = multi ? 'visible' : 'hidden';
  }

  function stepViewer(d) {
    if (!D.viewer || D.vList.length < 2) return;
    D.vIndex = (D.vIndex + d + D.vList.length) % D.vList.length;
    setViewer();
  }

  function closeViewer(force) {
    var el = wdlEls();
    if (!D.viewer) return;
    D.viewer = false;
    if (el.viewer) {
      el.viewer.classList.remove('open');
      el.viewer.setAttribute('aria-hidden', 'true');
      el.viewer.inert = true;
    }
    if (!force && D.vTrigger && D.vTrigger.focus) D.vTrigger.focus();
    D.vTrigger = null;
  }

  function openViewerForWork(w, idx, trigger) {
    var list = imageListFor(w);
    if (!list.length) return;
    var i = Math.max(0, Math.min(idx, list.length - 1));
    openViewer(list, i, trigger);
  }

  function bindDetail() {
    var el = wdlEls();
    if (!el.wdl || el.wdl.getAttribute('data-bound') === '1') return;
    el.wdl.setAttribute('data-bound', '1');
    el.close.addEventListener('click', function () { closeShell(); });
    el.back.addEventListener('click', function () { closeDetail(false); });
    el.wdl.addEventListener('click', function (e) {
      var t = e.target;
      var close = t.closest ? t.closest('[data-wdl-close]') : null;
      if (close) { closeDetail(false); return; }
      var img = t.closest ? t.closest('[data-wdl-img]') : null;
      if (img && D.work) {
        var idx = parseInt(img.getAttribute('data-wdl-img'), 10);
        openViewerForWork(D.work, isNaN(idx) ? 0 : idx, img);
        return;
      }
      var pw = t.closest ? t.closest('[data-work]') : null;
      if (pw && D.kind === 'project') {
        var w = findWork(pw.getAttribute('data-work'));
        if (w) openWorkDetail(w, pw, true);
        return;
      }
      var op = t.closest ? t.closest('[data-open-project]') : null;
      if (op) {
        var pr = findProject(op.getAttribute('data-open-project'));
        if (pr) {
          D.stack.push({ kind: D.kind, work: D.work, project: D.project, trigger: D.trigger });
          D.kind = 'project'; D.project = pr; D.work = null;
          renderProject(pr);
        }
        return;
      }
      var pp = t.closest ? t.closest('[data-proj-prev],[data-proj-next]') : null;
      if (pp) {
        var pid = pp.getAttribute('data-proj-prev') || pp.getAttribute('data-proj-next');
        var p = findProject(pid);
        if (p) openProjectDetail(p, pp);
      }
    });
    el.viewer.addEventListener('click', function (e) {
      if (e.target === el.viewer) closeViewer();
    });
    el.vClose.addEventListener('click', function () { closeViewer(); });
    el.vPrev.addEventListener('click', function () { stepViewer(-1); });
    el.vNext.addEventListener('click', function () { stepViewer(1); });
    el.vImg.addEventListener('dblclick', function (e) {
      var zoomed = el.vImg.classList.toggle('is-zoomed');
      if (zoomed) {
        var r = el.vImg.getBoundingClientRect();
        var x = ((e.clientX - r.left) / r.width) * 100;
        var y = ((e.clientY - r.top) / r.height) * 100;
        el.vImg.style.transformOrigin = x + '% ' + y + '%';
      } else {
        el.vImg.style.transformOrigin = '';
      }
    });
  }

  /* 键盘：ESC 只关最上层；viewer 左右切图。捕获阶段先于页面的 ESC 处理。 */
  function onKey(e) {
    var el = wdlEls();
    if (e.key === 'Escape') {
      if (D.viewer) { e.preventDefault(); e.stopImmediatePropagation(); closeViewer(); return; }
      if (D.open) { e.preventDefault(); e.stopImmediatePropagation(); closeDetail(false); return; }
      return;
    }
    if (D.viewer && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault(); e.stopImmediatePropagation();
      stepViewer(e.key === 'ArrowLeft' ? -1 : 1);
      return;
    }
    if (!D.open || e.key !== 'Tab') return;
    var root = D.viewer ? el.viewer : el.wdl;
    if (!root) return;
    var f = root.querySelectorAll('a[href],button,[tabindex]:not([tabindex="-1"]),input,select,textarea');
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function bind(root, b) {
    root.addEventListener('click', function (e) {
      var t = e.target;
      var j = t.closest ? t.closest('[data-bx-jump]') : null;
      if (j) { e.preventDefault(); jump(j.getAttribute('data-bx-jump')); return; }
      var arrow = t.closest ? t.closest('[data-bx-dir]') : null;
      if (arrow) return; /* 由 initManualRail 处理 */
      var p = t.closest ? t.closest('[data-project]') : null;
      if (p) {
        e.preventDefault();
        openProjectDetail(findProject(p.getAttribute('data-project')), p);
        return;
      }
      var w = t.closest ? t.closest('[data-work]') : null;
      if (w) {
        var rail = w.closest ? w.closest('[data-bx-rail]') : null;
        if (rail && rail.getAttribute('data-dragged') === '1') { e.preventDefault(); return; }
        e.preventDefault();
        openWorkDetail(findWork(w.getAttribute('data-work')), w);
      }
    });
  }

  function jump(key, instant) {
    var bovl = document.getElementById('bovl');
    var el = document.getElementById('bx-' + key);
    if (!bovl || !el) return false;
    var top = el.getBoundingClientRect().top - bovl.getBoundingClientRect().top + bovl.scrollTop - 112;
    bovl.scrollTo({ top: Math.max(0, top), behavior: instant ? 'auto' : 'smooth' });
    if (st.current) {
      history.replaceState({ overlay: { type: 'brand', slug: st.current, section: key } }, '', '#brand/' + st.current + '/' + key);
    }
    return true;
  }

  function render(b) {
    var d = index();
    var m = brandMeta(b.id);
    if (!d || !m) return false;
    var bovl = document.getElementById('bovl');
    var prof = document.getElementById('bovlProfile');
    if (!bovl || !prof) return false;

    closeDetail(true);
    stop();
    st.current = b.id;
    bovl.classList.add('is-exhibition');
    bovl.classList.remove('is-profile');
    bovl.classList.toggle('is-v2', isV2(b));
    bovl.classList.toggle('is-70plus', b.id === '70plus');
    var bnBack = bovl.querySelector('.bnav a[href="#brands"]');
    if (bnBack) bnBack.textContent = b.id === '70plus' ? '返回目录' : '全部品牌';
    bovl.setAttribute('aria-labelledby', 'bovlName');
    var lbx = siteBrand(b.id) || {};
    document.getElementById('bovlKicker').textContent = (lbx.v2 && lbx.v2.pageLabel) || ('BRANDS / ' + (m.en || b.en));
    document.getElementById('bovlName').textContent = (m.name || b.name) + ' / ' + (m.en || b.en);

    var clr = ['bovlOne', 'bovlFacts', 'bovlIntro', 'bovlCases', 'bovlTpx', 'bovlBound', 'bovlVis'];
    for (var i = 0; i < clr.length; i++) {
      var el = document.getElementById(clr[i]);
      if (!el) continue;
      if (el.tagName === 'P') el.textContent = ''; else el.innerHTML = '';
    }
    var cs = document.getElementById('bovlCasesSec');
    var ts = document.getElementById('bovlTpxSec');
    if (cs) cs.style.display = 'none';
    if (ts) ts.style.display = 'none';

    prof.innerHTML = isV2(b) ? htmlV2(b, m) : html(b, m);
    if (!st.bound) { bind(prof, b); bindDetail(); document.addEventListener('keydown', onKey, true); st.bound = true; }
    initRails(prof);
    initLazy(prof);
    initSpy(prof);
    layoutFewRows(prof);
    if (!st.fewBound) {
      st.fewBound = true;
      window.addEventListener('resize', function () { scheduleFewRows(); }, { passive: true });
    }
    setTimeout(function () { scheduleFewRows(prof); }, 140);
    bovl.scrollTop = 0;
    return true;
  }

  function reset() {
    closeDetail(true);
    stop();
    st.current = null;
    var bovl = document.getElementById('bovl');
    if (bovl) { bovl.classList.remove('is-exhibition'); bovl.classList.remove('is-v2'); bovl.classList.remove('is-70plus'); }
    var bnBack = document.querySelector('#bovl .bnav a[href="#brands"]');
    if (bnBack) bnBack.textContent = '全部品牌';
  }

  function sectionKey(raw) {
    if (!raw) return null;
    var s = String(raw).replace(/^#/, '');
    if (s.indexOf('bx-') === 0) s = s.slice(3);
    if (s === 'projects' || s === 'online' || s === 'offline' || s === 'brand') return s;
    if (s.indexOf('g-') === 0) {
      var k = s.slice(2);
      if (/online|wechat|xhs|platform|mini|ecommerce/.test(k)) return 'online';
      if (/offline|poster|store|merch|expo/.test(k)) return 'offline';
      if (/brand|archive|product/.test(k)) return 'brand';
      if (/marketing|opening|launch|festival|campaign/.test(k)) return 'projects';
      return 'projects';
    }
    if (/brand|archive|product|language/.test(s)) return 'brand';
    if (/campaign|marketing|opening|launch|festival/.test(s)) return 'projects';
    return null;
  }

  function anchor(raw) {
    var rid = railId(raw);
    if (rid && document.getElementById(rid)) return rid;   /* 精确到具体轨 */
    var k = sectionKey(raw);
    return k ? 'bx-' + k : raw;
  }

  /* ==================== t29 V2-2：红鸟品牌页样板 ====================
     仅 site.js 品牌条目带 v2:{...} 时启用（当前只有红鸟）；其他品牌走原路径。 */
  function isV2(b) { var lb = siteBrand(b.id); return !!(lb && lb.v2); }

  /* 正文节选：只用 body 原文（caption/summary）；无 body 不显示节选，不回退标题、不编造 */
  function excerpt(w, n) {
    n = n || 54;
    var s = String(w.body || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  /* 社媒条目 → 项目：作品自带 projectId 优先；红鸟社媒按标题事实词匹配（不虚构）。
     未命中不归项目。建议后续在数据层补 projectId 后删除此启发式。 */
  var RG_PROJ_RULES = [
    ['rg-p-open-riyueguang', /日月光/],
    ['rg-p-open-shiboyuan', /世博源/],
    ['rg-p-open-sjj', /世纪汇/],
    ['rg-p-open-hqg', /环球港/],
    ['rg-p-grape', /葡萄|夏黑/],
    ['rg-p-pomelo', /柚子/],
    ['rg-p-5000', /5000/],
    ['rg-p-origin', /溯源/],
    ['rg-p-launch', /上新|新品|上市|杨梅|荔枝|冰淇淋|茶系列|奶昔/],
    ['rg-p-festival', /圣诞|万圣|元宵|元旦|跨年|情人节|女神|教师|中秋|国庆|春节|端午|母亲节|节日|节气/]
  ];
  function matchProject(w) {
    if (w.projectId) return w.projectId;
    if (w.brand !== 'redger') return null;
    /* 数据里的「节日」主题标签优先（比正文词更准）；再按标题/正文事实词；「上新」兜底；开店/互动/品牌不强行归项目 */
    if (w.theme === '节日') return 'rg-p-festival';
    var t = (w.title || '') + ' ' + (w.body || '');
    for (var i = 0; i < RG_PROJ_RULES.length; i++) if (RG_PROJ_RULES[i][1].test(t)) return RG_PROJ_RULES[i][0];
    if (w.theme === '上新') return 'rg-p-launch';
    return null;
  }

  /* 项目详情「社媒内容」证据条 */
  function socialStripFor(p) {
    var ws = allSocial(p.brand).filter(function (w) { return matchProject(w) === p.id; });
    if (!ws.length) return '';
    return '<div class="sx-case"><div class="sx-casehead"><b>社媒内容</b><span>原文可跳转</span></div>' +
      '<div class="sx-casegrid">' + ws.map(function (w) {
        return '<button type="button" class="sx-mini" data-work="' + esc(w.id) + '" aria-label="查看社媒：' + esc(w.title) + '">' +
          '<span class="sx-cover"><img src="' + esc(w.cover) + '" alt="' + esc(w.title) + '" loading="lazy" decoding="async"></span>' +
          '<b>' + esc(w.title) + '</b></button>';
      }).join('') + '</div></div>';
  }

  /* ---- V2 陈列：比例系统（横版宽幅 / 竖版竖容器 / 方图自适应 / 长图顶部取景） ---- */
  function v2ShapeCls(w) {
    var im = coverImage(w) || {};
    var r = (im.h && im.w) ? im.h / im.w : 1;
    if (im.tiles || r > 2.2) return 'is-long';
    if (r < 0.92) return 'is-land';
    if (r > 1.15) return 'is-port';
    return 'is-sq';
  }
  function v2Fig(w, cls, shrink) {
    var im = coverImage(w);
    /* t4 P2-4：品牌页缩略卡按作品真实比例出高，不再用 16/10、3/4 容器 cover 裁切；极端比例 contain */
    var css = [];
    var extraCls = '';
    if (shrink && im && im.w) css.push('width:min(100%,' + im.w + 'px)');
    if (im && im.w && im.h) {
      var ar = im.w / im.h;
      if (ar >= 0.5 && ar <= 2.6) css.push('aspect-ratio:' + im.w + '/' + im.h);
      else { css.push('aspect-ratio:' + (ar < 0.5 ? '3/4' : '4/3')); extraCls = ' is-contained'; }
    }
    return '<span class="v2-fig ' + (cls || v2ShapeCls(w)) + extraCls + '"' + (css.length ? ' style="' + css.join(';') + '"' : '') + '><img src="' + esc(w.cover) + '" alt="' + esc(w.title) +
      '" style="object-position:' + esc(coverPos(w)) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"></span>';
  }
  /* 标签只保留「项目名」（分类/主题标签与栏目重复的不再上卡） */
  function v2Tag(w) {
    if (!w.projectId) return '';
    var p = findProject(w.projectId);
    return p ? '<span class="v2-tag">' + esc(p.title) + '</span>' : '';
  }
  /* 作品卡：标题下仅项目标签；属性标签（横版/竖版/单图/数量）不上卡 */
  function v2Card(w, shrink) {
    var sh = v2ShapeCls(w);
    var shCls = sh + (sh === 'is-land' ? ' is-wide' : '');
    /* t66：官网卡直接外链官网，不再打开作品详情 */
    if (w.sub === 'brand-site') {
      var sb = siteBrand(w.brand) || {};
      var u = sb.site && sb.site.url;
      if (u) {
        return '<a class="bx-card v2-card ' + shCls + '" href="' + esc(u) + '" target="_blank" rel="noopener" aria-label="打开品牌官网：' + esc(sb.name || w.brand) + '">' +
          v2Fig(w, sh, shrink) +
          '<span class="v2-cap"><b>' + esc(w.title) + '</b><span class="site-domain">域名 ' + esc(u.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '')) + ' ↗</span></span></a>';
      }
    }
    return '<button type="button" class="bx-card v2-card ' + shCls + '" data-work="' + esc(w.id) + '" aria-label="查看作品：' + esc(w.title) + '">' +
      v2Fig(w, sh, shrink) +
      '<span class="v2-cap"><b>' + esc(w.title) + '</b>' + v2Tag(w) + '</span></button>';
  }
  function v2Grid(sub, natural, extra, shrink) {
    return '<div class="v2-grid' + (natural ? ' v2-grid--natural' : '') + '" data-bx-static="1" data-bx-cards="' + sub.works.length + '">' +
      sub.works.map(function (x) { return v2Card(x, shrink); }).join('') + (extra || '') + '</div>';
  }
  /* t47：品牌官网文字卡（无截图，不伪造；整卡外链） */
  function siteCard(bid) {
    var lb = siteBrand(bid) || {};
    var u = (lb.site && lb.site.url) || '';
    if (!u) return '';
    var host = u.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
    return '<a class="bx-card v2-card is-land is-wide site-card" href="' + esc(u) + '" target="_blank" rel="noopener" aria-label="打开品牌官网：' + esc(host) + '">' +
      '<span class="v2-fig site-fig"><span class="site-fig-inner"><b>品牌官网</b><em>' + esc(lb.en || bid) + '</em>' +
      '<span class="site-domain">域名 ' + esc(host) + ' ↗</span></span></span>' +
      '<span class="v2-cap"><b>品牌官网</b></span></a>';
  }

  /* ---- V3 组件：紧凑横向画廊（菜单 / 多页物料） ---- */
  function compactCard(w) {
    var im = coverImage(w);
    return '<button type="button" class="bx-card v2-card is-land compact-card" data-work="' + esc(w.id) + '" aria-label="查看作品：' + esc(w.title) + '">' +
      '<span class="v2-fig"><img src="' + esc(w.coverFull || w.cover) + '" alt="' + esc(w.title) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"></span>' +
      '<span class="v2-cap"><b>' + esc(w.title) + '</b></span></button>';
  }
  function compactRail(sectionId, sub) {
    return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-' + esc(sub.id) + '">' +
      subHeadHtml(sectionId, sub, true, true) +
      '<div class="bx-rail bx-rail--compact" data-bx-rail="' + esc(sub.id) + '" data-bx-section-rail="' + esc(sectionId) + '" data-bx-auto="1" data-bx-cards="' + sub.works.length + '" aria-label="' + esc(sub.title) + '">' +
      '<div class="bx-track">' + sub.works.map(compactCard).join('') + '</div></div></div>';
  }

  /* ---- V3 组件：等高不等宽横向画廊（线下 KV/海报/展架电子屏/物料） ---- */
  function eqDims(im) {
    var r = (im && im.w && im.h) ? im.w / im.h : 0.75;
    var H = 280, W = Math.round(H * r);
    if (r >= 2.6) { W = Math.min(640, W); H = Math.round(W / r); }
    if (r <= 0.5) { H = 320; W = Math.round(H * r); }
    return { w: W, h: H };
  }
  function eqCard(w) {
    var im = coverImage(w) || {};
    var d = eqDims(im);
    var sh = v2ShapeCls(w);
    return '<button type="button" class="bx-card v2-card ' + sh + ' eq-card" style="--eqw:' + d.w + 'px;--eqh:' + d.h + 'px" data-work="' + esc(w.id) + '" aria-label="查看作品：' + esc(w.title) + '">' +
      '<span class="v2-fig ' + sh + '"><img src="' + esc(w.coverFull || w.cover) + '" alt="' + esc(w.title) + '" style="object-position:' + esc(coverPos(w)) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"></span>' +
      '<span class="v2-cap"><b>' + esc(w.title) + '</b>' + v2Tag(w) + '</span></button>';
  }
  /* t63：电子屏按原比例自然高度，不设固定/最小高度，不垂直居中 */
  function esCard(w) {
    var im = coverImage(w) || {};
    var sh = v2ShapeCls(w);
    return '<button type="button" class="bx-card v2-card es-card ' + sh + '" data-work="' + esc(w.id) + '" aria-label="查看作品：' + esc(w.title) + '">' +
      '<span class="v2-fig es-fig"><img src="' + esc(w.coverFull || w.cover) + '" alt="' + esc(w.title) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"></span>' +
      '<span class="v2-cap"><b>' + esc(w.title) + '</b>' + v2Tag(w) + '</span></button>';
  }
  function escreenRail(sectionId, sub) {
    return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-' + esc(sub.id) + '">' +
      subHeadHtml(sectionId, sub, true, true) +
      '<div class="bx-rail bx-rail--es" data-bx-rail="' + esc(sub.id) + '" data-bx-section-rail="' + esc(sectionId) + '" data-bx-auto="0" data-bx-cards="' + sub.works.length + '" aria-label="' + esc(sub.title) + '">' +
      '<div class="bx-track">' + sub.works.map(esCard).join('') + '</div></div></div>';
  }
  function equalRail(sectionId, sub, auto) {
    return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-' + esc(sub.id) + '">' +
      subHeadHtml(sectionId, sub, !auto, true) +
      '<div class="bx-rail bx-rail--eq" data-bx-rail="' + esc(sub.id) + '" data-bx-section-rail="' + esc(sectionId) + '" data-bx-auto="' + (auto ? '1' : '0') + '" data-bx-cards="' + sub.works.length + '" aria-label="' + esc(sub.title) + '">' +
      '<div class="bx-track">' + sub.works.map(eqCard).join('') + '</div></div></div>';
  }

  /* ---- t38：门店海报按原比例，固定宽度、自然高度，不裁字 ---- */
  /* ---- t53：编辑式文字卡（品牌建设类文字作品；真实资料整理，不粘大段原文） ---- */
  function textCard(c) {
    return '<div class="text-card">' +
      '<b>' + esc(c.title) + '</b>' + (c.en ? '<em>' + esc(c.en) + '</em>' : '') +
      (c.lines || []).map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('') + '</div>';
  }
  function textCardGrid(sectionId, sub) {
    return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-' + esc(sub.id) + '">' +
      subHeadHtml(sectionId, sub, false, true) +
      '<div class="text-card-grid">' + (sub._cards || []).map(textCard).join('') + '</div></div>';
  }

  /* ---- t48：线下引用卡（同一素材引用展示；非画廊卡） ---- */
  function refCard(w, title) {
    var im = coverImage(w) || {};
    var d = eqDims(im);
    var sh = v2ShapeCls(w);
    var t = title || w.title;
    return '<button type="button" class="v2-card ' + sh + ' eq-card" style="--eqw:' + d.w + 'px;--eqh:' + d.h + 'px" data-work="' + esc(w.id) + '" aria-label="查看作品：' + esc(t) + '">' +
      '<span class="v2-fig ' + sh + '"><img src="' + esc(w.coverFull || w.cover) + '" alt="' + esc(t) + '" style="object-position:' + esc(coverPos(w)) + '"' + dimAttr(im) + ' loading="lazy" decoding="async"></span>' +
      '<span class="v2-cap"><b>' + esc(t) + '</b></span></button>';
  }
  function refRail(sectionId, sub) {
    var refs = sub._refs || [];
    return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-' + esc(sub.id) + '">' +
      subHeadHtml(sectionId, sub, true, true) +
      '<div class="bx-rail bx-rail--eq" data-bx-rail="' + esc(sub.id) + '" data-bx-section-rail="' + esc(sectionId) + '" data-bx-auto="0" data-bx-cards="' + refs.length + '" aria-label="' + esc(sub.title) + '">' +
      '<div class="bx-track">' + refs.map(function (r) { return refCard(r.w, r.title); }).join('') + '</div></div></div>';
  }

  /* ---- t42：门店海报统一竖版卡（3:4 cover 顶部取景；标题唯一，无标签/角标） ---- */
  function posterCard(w) {
    var im = coverImage(w) || {};
    return '<button type="button" class="bx-card v2-card poster-card" data-work="' + esc(w.id) + '" aria-label="查看作品：' + esc(w.title) + '">' +
      '<span class="poster-fig"><img src="' + esc(w.coverFull || w.cover) + '" alt="' + esc(w.title) + '" style="object-position:top"' + dimAttr(im) + ' loading="lazy" decoding="async"></span>' +
      '<span class="v2-cap"><b>' + esc(w.title) + '</b></span></button>';
  }
  function posterRail(sectionId, sub) {
    /* t43：门店海报单行横轨 + 箭头（与展架电子屏同一交互：非自动、可拖拽/触控） */
    return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-' + esc(sub.id) + '">' +
      subHeadHtml(sectionId, sub, true, true) +
      '<div class="bx-rail bx-rail--poster" data-bx-rail="' + esc(sub.id) + '" data-bx-section-rail="' + esc(sectionId) + '" data-bx-auto="0" data-bx-cards="' + sub.works.length + '" aria-label="' + esc(sub.title) + '">' +
      '<div class="bx-track">' + sub.works.map(posterCard).join('') + '</div></div></div>';
  }

  /* ---- 公众号：真实 3:4 封面 + 标题（无副标/分类行/角标） ---- */
  function wxCard(w) {
    var soc = w.type === 'xhs' || w.type === 'wechat';
    /* t67：公众号卡只给原文入口，不在站内造详情 */
    if (soc && w.url) {
      return '<a class="wx-card sx-card sx-card--wx2" data-social="' + esc(w.id) + '" href="' + esc(w.url) + '" target="_blank" rel="noopener" aria-label="打开公众号原文：' + esc(w.title) + '">' +
        '<span class="wx-fig"><img src="' + esc(w.cover) + '" alt="' + esc(w.title) + '" loading="lazy" decoding="async"></span>' +
        '<span class="wx-cap"><b>' + esc(w.title) + '</b><em class="social-src">原文 · 公众号 ↗</em></span></a>';
    }
    return '<button type="button" class="wx-card' + (soc ? ' sx-card sx-card--wx2' : '') + '"' +
      (soc ? ' data-social="' + esc(w.id) + '"' : '') + ' data-work="' + esc(w.id) + '" aria-label="查看推文：' + esc(w.title) + '">' +
      '<span class="wx-fig"><img src="' + esc(w.cover) + '" alt="' + esc(w.title) + '" loading="lazy" decoding="async"></span>' +
      '<span class="wx-cap"><b>' + esc(w.title) + '</b></span></button>';
  }
  function wxGrid(sub, social) {
    return '<div class="wx-grid" data-bx-static="1" data-bx-cards="' + (sub.works.length + (social ? social.length : 0)) + '" data-v2-socialgrid="wechat">' +
      sub.works.map(wxCard).join('') + (social || []).map(wxCard).join('') + '</div>';
  }
  /* 小红书：外链卡（封面 3:4 + 标题 + 日期；点击新标签打开原文，无站内详情/节选/账号） */
  function xhsCard(w) {
    var soc = w.type === 'xhs' || w.type === 'wechat';
    var im = coverImage(w) || {};
    var href = w.url || w.link || '';
    return '<a class="sx2-card' + (soc ? ' sx-card sx-card--xhs2' : '') + '" data-social="' + esc(w.id) + '"' +
      (href ? ' href="' + esc(href) + '" target="_blank" rel="noopener"' : ' href="#"') +
      ' aria-label="打开小红书笔记：' + esc(w.title) + '">' +
      '<span class="sx2-fig"><img src="' + esc(w.cover) + '" alt="' + esc(w.title) + '" style="object-position:top"' + dimAttr(im) + ' loading="lazy" decoding="async"></span>' +
      '<span class="sx2-body"><b>' + esc(w.title) + '</b><em class="social-src">原文 · 小红书 ↗' + (w.date ? ' · ' + esc(w.date) : '') + '</em></span></a>';
  }
  function xhsGrid(sub, social) {
    return '<div class="sx2-grid" data-bx-static="1" data-bx-cards="' + (sub.works.length + (social ? social.length : 0)) + '" data-v2-socialgrid="xhs">' +
      sub.works.map(xhsCard).join('') + (social || []).map(xhsCard).join('') + '</div>';
  }
  /* 社媒首屏 12（8 xhs + 4 wx），其余进「显示全部」（t24 机制；隐藏过滤后数量随数据） */
  function socialSplit(bid) {
    var soc = allSocial(bid);
    var xhs = soc.filter(function (w) { return w.type === 'xhs'; });
    var wx = soc.filter(function (w) { return w.type === 'wechat'; });
    var ix = Math.min(xhs.length, wx.length ? 8 : 12);
    var iw = Math.min(wx.length, 12 - ix);
    var wxImgs = wx.reduce(function (n, x) { return n + (x.count || 0); }, 0);
    var xhsImgs = xhs.reduce(function (n, x) { return n + (x.count || 0); }, 0);
    return { xhs0: xhs.slice(0, ix), wx0: wx.slice(0, iw), xhsTotal: xhs.length, wxTotal: wx.length,
             wxImgs: wxImgs, xhsImgs: xhsImgs, total: soc.length, shown: ix + iw };
  }
  /* V4.3-1：每栏各自的「显示全部」入口（不展示素材数量） */
  function socialMoreZone(bid, zone, total, shown) {
    if (total <= shown) return '';
    return '<div class="sx-morewrap"><button type="button" class="sx-more" data-v2-social-more="' + esc(bid) + '" data-v2-zone="' + esc(zone) + '">显示全部</button></div>';
  }
  function v2SocialShowAll(bid, zone) {
    allSocial(bid).forEach(function (w) {
      if (w.type !== zone) return;
      if (document.querySelector('[data-social="' + w.id + '"]')) return;
      var grid = document.querySelector('[data-v2-socialgrid="' + w.type + '"]');
      if (grid) grid.insertAdjacentHTML('beforeend', w.type === 'xhs' ? xhsCard(w) : wxCard(w));
    });
    var btns = document.querySelectorAll('[data-v2-social-more="' + bid + '"][data-v2-zone="' + zone + '"]');
    for (var i = 0; i < btns.length; i++) if (btns[i].parentNode) btns[i].parentNode.style.display = 'none';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-v2-social-more]') : null;
    if (b) { e.preventDefault(); v2SocialShowAll(b.getAttribute('data-v2-social-more'), b.getAttribute('data-v2-zone')); }
  });

  /* ---- V3：按作品类型封装的公共陈列组件（后续新增 sub 自动选型） ---- */
  function v3Component(sub, brandId) {
    if (sub.id === 'wechat') return 'wechatWall';      /* 公众号纵向封面陈列 */
    if (sub.id === 'xhs') return 'xhsWall';            /* 小红书（保持现状） */
    if (sub.id === 'menu') return 'compactRail';       /* 菜单：紧凑横向画廊（手动） */
    if (sub.id === 'brand-book') return 'naturalGrid'; /* 手册：保原比例网格 */
    if (sub.id === 'brand-site') return 'naturalGrid'; /* 官网内容：独立于品牌手册 */
    if (sub.id === 'poster') return brandId === 'redger'
      ? 'posterRail'        /* 红鸟：统一 3:4 竖版轨（t43） */
      : 'equalRail';        /* 虎门道：等高不等宽、不裁不拉伸（t46） */
    if (sub.id === 'escreen') return 'escreenRail'; /* 自然比例 */
    if (sub.id === 'material') return 'equalRail';
    return 'adaptiveGrid';                             /* KV / 平台 / 其他 */
  }
  function gubestoLang(sectionId, sub) {
    var main = null, naming = null;
    sub.works.forEach(function (w) {
      if (/品牌主句/.test(w.title)) main = w;
      if (/产品命名/.test(w.title)) naming = w;
    });
    main = main || sub.works[0];
    var slogan = (main && (main.body || main.summary)) || '天然牧场 · 鲜活乳源';
    var namingText = naming ? (naming.body || naming.summary) : '风味发酵乳 FD1+ / 厚酸奶系列';
    return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-' + esc(sub.id) + '">' +
      subHeadHtml(sectionId, sub, false, true) +
      '<div class="gb-lang">' +
      '<div class="gb-lang-hero"><span>品牌主句 / SLOGAN</span><h4>' + esc(slogan) + '</h4><p>官网首页主句</p></div>' +
      '<div class="gb-lang-side">' +
      '<div class="gb-lang-item"><em>产品命名 / NAMING</em><p>' + esc(namingText) + '</p></div>' +
      '</div></div></div>';
  }
  function textWorkGrid(sectionId, sub) {
    return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-' + esc(sub.id) + '">' +
      subHeadHtml(sectionId, sub, false, true) +
      '<div class="text-card-grid">' + sub.works.map(function (w) {
        var lines = String(w.body || w.summary || '').split(/\n+/).filter(function (x) { return x.trim(); });
        if (!lines.length) lines = [w.title];
        return textCard({ title: w.title, en: w.theme || '', lines: lines });
      }).join('') + '</div></div>';
  }
  /* V4.3-2：公共「少量作品并列」组件（内容驱动宽度：按作品原始宽高定宽，等高 260 上限，不裁不撑） */
  var FEW_H = 260;
  function fewWorksRow(sectionId, subs) {
    var items = [], sumAr = 0;
    subs.forEach(function (sub) {
      var w = (sub.works || [])[0];
      var im = w ? coverImage(w) : null;
      var ar = (im && im.w && im.h) ? (im.w / im.h) : 0.75;
      sumAr += ar;
      items.push({ sub: sub, w: w, ar: ar });
    });
    var cols = items.map(function (it) {
      return '<div class="bx-fewcol" id="bx-' + esc(sectionId) + '-' + esc(it.sub.id) + '" data-few-ar="' + it.ar.toFixed(4) + '">' +
        subHeadHtml(sectionId, it.sub, false, true) + (it.w ? v2Card(it.w, false) : '') + '</div>';
    }).join('');
    return '<div class="bx-sub bx-fewsub"><div class="bx-fewrow" data-few-sum="' + sumAr.toFixed(4) + '">' + cols + '</div></div>';
  }
  function layoutFewRows(root) {
    if (!root) return;
    var rows = root.querySelectorAll('.bx-fewrow');
    if (!rows.length) return;
    var mobile = window.matchMedia && window.matchMedia('(max-width:700px)').matches;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var cols = row.querySelectorAll('.bx-fewcol');
      if (!cols.length) continue;
      if (mobile) { for (var m = 0; m < cols.length; m++) cols[m].style.width = '100%'; continue; }
      var sum = parseFloat(row.getAttribute('data-few-sum')) || 0;
      if (!sum) continue;
      var gap = parseFloat(getComputedStyle(row).columnGap) || 28;
      var avail = row.clientWidth - gap * (cols.length - 1);
      if (avail <= 0) continue;
      var h = Math.min(FEW_H, avail / sum);
      for (var j = 0; j < cols.length; j++) {
        var ar = parseFloat(cols[j].getAttribute('data-few-ar')) || 0.75;
        cols[j].style.width = (Math.round(h * ar * 10) / 10) + 'px';
      }
    }
  }
  var fewRaf = 0;
  function scheduleFewRows(root) {
    if (fewRaf) cancelAnimationFrame(fewRaf);
    var target = root || document.getElementById('bovlProfile');
    fewRaf = requestAnimationFrame(function () {
      fewRaf = 0;
      layoutFewRows(target || document.getElementById('bovlProfile'));
    });
  }

  function v2SubItem(sectionId, sub, split, bid) {
    if (sub._cards) return textCardGrid(sectionId, sub);
    if (bid === 'gubesto' && sub.id === 'brand-lang') return gubestoLang(sectionId, sub);
    if (sub.works && sub.works.length && sub.works.every(function (w) { return w.type === 'text'; })) return textWorkGrid(sectionId, sub);
    if (sub._refs) return refRail(sectionId, sub);
    if (sub.id === 'platform') {
      sub = { id: sub.id, title: '其他渠道', en: 'OTHER CHANNELS', works: sub.works,
              workCount: sub.workCount, imageCount: sub.imageCount };
    }
    var comp = v3Component(sub, bid);
    if (comp === 'compactRail') return compactRail(sectionId, sub);
    if (comp === 'escreenRail') return escreenRail(sectionId, sub);
    if (comp === 'posterRail') return posterRail(sectionId, sub);
    if (comp === 'equalRailAuto') return equalRail(sectionId, sub, true);
    if (comp === 'equalRail') return equalRail(sectionId, sub, false);
    if (comp === 'wechatWall') {
      var wx0 = split ? split.wx0 : [];
      return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-wechat">' +
        subHeadHtml(sectionId, { title: '公众号', en: 'WECHAT' }, false, true) +
        wxGrid(sub, wx0) + socialMoreZone(bid || '', 'wechat', split ? split.wxTotal : wx0.length, wx0.length) + '</div>';
    }
    if (comp === 'xhsWall') {
      var x0 = split ? split.xhs0 : [];
      return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-xhs">' +
        subHeadHtml(sectionId, { title: '小红书', en: 'XIAOHONGSHU' }, false, true) +
        xhsGrid(sub, x0) + socialMoreZone(bid || '', 'xhs', split ? split.xhsTotal : x0.length, x0.length) + '</div>';
    }
    var head = subHeadHtml(sectionId, sub, false, true);
    var extra = (sub.id === 'platform') ? siteCard(bid) : '';
    var body = v2Grid(sub, comp === 'naturalGrid', extra, sub._shrink);
    return '<div class="bx-sub" id="bx-' + esc(sectionId) + '-' + esc(sub.id) + '">' + head + body + '</div>';
  }

  /* t4 F2：70+ 标题在「服务」后断行（前段整体不拆、后段整体下一行） */
  function titleSpan(id, name) {
    var nm = String(name == null ? '' : name);
    if (id === '70plus' && nm.indexOf('服务') > 0) {
      var cut = nm.indexOf('服务') + 2;
      return '<span><span class="t-seg">' + esc(nm.slice(0, cut)) + '</span><span class="t-seg">' + esc(nm.slice(cut)) + '</span></span>';
    }
    return '<span>' + esc(nm) + '</span>';
  }

  /* ---- V2 品牌页主体（红鸟样板） ---- */
  function htmlV2(b, m) {
    var lb = siteBrand(b.id), v2 = lb.v2 || {};
    var p = lb.profile || {};
    var entries = sectionEntries(b.id).filter(function (e) { return e.section !== 'campaign' && e.section !== 'projects'; });
    var arc = p.archive;
    var paras = [];
    if (Array.isArray(v2.intro) && v2.intro.length) paras = v2.intro.slice();
    else if (Array.isArray(arc)) paras = arc;
    else if (arc && typeof arc === 'object') paras = arc.paragraphs || [];
    paras = paras.filter(function (x) { return typeof x === 'string' && x.trim(); });

    var out = '<div class="bx bx--v2 bx--' + esc(b.id) + '">';
    /* 首屏：准确工作概述（无概念标语） */
    out += '<header class="bx-hero v2-hero">' +
      '<div class="bx-hero-copy">' +
      '<p class="bx-eyebrow">' + esc(v2.heroKicker || 'BRAND / 品牌') + '</p>' +
      '<h3 class="bx-title">' + titleSpan(b.id, (siteBrand(b.id) || {}).name || m.name || b.name) + '<em>' + esc((siteBrand(b.id) || {}).en || m.en || b.en) + '</em></h3>' +
      '<p class="v2-overview">' + esc(v2.overview || m.oneLiner || b.oneLiner) + '</p>' +
      '<div class="bx-meta"><span>' + esc(m.category || b.category) + '</span><span>' + esc(m.years || b.years) + '</span><span>' + esc(m.role || b.role || '品牌文案 / 内容策划') + '</span></div>' +
      '</div>' +
      (heroFor(b.id, m) ? '<figure class="bx-herofig"><img src="' + esc(heroFor(b.id, m)) + '" alt="' + esc((m.name || b.name) + ' 品牌视觉') + '" loading="eager" decoding="async"></figure>' : '') +
      '</header>';
    out = out.replace('class="bx-hero v2-hero"', 'class="bx-hero v2-hero' + (heroFor(b.id, m) ? '' : ' bx-hero--solo') + '"');

    /* 品牌介绍：单独排版 */
    if (paras.length) {
      out += '<section class="v2-intro" id="bx-intro" data-bx-section="intro">' +
        '<p class="v2-kicker">' + esc(v2.introKicker || '品牌介绍 / BRAND INTRODUCTION') + '</p>' +
        '<div class="v2-introbody">' + paras.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') + '</div>' +
        '</section>';
    }

    /* 工作范围：横向 4 列编辑式网格 */
    if (v2.scope && v2.scope.length) {
      /* t54：量化成果（数字栅格）与合作品牌名称矩阵（无 logo，纯文字） */
    if (v2.stats && v2.stats.length) {
      if (b.id === '70plus') {
        /* t62：70+ 只渲染公开项，横向平铺；未来 4 项自然 4 列，移动端 2×2 */
        var statItems = [];
        v2.stats.forEach(function (g) { statItems = statItems.concat(g.items || []); });
        out += '<section class="v2-stats v2-stats--70"><p class="v2-kicker">服务规模 / SERVICE SCALE</p>' +
          '<div class="v2-statsflat" style="--statcols:' + statItems.length + '">' +
          statItems.map(function (it) {
            var numeric = /^[\d（(]/.test(String(it.n || ''));
            return '<div class="v2-statcell"><span class="n' + (numeric ? '' : ' n--text') + '">' + esc(it.n) + '</span><span class="l">' + esc(it.l) + '</span></div>';
          }).join('') + '</div></section>';
      } else {
        out += '<section class="v2-stats"><p class="v2-kicker">核心量化成果 / KEY NUMBERS</p><div class="v2-statsgrid">' +
          v2.stats.map(function (g) {
            return '<div class="v2-statgroup"><h4>' + esc(g.k) + '</h4>' +
              (g.items || []).map(function (it) {
                var numeric = /^[\d（(]/.test(String(it.n || ''));
                return '<div class="v2-statrow"><span class="n' + (numeric ? '' : ' n--text') + '">' + esc(it.n) + '</span><span class="l">' + esc(it.l) + '</span></div>';
              }).join('') + '</div>';
          }).join('') + '</div></section>';
      }
    }
    if (v2.brandMatrix && v2.brandMatrix.length) {
      out += '<section class="v2-matrix"><p class="v2-kicker">合作品牌 / SELECTED BRANDS</p><div class="v2-matrixgrid">' +
        v2.brandMatrix.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') +
        '</div></section>';
    }
    out += '<section class="v2-scope" id="bx-scope" data-bx-section="scope">' +
        '<p class="v2-kicker">工作范围 / SCOPE OF WORK</p>' +
        '<div class="v2-scopegrid">' + v2.scope.map(function (c) {
          return '<div class="v2-scopecol"><b class="v2-scopeno">' + esc(c.no) + '</b><h4>' + esc(c.title) + '</h4><ul>' +
            (c.items || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
        }).join('') + '</div></section>';
    }

    /* 01 品牌建设 / 02 线上传播 / 03 线下传播（项目与社媒已归并，项目/主题只作标签） */
    var split = socialSplit(b.id);
    /* t53：品牌建设文字卡（如古北道品牌语言；无作品 sub 由 textCards 驱动成栏） */
    if (v2.textCards && !entries.some(function (e) { return e.section === 'brand'; })) {
      var bdefs2 = sectionDefs(b.id);
      var bi2 = -1;
      bdefs2.forEach(function (d, i) { if (d.id === 'brand') bi2 = i; });
      var subs2 = [];
      Object.keys(v2.textCards).forEach(function (sid) {
        var cards = v2.textCards[sid] || [];
        if (!cards.length) return;
        var t = sid;
        ((bdefs2[bi2] && bdefs2[bi2].subs) || []).forEach(function (x) { if (x.id === sid) t = x.title || sid; });
        subs2.push({ id: sid, title: t, en: '', works: [], workCount: 0, imageCount: 0, _cards: cards });
      });
      if (subs2.length) {
        entries.push({ def: bdefs2[bi2] || {}, section: 'brand', works: [], subs: subs2, order: bi2 });
        entries.sort(function (x, y) { return (x.order || 0) - (y.order || 0); });
      }
    }

    /* t48：线下引用区（如白熊用小红书图归 KV海报/门店物料；同一素材引用、不重复存储） */
    if (v2.offlineRefs && !entries.some(function (e) { return e.section === 'offline'; })) {
      var allSoc = allSocial(b.id);
      var byId = {};
      allSoc.forEach(function (w) { byId[w.id] = w; });
      var odefs = sectionDefs(b.id);
      var oi = -1;
      odefs.forEach(function (d, i) { if (d.id === 'offline') oi = i; });
      var subs = [];
      ['poster', 'material'].forEach(function (sid) {
        var refs = (v2.offlineRefs[sid] || []).map(function (r) {
          var w = byId[r.id];
          return w ? { w: w, title: r.title || w.title } : null;
        }).filter(Boolean);
        if (refs.length) {
          var d = (odefs[oi] && (odefs[oi].subs || [])) || [];
          var t = sid;
          d.forEach(function (x) { if (x.id === sid) t = x.title || sid; });
          subs.push({ id: sid, title: t, en: '', works: [], workCount: 0, imageCount: 0, _refs: refs });
        }
      });
      if (subs.length) {
        entries.push({ def: odefs[oi] || {}, section: 'offline', works: [], subs: subs, order: oi });
        entries.sort(function (x, y) { return (x.order || 0) - (y.order || 0); });
      }
    }

    /* 社媒区随社媒数据成栏（t46：online 无作品条目时整段也要成栏） */
    (function () {
      var socN = { wechat: split.wxTotal, xhs: split.xhsTotal };
      if (!entries.some(function (e) { return e.section === 'online'; }) && (socN.wechat > 0 || socN.xhs > 0)) {
        var order = sectionDefs(b.id).map(function (d) { return d.id; }).indexOf('online');
        entries.push({ def: sectionDefs(b.id)[order] || {}, section: 'online', works: [], subs: [], order: order });
        entries.sort(function (x, y) { return (x.order || 0) - (y.order || 0); });
      }
      entries.forEach(function (e) {
        if (e.section !== 'online') return;
        var socList = ['wechat', 'xhs'];
        if (v2.siteCard && siteBrand(b.id) && siteBrand(b.id).site && siteBrand(b.id).site.url) socList.push('platform');
        socList.forEach(function (sid) {
          var has = e.subs.some(function (x) { return x.id === sid; });
          if (!has && (socN[sid] > 0 || (sid === 'platform' && socList.indexOf('platform') >= 0))) {
            var nm = sid === 'wechat' ? ['公众号', 'WECHAT'] : sid === 'xhs' ? ['小红书', 'XIAOHONGSHU'] : ['其他渠道', 'OTHER CHANNELS'];
            e.subs.push({ id: sid, title: nm[0], en: nm[1], works: [], workCount: 0, imageCount: 0 });
          }
        });
        /* 公众号排在 小红书 前 */
        e.subs.sort(function (a, b) {
          var ord = { wechat: 0, xhs: 1, platform: 2 };
          return (ord[a.id] == null ? 9 : ord[a.id]) - (ord[b.id] == null ? 9 : ord[b.id]);
        });
      });
    })();

    /* 导航与栏目一一对应 */
    var defsById = {};
    sectionDefs(b.id).forEach(function (d) { defsById[d.id] = d; });
    out += '<nav class="bx-nav" aria-label="页内导航">' +
      entries.map(function (e, i) {
        var lab = sectionLabel(e.section, i, defsById[e.section]);
        return '<button type="button" data-bx-jump="' + esc(e.section) + '">' + esc(pad(i + 1) + ' ' + lab[1]) + '</button>';
      }).join('') + '</nav>';


    entries.forEach(function (entry, i) {
      var label = sectionLabel(entry.section, i, defsById[entry.section]);
      out += '<section class="bx-sec v2-sec" id="bx-' + entry.section + '" data-bx-section="' + entry.section + '">' +
        secHead(pad(i + 1), label[1], label[2]) +
        (function () {
          var small = [], big = [];
          entry.subs.forEach(function (sub) {
            var n = (sub.works || []).length + (sub._cards || []).length + (sub._refs || []).length;
            /* 古北道品牌语言保持通栏，不与手册/官网挤并排 */
            if (b.id === 'gubesto' && entry.section === 'brand' && sub.id === 'brand-lang') { big.push(sub); return; }
            (n > 0 && n <= 2 ? small : big).push(sub);
          });
          var rows = big.map(function (sub) { return v2SubItem(entry.section, sub, split, b.id); });
          if (small.length === 1) {
            /* 单栏不放进并排容器，避免被 560px 上限压窄（古北道品牌语言） */
            rows.push(v2SubItem(entry.section, small[0], split, b.id));
          } else if (small.length) {
            /* V4.3-2：品牌建设的少量作品（2–3 件，每栏 1 件图/官网卡）用内容驱动并列组件 */
            var fewOk = entry.section === 'brand' && small.length >= 2 && small.every(function (sub) {
              var ws = sub.works || [];
              return ws.length === 1 && ws[0].cover && ws[0].type !== 'text' && !sub._cards && !sub._refs;
            });
            if (fewOk) {
              rows.push(fewWorksRow(entry.section, small));
            } else {
              rows.push('<div class="bx-pair-row">' + small.map(function (sub) {
                sub._shrink = 1;
                return v2SubItem(entry.section, sub, split, b.id);
              }).join('') + '</div>');
            }
          }
          return rows.join('');
        })() +
        '</section>';
    });

    out += '<p class="bx-foot">个人交付：品牌文案撰写与内容策划；团队交付：视觉、拍摄、投放与门店执行。</p>';
    out += '</div>';
    return out;
  }

  window.Exhibition = {
    isBrand: function (id) { return viewOf(id) === 'exhibition'; },
    viewOf: viewOf,
    brands: brandIds,
    render: render,
    reset: reset,
    stop: stop,
    sectionKey: sectionKey,
    anchor: anchor,
    jump: jump,
    openWork: function (id) { openWorkDetail(findWork(id), document.activeElement); },
    openProject: function (id) { openProjectDetail(findProject(id), document.activeElement); },
    closeDetail: closeDetail
  };
})();
