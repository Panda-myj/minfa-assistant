/**
 * api.js —— 可替换的数据访问层 (Data Provider)
 * ------------------------------------------------------------------
 * 目标：把"数据从哪来"和"界面怎么用"解耦。
 * 默认实现 LocalProvider 使用 data.js（场景解读）+ laws.js（民法典1260条全文）+ localStorage。
 * 若接入真实后端，只需实现同样的方法并替换：
 *     window.DataAPI = new RemoteProvider('https://your-api.example.com');
 * 界面层 (app.js) 只依赖 window.DataAPI 暴露的异步接口，无需改动。
 */
(function (global) {
  'use strict';

  var D = global.MINFA_DATA;
  var C = global.CIVIL_CODE || { articles: [], structure: [], meta: {} };

  // 条号中文转数字（支持"第x条"查询）
  function cn2num(s) {
    var d = { 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
    var total = 0, section = 0, num = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (d[ch] !== undefined) num = d[ch];
      else if (ch === '十') { section += (num || 1) * 10; num = 0; }
      else if (ch === '百') { section += (num || 1) * 100; num = 0; }
      else if (ch === '千') { section += (num || 1) * 1000; num = 0; }
    }
    return section + num;
  }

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

  // 生活口语 -> 法条术语同义词映射（检索时扩展查询词）
  var SYNONYMS = {
    '押金': ['押金', '保证金', '定金'], '拖欠工资': ['劳动报酬', '工资', '劳务报酬'],
    '工资': ['劳动报酬', '工资'], '辞退': ['解除劳动合同', '解除劳动关系'],
    '离婚冷静期': ['离婚登记', '三十日', '撤回离婚登记申请'], '离婚': ['离婚', '离婚登记'],
    '高空抛物': ['高空抛物', '抛掷物', '坠落物', '建筑物'], '被狗咬': ['饲养动物', '动物损害'],
    '出轨': ['重婚', '与他人同居', '离婚'], '家暴': ['家庭暴力', '实施家庭暴力'],
    '彩礼': ['彩礼', '按照习俗给付的彩礼'], '继承': ['继承', '遗产'],
    '遗嘱': ['遗嘱', '遗赠'], '买房': ['不动产', '房屋', '买卖合同'],
    '租房': ['租赁', '承租人', '出租人'], '房东': ['出租人', '租赁'],
    '违约金': ['违约金', '损失赔偿'], '合同违约': ['违约', '不履行', '违约责任'],
    '定金': ['定金', '订金'], '工伤': ['工伤保险', '用人单位'],
    '交通事故': ['机动车', '交通事故', '损害赔偿'], '医疗事故': ['医疗损害', '医疗机构'],
    '名誉': ['名誉权', '侮辱', '诽谤'], '隐私': ['隐私权', '个人信息'],
    '肖像': ['肖像权', '肖像'], '网络暴力': ['网络', '名誉权', '侮辱', '诽谤'],
    '个人信息': ['个人信息', '隐私权'], '宠物': ['饲养动物', '动物'],
    '借条': ['借款合同', '借贷'], '欠钱': ['借款', '债务', '债权债务'],
    '担保': ['保证', '担保物权', '抵押'], '抵押': ['抵押', '担保物权']
  };
  function buildSearchTerms(raw) {
    var terms = [];
    function add(t) {
      t = normalizeQuery(t);
      if (t.length >= 2 && terms.indexOf(t) < 0) terms.push(t);
    }
    add(raw);
    // 口语同义词扩展
    Object.keys(SYNONYMS).forEach(function (k) {
      if (raw.indexOf(k) >= 0) {
        SYNONYMS[k].forEach(add);
      }
    });
    // 长句按标点切分后，每段单独作为查询词
    String(raw).split(/[\s，。！？、；：,.;!?（）()《》]+/).forEach(add);
    return terms;
  }

  // 按条号定位条文（二分查找，articles 按 n 升序）
  function lawByNumber(n) {
    if (!n || n < 1 || n > C.articles.length) return null;
    return C.articles[n - 1] || null;
  }

  // 反查条文所属编名（用于筛选/展示）
  function lawPath(law) {
    for (var b = 0; b < C.structure.length; b++) {
      var secs = C.structure[b].sections;
      for (var s = 0; s < secs.length; s++) {
        if (secs[s].articles.indexOf(law.n) >= 0) {
          return [C.structure[b].name, secs[s].name];
        }
      }
    }
    return ['民法典', '条文'];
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

    // ---------- 民法典全文 ----------
    getLawMeta: function () {
      return delay(30).then(function () { return clone(C.meta); });
    },

    getStructure: function () {
      return delay(40).then(function () { return clone(C.structure); });
    },

    getArticlesBySection: function (bookIdx, sectionIdx) {
      return delay(40).then(function () {
        var sec = C.structure[bookIdx] && C.structure[bookIdx].sections[sectionIdx];
        if (!sec) return [];
        return sec.articles.map(function (n) { return lawByNumber(n); }).filter(Boolean).map(clone);
      });
    },

    // 按条号取条文（支持数字、中文条号、"第一百条"等）
    getLawByNumber: function (q) {
      var n = /^\d+$/.test(String(q).trim()) ? parseInt(q, 10)
        : cn2num(String(q).replace(/第|条|中华人民共和国|民法典/g, '').trim());
      return delay(30).then(function () {
        var law = lawByNumber(n);
        return law ? clone(law) : null;
      });
    },

    // 全文检索：在1260条原文中按关键词/语义片段匹配
    searchLaws: function (query, bookName) {
      var raw = String(query || '').trim();
      // 生活口语 -> 法条术语扩展，缓解"用户说的"和"法条写的"之间的语义鸿沟
      var terms = buildSearchTerms(raw);
      var numMatch = raw.match(/第?([一二三四五六七八九十百千万零\d]+)条/);
      return delay(100).then(function () {
        // 1) 明确的条号查询优先精确返回
        if (numMatch && /^\d+$|[一二三四五六七八九十百千万零]/.test(numMatch[1])) {
          var n = /^\d+$/.test(numMatch[1]) ? parseInt(numMatch[1], 10) : cn2num(numMatch[1]);
          var exact = lawByNumber(n);
          if (exact && (!bookName || lawPath(exact)[0] === bookName)) {
            return [clone(Object.assign({}, exact, { _score: 999 }))];
          }
        }
        if (!terms.length) return [];
        var results = [];
        for (var i = 0; i < C.articles.length; i++) {
          var a = C.articles[i];
          if (bookName && lawPath(a)[0] !== bookName) continue;
          var text = normalizeQuery(a.t);
          var best = 0;
          // 每个查询词独立匹配，取最高分（避免跨词 n-gram 稀释）
          for (var ti = 0; ti < terms.length; ti++) {
            var term = terms[ti];
            var s = 0;
            if (term.length >= 2 && text.indexOf(term) >= 0) {
              s = 10 + term.length; // 完整命中，越长分越高
            } else if (term.length >= 2) {
              var grams = ngrams(term, 2, Math.min(3, term.length));
              var hits = 0;
              for (var g = 0; g < grams.length; g++) {
                if (text.indexOf(grams[g]) >= 0) hits++;
              }
              if (grams.length && hits / grams.length >= 0.6) s = 4 + hits;
            }
            if (s > best) best = s;
          }
          if (best > 0) results.push(Object.assign({}, a, { _score: best }));
        }
        results.sort(function (a, b) { return b._score - a._score || a.n - b.n; });
        return results.slice(0, 40).map(clone);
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
