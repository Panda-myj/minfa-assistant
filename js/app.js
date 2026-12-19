/**
 * app.js —— 应用视图与交互层
 * 仅依赖 window.DataAPI（见 api.js）与 window.MINFA_DATA（见 data.js）
 */
(function (global) {
  'use strict';

  var api = global.DataAPI;
  var D = global.MINFA_DATA;
  var app = document.getElementById('app');

  // ---------- 全局状态 ----------
  var state = {
    categories: [],
    detailCache: {},
    currentCategory: null
  };

  // ---------- 工具 ----------
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function catById(id) {
    for (var i = 0; i < state.categories.length; i++) {
      if (state.categories[i].id === id) return state.categories[i];
    }
    return { name: '其他', color: '#888', icon: '📋' };
  }

  function certaintyMeta(level) {
    if (level === 'high') return { text: '信息较明确', cls: 'ok' };
    if (level === 'medium') return { text: '需结合实际情况', cls: 'warn' };
    return { level: 'low', text: '仅供参考/请以官方为准', cls: 'risk' };
  }

  function certaintyBadge(level) {
    var m = certaintyMeta(level);
    return '<span class="badge badge-' + m.cls + '">' + esc(m.text) + '</span>';
  }

  function riskColor(level) {
    if (level === '高') return 'risk';
    if (level === '中') return 'warn';
    return 'ok';
  }

  function disclaimerHtml() {
    return '<div class="disclaimer">' +
      '<span class="disclaimer-icon">ℹ️</span>' +
      '<div><b>普法参考声明</b><br>' + esc(D.DISCLAIMER) + '</div></div>';
  }

  function go(hash) {
    global.location.hash = hash;
  }

  function navigateToIssue(id) {
    go('#/detail/' + encodeURIComponent(id));
  }

  // ---------- 视图：首页 ----------
  function renderHome() {
    var featured = D.FEATURED_IDS.map(function (id) {
      for (var i = 0; i < (global.__allIssues || []).length; i++) {
        if (global.__allIssues[i].id === id) return global.__allIssues[i];
      }
      return null;
    }).filter(Boolean);

    var featuredList = featured.map(function (issue) {
      var c = catById(issue.category);
      return '<a class="scenario-row" href="#/detail/' + issue.id + '">' +
        '<span class="row-dot" style="background:' + c.color + '"></span>' +
        '<span class="row-main"><b>' + esc(issue.title) + '</b>' +
        '<small>' + esc(c.name) + ' · ' + esc(issue.summary) + '</small></span>' +
        '<span class="row-arrow">›</span></a>';
    }).join('');

    app.innerHTML =
      '<div class="view home">' +
        '<header class="hero">' +
          '<div class="hero-tag">便民普法 · AI 助手原型</div>' +
          '<h1>遇到生活法律问题？<br>用一句话找到答案</h1>' +
          '<p class="hero-sub">描述你的情况，快速获取《民法典》条文摘要、通俗解释、处理路径与材料清单。</p>' +
          '<form class="hero-search" id="homeSearchForm">' +
            '<span class="s-icon">🔍</span>' +
            '<input id="homeSearchInput" type="search" placeholder="例如：房东不退押金怎么办" autocomplete="off">' +
            '<button type="submit">搜索</button>' +
          '</form>' +
          '<div class="hero-chips" id="heroChips">' +
            ['租房押金', '拖欠工资', '离婚冷静期', '被狗咬伤', '借钱不还'].map(function (k) {
              return '<button class="chip" type="button" data-q="' + k + '">' + k + '</button>';
            }).join('') +
          '</div>' +
        '</header>' +

        '<section class="section">' +
          '<div class="section-head"><h2>按类别查找</h2><a href="#/categories">全部 ›</a></div>' +
          '<div class="cat-grid">' + catGridInternal() + '</div>' +
        '</section>' +

        '<section class="section">' +
          '<div class="section-head"><h2>常见问题场景</h2><span>热门</span></div>' +
          '<div class="card-list">' + featuredList + '</div>' +
        '</section>' +

        '<div class="disclaimer-mini">ℹ️ ' + esc(D.DISCLAIMER) + '</div>' +
      '</div>';

    bindHome();
  }

  function catGridInternal() {
    return D.CATEGORIES.slice(0, 8).map(function (c) {
      return '<a class="cat-tile" href="#/category/' + c.id + '" style="--cat-color:' + c.color + '">' +
        '<span class="tile-icon">' + c.icon + '</span>' +
        '<span class="tile-name">' + esc(c.name) + '</span>' +
      '</a>';
    }).join('');
  }

  function bindHome() {
    var form = document.getElementById('homeSearchForm');
    var input = document.getElementById('homeSearchInput');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = input.value.trim();
      if (q) location.hash = '#/search/' + encodeURIComponent(q);
    });
    var chips = document.getElementById('heroChips');
    if (chips) chips.addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (btn) location.hash = '#/search/' + encodeURIComponent(btn.getAttribute('data-q'));
    });
  }

  // ---------- 分类浏览 ----------
  function renderCategories() {
    var items = D.CATEGORIES.map(function (c) {
      var count = D.ISSUES.filter(function (i) { return i.category === c.id; }).length;
      return '<a class="category-row" href="#/category/' + c.id + '" style="--cat-color:' + c.color + '">' +
        '<span class="cat-icon">' + c.icon + '</span>' +
        '<span class="row-main"><b>' + esc(c.name) + '</b><small>' + esc(c.desc) + '</small></span>' +
        '<span class="count-badge">' + count + ' 项</span></a>';
    }).join('');
    app.innerHTML =
      '<div class="view">' +
        viewHead('分类浏览', '按生活场景查找相关问题') +
        '<div class="card-list">' + items + '</div>' +
        '<div class="disclaimer-mini">ℹ️ ' + esc(D.DISCLAIMER) + '</div>' +
      '</div>';
  }

  function renderCategory(categoryId) {
    var cat = D.CATEGORIES.find(function (c) { return c.id === categoryId; });
    if (!cat) { renderNotFound(); return; }
    DataAPI.getIssuesByCategory(categoryId).then(function (list) {
      var rows = list.map(function (issue) {
        return issueRow(issue);
      }).join('');
      app.innerHTML =
        '<div class="view">' +
          viewHead(cat.icon + ' ' + cat.name, cat.desc) +
          '<div class="card-list">' + (rows || '<div class="empty">暂无示例内容</div>') + '</div>' +
          '<div class="search-box-inline">' +
            '<input id="catSearch" type="search" placeholder="在「' + esc(cat.name) + '」中搜索…">' +
            '<button id="catSearchBtn">搜索</button>' +
          '</div>' +
          '<div class="disclaimer-mini">ℹ️ ' + esc(D.DISCLAIMER) + '</div>' +
        '</div>';
      var inp = document.getElementById('catSearch');
      var btn = document.getElementById('catSearchBtn');
      function doSearch() {
        var q = inp.value.trim();
        if (q) location.hash = '#/search/' + encodeURIComponent(q) + '/' + categoryId;
      }
      btn.addEventListener('click', doSearch);
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') doSearch(); });
    });
  }

  function issueRow(issue) {
    var c = catById(issue.category);
    return '<a class="scenario-row" href="#/detail/' + issue.id + '">' +
      '<span class="row-dot" style="background:' + c.color + '"></span>' +
      '<span class="row-main"><b>' + esc(issue.title) + '</b>' +
      '<small>' + esc(issue.summary) + '</small></span>' +
      '<span class="row-arrow">›</span></a>';
  }

  // ---------- 搜索问答 ----------
  function renderSearch(query, categoryId) {
    query = decodeURIComponent(query || '');
    app.innerHTML =
      '<div class="view">' +
        viewHead('搜索问答', '用自然语言或关键词描述你的问题') +
        '<form class="search-page-form" id="searchPageForm">' +
          '<input id="searchPageInput" type="search" value="' + escapeAttr(query) + '" placeholder="例如：租期满房东不退押金怎么办" autocomplete="off">' +
          '<button type="submit">搜索</button>' +
        '</form>' +
        '<div id="searchResults"><div class="loading">正在检索…</div></div>' +
      '</div>';
    var form = document.getElementById('searchPageForm');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = document.getElementById('searchPageInput').value.trim();
      if (q) location.hash = '#/search/' + encodeURIComponent(q) + (categoryId ? '/' + categoryId : '');
    });
    if (query) {
      DataAPI.ask(query).then(function (res) {
        renderSearchResults(query, res);
      });
    } else {
      document.getElementById('searchResults').innerHTML =
        '<div class="empty">输入问题开始搜索，例如「房东不退押金」</div>';
    }
  }

  function renderSearchResults(query, res) {
    var box = document.getElementById('searchResults');
    if (!box) return;
    if (!res.best) {
      box.innerHTML =
        '<div class="no-result">' +
          '<div class="no-result-icon">🔎</div>' +
          '<b>没有找到匹配的示例内容</b>' +
          '<p>可以尝试换个说法，或用更简短的关键词，如「押金」「加班」「离婚」「借条」。</p>' +
          '<p class="muted">本原型仅包含有限的示例数据，未覆盖的问题请咨询专业法律人士或拨打 12348。</p>' +
        '</div>';
      return;
    }
    var best = res.best;
    var others = res.candidates.filter(function (x) { return x.id !== best.id; });
    var bestHtml =
      '<div class="best-match" id="bestMatchCard">' +
        '<div class="best-label">🎯 最相关的结果</div>' +
        '<a class="best-title" href="#/detail/' + best.id + '">' + esc(best.title) + ' ›</a>' +
        '<p class="best-summary">' + esc(best.summary) + '</p>' +
        '<div class="best-meta">' + certaintyBadge(best.certainty) +
          '<span class="tag-cat">' + esc(catById(best.category).name) + '</span></div>' +
      '</div>';
    var othersHtml = others.length
      ? '<h3 class="sub-title">其他相关结果</h3><div class="card-list">' +
        others.map(issueRow).join('') + '</div>'
      : '';
    box.innerHTML = bestHtml + othersHtml + disclaimerHtml();
  }

  // ---------- 结果详情页 ----------
  function renderDetail(id) {
    var cached = state.detailCache[id];
    if (cached) { paintDetail(cached); return; }
    app.innerHTML = '<div class="view"><div class="loading">加载中…</div></div>';
    DataAPI.getIssueById(id).then(function (issue) {
      if (!issue) { renderNotFound(); return; }
      state.detailCache[id] = issue;
      paintDetail(issue);
    });
  }

  function paintDetail(issue) {
    var c = catById(issue.category);
    var fav = api.isFavorite(issue.id);

    var lawsHtml = (issue.laws || []).map(function (law) {
      return '<div class="law-card">' +
        '<div class="law-code">📖 ' + esc(law.code) + '</div>' +
        '<p class="law-text">' + esc(law.text) + '</p>' +
        '<div class="law-note">⚠ ' + esc(law.note || D.LAW_NOTE) + '</div>' +
      '</div>';
    }).join('');

    var stepsHtml = (issue.steps || []).map(function (s, idx) {
      return '<li class="step"><span class="step-no">' + (idx + 1) + '</span>' +
        '<div><b>' + esc(s.title) + '</b><p>' + esc(s.detail) + '</p></div></li>';
    }).join('');

    var materialsHtml = (issue.materials || []).map(function (m) {
      return '<li>' + esc(m) + '</li>';
    }).join('');

    var risksHtml = (issue.risks || []).map(function (r) {
      return '<li class="risk-' + riskColor(r.level) + '">' +
        '<span class="risk-level">' + esc(r.level) + '</span>' + esc(r.text) + '</li>';
    }).join('');

    var noticeHtml = issue.notice
      ? '<div class="notice-box">' + issue.notice + '</div>' : '';

    app.innerHTML =
      '<div class="view detail-view">' +
        '<div class="detail-head" style="--cat-color:' + c.color + '">' +
          '<a class="detail-back" href="javascript:history.back()" aria-label="返回">‹ 返回</a>' +
          '<div class="detail-crumb">' + c.icon + ' ' + esc(c.name) + '</div>' +
          '<h1>' + esc(issue.title) + '</h1>' +
          '<div class="detail-badges">' + certaintyBadge(issue.certainty) +
            '<span class="tag-cat">' + esc(c.name) + '</span></div>' +
          '<p class="detail-summary">' + esc(issue.summary) + '</p>' +
        '</div>' +
        noticeHtml +

        '<section class="detail-section">' +
          '<h2><span class="sec-ico">📌</span>一句话结论</h2>' +
          '<p class="conclusion">' + esc(issue.summary) + '</p>' +
        '</section>' +

        '<section class="detail-section">' +
          '<h2><span class="sec-ico">📖</span>相关法律条文</h2>' +
          lawsHtml +
        '</section>' +

        '<section class="detail-section">' +
          '<h2><span class="sec-ico">💬</span>通俗解释</h2>' +
          '<p class="explain">' + esc(issue.explanation) + '</p>' +
        '</section>' +

        '<section class="detail-section">' +
          '<h2><span class="sec-ico">🧭</span>可参考的处理路径</h2>' +
          '<ol class="steps">' + stepsHtml + '</ol>' +
        '</section>' +

        '<section class="detail-section">' +
          '<h2><span class="sec-ico">📎</span>所需材料清单</h2>' +
          '<ul class="materials">' + materialsHtml + '</ul>' +
        '</section>' +

        '<section class="detail-section">' +
          '<h2><span class="sec-ico">⚠️</span>风险提示</h2>' +
          '<ul class="risks">' + risksHtml + '</ul>' +
        '</section>' +

        disclaimerHtml() +

        '<div class="detail-actions">' +
          '<button id="favBtn" class="btn ' + (fav ? 'btn-active' : '') + '">' +
            (fav ? '★ 已收藏' : '☆ 收藏') + '</button>' +
          '<button id="copyBtn" class="btn">📋 复制要点</button>' +
          '<a class="btn btn-primary" href="#/search">🔍 继续提问</a>' +
        '</div>' +
      '</div>';

    // 记录浏览历史
    api.addHistory(issue.id);

    var favBtn = document.getElementById('favBtn');
    favBtn.addEventListener('click', function () {
      var nowFav = api.toggleFavorite(issue.id);
      favBtn.textContent = nowFav ? '★ 已收藏' : '☆ 收藏';
      favBtn.classList.toggle('btn-active', nowFav);
    });

    document.getElementById('copyBtn').addEventListener('click', function () {
      var text = issue.title + '\n\n' + issue.summary + '\n\n' +
        '【通俗解释】\n' + issue.explanation + '\n\n' +
        '【处理路径】\n' + (issue.steps || []).map(function (s, i) {
          return (i + 1) + '. ' + s.title + '：' + s.detail;
        }).join('\n') + '\n\n' +
        '【材料清单】\n' + (issue.materials || []).map(function (m) { return '· ' + m; }).join('\n') +
        '\n\n' + D.DISCLAIMER;
      copyText(text, this);
    });
  }

  function copyText(text, btn) {
    var done = function () {
      var old = btn.textContent;
      btn.textContent = '✓ 已复制';
      setTimeout(function () { btn.textContent = old; }, 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
    } else { fallbackCopy(text, done); }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) {}
    document.body.removeChild(ta);
  }

  // ---------- 我的：历史 / 收藏 ----------
  function renderProfile() {
    var historyIds = api.getHistory();
    var favIds = api.getFavorites();
    function listByIds(ids, emptyText) {
      return ids.map(function (id) {
        for (var i = 0; i < (global.__allIssues || []).length; i++) {
          if (global.__allIssues[i].id === id) return issueRow(global.__allIssues[i]);
        }
        return '';
      }).join('') || '<div class="empty">' + emptyText + '</div>';
    }

    app.innerHTML =
      '<div class="view">' +
        viewHead('我的', '历史记录与收藏') +
        '<div class="profile-block">' +
          '<div class="block-head"><h2>🕘 浏览历史</h2>' +
            '<button class="link-btn" id="clearHistory">清空</button></div>' +
          '<div class="card-list">' + listByIds(historyIds, '还没有浏览记录') + '</div>' +
        '</div>' +
        '<div class="profile-block">' +
          '<div class="block-head"><h2>★ 我的收藏</h2>' +
            '<span class="count-badge">' + favIds.length + ' 项</span></div>' +
          '<div class="card-list">' + listByIds(favIds, '还没有收藏，去详情页点收藏吧') + '</div>' +
        '</div>' +
        '<div class="about-box">' +
          '<b>关于本助手</b>' +
          '<p>便捷式《民法典》普及与求助助手 · 可参赛原型</p>' +
          '<p>数据为结构化示例，条文请以官方文本为准。本作品由 Buddy 应用（WorkBuddy）辅助创作。</p>' +
        '</div>' +
        disclaimerHtml() +
      '</div>';

    document.getElementById('clearHistory').addEventListener('click', function () {
      if (global.confirm('确定清空全部浏览历史吗？')) {
        api.clearHistory();
        renderProfile();
      }
    });
  }

  // ---------- 通用部件 ----------
  function viewHead(title, sub) {
    return '<div class="view-head"><a class="back" href="javascript:history.back()">‹</a>' +
      '<div><h1>' + title + '</h1>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div></div>';
  }

  function renderNotFound() {
    app.innerHTML = '<div class="view"><div class="empty" style="padding:60px 20px">' +
      '没有找到该内容<br><a href="#/">返回首页</a></div></div>';
  }

  function escapeAttr(s) {
    return esc(s).replace(/`/g, '&#96;');
  }

  // ---------- 底部导航高亮 ----------
  function updateNav(hash) {
    var tab = 'home';
    if (hash.indexOf('#/categories') === 0 || hash.indexOf('#/category/') === 0) tab = 'categories';
    else if (hash.indexOf('#/search') === 0) tab = 'search';
    else if (hash.indexOf('#/profile') === 0) tab = 'profile';
    else if (hash.indexOf('#/detail/') === 0) tab = '';
    document.querySelectorAll('.bottom-nav .nav-item').forEach(function (el) {
      el.classList.toggle('active', el.getAttribute('data-tab') === tab);
    });
  }

  // ---------- 路由 ----------
  function router() {
    var hash = global.location.hash || '#/';
    window.scrollTo(0, 0);
    updateNav(hash);

    if (hash === '#/' || hash === '' ) { renderHome(); }
    else if (hash === '#/categories') { renderCategories(); }
    else if (hash.indexOf('#/category/') === 0) { renderCategory(decodeURIComponent(hash.split('/')[2])); }
    else if (hash.indexOf('#/search/') === 0) {
      var parts = hash.split('/');
      renderSearch(parts[2] || '', parts[3] || null);
    }
    else if (hash === '#/search') { renderSearch('', null); }
    else if (hash.indexOf('#/detail/') === 0) { renderDetail(decodeURIComponent(hash.split('/')[2])); }
    else if (hash === '#/profile') { renderProfile(); }
    else { renderNotFound(); }
  }

  // ---------- 启动 ----------
  function init() {
    // 预加载全部议题，供首页/收藏列表快速取用
    global.__allIssues = D.ISSUES;
    state.categories = D.CATEGORIES;

    api.getCategories().then(function (cats) {
      state.categories = cats;
      router();
    }).catch(function () { router(); });

    global.addEventListener('hashchange', router);
  }

  init();
})(window);
