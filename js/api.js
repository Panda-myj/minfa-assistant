/**
 * api.js —— 可替换的数据访问层 (Data Provider)
 * ------------------------------------------------------------------
 * 目标：把"数据从哪来"和"界面怎么用"解耦。
 * 默认实现 LocalProvider 使用 data.js 的结构化示例数据 + localStorage。
 * 若接入真实后端，只需实现同样的方法并替换：
 *     window.DataAPI = new RemoteProvider('https://your-api.example.com');
 * 界面层 (app.js) 只依赖 window.DataAPI 暴露的异步接口，无需改动。
 */
(function (global) {
  'use strict';

  var D = global.MINFA_DATA;

  // ---------- 通用小工具 ----------
  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms || 0); });
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  // 中文无意义助词（用于清洗查询，不做词级切分，避免切碎关键词）
  var STOP_WORDS = ['请问', '我想', '我要', '求助一下', '咨询一下', '怎么办啊',
    '我想问', '想问下', '请问一下', '是怎么回事', '是什么', '如何处理', '怎么办',
    '求助', '咨询', '一下', '这个', '那个', '如何', '怎么', '什么', '哪些', '多少',
    '能否', '是否', '可以', '应该', '吗', '呢', '啊', '呀', '吧', '请问'];

  // 清洗查询文本：去标点、去常见口语助词，保留中文语义片段
  function normalizeQuery(query) {
    var q = String(query || '').trim().toLowerCase();
    q = q.replace(/[\s，。！？、；：,.\/!?;:（）()【】\[\]""''《》<>]+/g, '');
    STOP_WORDS.forEach(function (w) { q = q.split(w).join(''); });
    return q;
  }

  // 生成 n-gram 片段（2~4 字），用于在文本中做包含匹配
  function ngrams(text, min, max) {
    var set = {};
    for (var n = min; n <= max; n++) {
      for (var i = 0; i <= text.length - n; i++) {
        set[text.substr(i, n)] = true;
      }
    }
    return Object.keys(set);
  }

  // 计算单条议题与查询的相关度得分（关键词/标签反向包含 + 查询 n-gram 命中）
  function scoreIssue(issue, query) {
    var q = normalizeQuery(query);
    if (!q) return 0;
    var score = 0;
    var strong = false; // 是否出现强相关信号

    // 1) 议题自带关键词/标签：若完整出现在查询中，得分最高（语义最贴近）
    (issue.keywords || []).concat(issue.tags || []).forEach(function (kw) {
      var k = normalizeQuery(kw);
      if (k && k.length >= 2 && q.indexOf(k) >= 0) { score += 10; strong = true; }
    });

    // 2) 查询片段命中议题文本（标题权重最高）
    var grams = ngrams(q, 2, 4);
    function countHits(field) {
      var text = normalizeQuery(field);
      var hits = 0;
      grams.forEach(function (g) { if (text.indexOf(g) >= 0) hits++; });
      return hits;
    }
    var titleHits = countHits(issue.title);
    var kwText = (issue.keywords || []).join('') + (issue.tags || []).join('');
    score += titleHits * 3;
    score += countHits(kwText) * 2;
    score += countHits(issue.summary) * 1;
    score += countHits((issue.explanation || '').slice(0, 140)) * 0.5;

    // 3) 整句命中加权
    var titleNorm = normalizeQuery(issue.title);
    if (q.length >= 3 && titleNorm.indexOf(q) >= 0) { score += 15; strong = true; }

    // 4) 分类名命中
    var cat = D.CATEGORIES.find(function (c) { return c.id === issue.category; });
    if (cat && q.indexOf(cat.name) >= 0) { score += 6; strong = true; }

    // 相关性门槛：无强信号时，要求标题片段命中率达到 1/3，避免"问题"等通用词误匹配
    var titleRatio = grams.length ? titleHits / grams.length : 0;
    if (!strong && titleRatio < 0.34) return 0;

    return score;
  }

  // ---------- 默认本地实现 ----------
  function LocalProvider() {
    this.name = 'LocalProvider';
    this._historyKey = 'minfa_history_v1';
    this._favKey = 'minfa_favorites_v1';
  }

  LocalProvider.prototype = {
    getCategories: function () {
      return delay(60).then(function () { return clone(D.CATEGORIES); });
    },

    getFeatured: function () {
      var self = this;
      return delay(60).then(function () {
        return D.FEATURED_IDS.map(function (id) { return self._find(id); })
          .filter(Boolean).map(clone);
      });
    },

    getIssueById: function (id) {
      var issue = this._find(id);
      return delay(60).then(function () { return issue ? clone(issue) : null; });
    },

    getIssuesByCategory: function (categoryId) {
      return delay(60).then(function () {
        return D.ISSUES.filter(function (i) { return i.category === categoryId; })
          .map(clone);
      });
    },

    // 搜索问答：自然语言或关键词 -> 相关议题列表（按相关度排序）
    search: function (query, categoryId) {
      var q = String(query || '').trim();
      return delay(120).then(function () {
        var pool = D.ISSUES.filter(function (i) {
          return !categoryId || i.category === categoryId;
        });
        var results = pool.map(function (issue) {
          return { issue: issue, score: scoreIssue(issue, q) };
        }).filter(function (r) { return r.score > 0; });

        results.sort(function (a, b) { return b.score - a.score; });
        return results.map(function (r) {
          return clone(r.issue);
        });
      });
    },

    // 智能问答入口：把用户输入解析为"最佳匹配 + 候选"
    ask: function (query) {
      var self = this;
      return this.search(query).then(function (list) {
        return { query: query, best: list[0] || null, candidates: list.slice(0, 6) };
      });
    },

    // ---------- 历史记录 ----------
    getHistory: function () {
      return this._read(this._historyKey);
    },
    addHistory: function (id) {
      var list = this._read(this._historyKey).filter(function (x) { return x !== id; });
      list.unshift(id);
      this._write(this._historyKey, list.slice(0, 30));
    },
    clearHistory: function () {
      this._write(this._historyKey, []);
    },

    // ---------- 收藏 ----------
    getFavorites: function () {
      return this._read(this._favKey);
    },
    toggleFavorite: function (id) {
      var list = this._read(this._favKey);
      var idx = list.indexOf(id);
      if (idx >= 0) list.splice(idx, 1); else list.unshift(id);
      this._write(this._favKey, list);
      return list.indexOf(id) >= 0;
    },
    isFavorite: function (id) {
      return this._read(this._favKey).indexOf(id) >= 0;
    },

    // ---------- 内部 ----------
    _find: function (id) {
      for (var i = 0; i < D.ISSUES.length; i++) {
        if (D.ISSUES[i].id === id) return D.ISSUES[i];
      }
      return null;
    },
    _read: function (key) {
      try {
        var v = global.localStorage.getItem(key);
        return v ? JSON.parse(v) : [];
      } catch (e) { return []; }
    },
    _write: function (key, value) {
      try { global.localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
    }
  };

  // ---------- 远程实现示例（占位，便于替换真实后端） ----------
  // function RemoteProvider(baseUrl) { this.baseUrl = baseUrl; this.name = 'RemoteProvider'; }
  // RemoteProvider.prototype = {
  //   getCategories: function(){ return fetch(this.baseUrl + '/categories').then(r=>r.json()); },
  //   search: function(q, cat){ return fetch(this.baseUrl + '/search?q='+encodeURIComponent(q)+(cat?'&cat='+cat:'')).then(r=>r.json()); },
  //   ... 其余方法保持一致
  // };

  // 暴露给界面层。替换数据源时只需改这一行。
  global.DataAPI = new LocalProvider();
})(window);
