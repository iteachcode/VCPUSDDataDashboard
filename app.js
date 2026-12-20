/* Feeds — a small RSS reader PWA.
   Data lives on this device: feeds, settings and Reading List in localStorage,
   downloaded articles in IndexedDB. fetch.php fetches feeds and pages for us. */
'use strict';

const PROXY = 'fetch.php';
const MAX_ITEMS_PER_FEED = 100;
const KEEP_DAYS = 45;
const TIMELINE_LIMIT = 400;
const AUTO_REFRESH_MS = 15 * 60 * 1000;
const APP_VERSION = '1.0';

/* ================= helpers ================= */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));

function hash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function abs(u, base) {
  if (!u) return '';
  try { return new URL(u.trim(), base).href; } catch { return ''; }
}
function httpsImg(u) { return u ? u.replace(/^http:\/\//i, 'https://') : ''; }

const htmlParser = new DOMParser();
function plain(html) {
  if (!html) return '';
  if (!/[<&]/.test(html)) return html.replace(/\s+/g, ' ').trim();
  const d = htmlParser.parseFromString(html, 'text/html');
  return (d.body.textContent || '').replace(/\s+/g, ' ').trim();
}

function fmtTime(ms) {
  if (!ms) return '';
  const d = new Date(ms), now = new Date();
  const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return t;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday, ' + t;
  if (now - d < 6 * 864e5 && now > d) return d.toLocaleDateString([], { weekday: 'long' }) + ', ' + t;
  const opts = { month: 'short', day: 'numeric' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString([], opts);
}
function fmtLong(ms) {
  if (!ms) return '';
  return new Date(ms).toLocaleString([], { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/* ================= icons ================= */
const ICON_PATHS = {
  leaf: '<path d="M20.6 3.4C11.2 3.3 4.4 7.4 4.4 14.3c0 1.5.4 2.9 1.2 4C7 13.6 10.6 10 15.2 7.9 11 10.6 8 14.3 6.9 19.2c1.1.6 2.4 1 3.9 1 6.3 0 9.9-6.5 9.8-16.8z" fill="currentColor" stroke="none"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5l5 5" stroke-width="2.4"/>',
  books: '<g fill="currentColor" stroke="none"><rect x="2.5" y="4" width="5" height="16.5" rx="1.2"/><rect x="9" y="6.5" width="5" height="14" rx="1.2"/><path d="M15.3 5.9l3.6-.9a1 1 0 0 1 1.2.7l3 13.6a1 1 0 0 1-.8 1.2l-3.6.8a1 1 0 0 1-1.2-.7L14.6 7a1 1 0 0 1 .7-1.1z"/></g><g stroke="#232325" stroke-width="1.4"><path d="M4 15.5h2M10.5 15.5h2"/></g>',
  lines: '<path d="M3.5 7h17M6.5 12h11M9.5 17h5" stroke-width="2.3"/>',
  gear: '<circle cx="12" cy="12" r="6.6"/><circle cx="12" cy="12" r="2.3"/><path d="M18.6 12h2.6M16.7 16.7l1.9 1.9M12 18.6v2.6M7.3 16.7l-1.9 1.9M5.4 12H2.8M7.3 7.3L5.4 5.4M12 5.4V2.8M16.7 7.3l1.9-1.9" stroke-width="2.4"/>',
  plus: '<path d="M12 5v14M5 12h14" stroke-width="2.3"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20.2 3.8v4.6h-4.6"/>',
  back: '<path d="M15 4.5L7.5 12l7.5 7.5" stroke-width="2.4"/>',
  chev: '<path d="M9 5l7 7-7 7" stroke-width="2.4"/>',
  share: '<path d="M12 3.5v11M8 7.2l4-3.7 4 3.7"/><path d="M8.5 10.5H6.8a1.3 1.3 0 0 0-1.3 1.3v7.9a1.3 1.3 0 0 0 1.3 1.3h10.4a1.3 1.3 0 0 0 1.3-1.3v-7.9a1.3 1.3 0 0 0-1.3-1.3h-1.7"/>',
  safari: '<circle cx="12" cy="12" r="9"/><path d="M15.8 8.2l-2.3 5.3-5.3 2.3 2.3-5.3z" fill="currentColor"/>',
  bookmark: '<path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z"/>',
  bookmarkFill: '<path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z" fill="currentColor"/>',
  textsize: '<path d="M2.5 19l3.6-9 3.6 9M3.8 16h4.6M11.5 19l5-13 5 13M13.4 14.5h6.2"/>',
  paste: '<rect x="5.5" y="5" width="13" height="16" rx="2.2"/><path d="M9 5V3.8c0-.4.3-.8.8-.8h4.4c.5 0 .8.4.8.8V5" /><path d="M9 11h6M9 15h4"/>',
  newspaper: '<rect x="6" y="3.5" width="15.5" height="17" rx="2.6" fill="currentColor" stroke="none"/><rect x="2.5" y="8.5" width="3" height="12" rx="1.5" fill="currentColor" stroke="none"/><g fill="var(--card, #1c1c1e)" stroke="none"><rect x="9" y="6.5" width="9.5" height="2.2" rx="1.1"/><rect x="9" y="10.8" width="4.3" height="4.3" rx="1"/><rect x="14.7" y="10.8" width="3.8" height="1.7" rx=".85"/><rect x="14.7" y="13.4" width="3.8" height="1.7" rx=".85"/><rect x="9" y="16.6" width="9.5" height="1.7" rx=".85"/></g>',
  newsOutline: '<rect x="6.5" y="4" width="14" height="16" rx="2"/><path d="M6.5 9H4.5a1 1 0 0 0-1 1v8a2 2 0 0 0 4 0"/><path d="M10 8h7M10 12h3M15 12h2M10 16h7" stroke-width="1.6"/>',
  rss: '<circle cx="5.5" cy="18.5" r="1.6" fill="currentColor" stroke="none"/><path d="M4 11.5a8.5 8.5 0 0 1 8.5 8.5M4 4.5A15.5 15.5 0 0 1 19.5 20"/>',
  play: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M10 9v6l5-3z" fill="currentColor"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6 8.5-6M3.5 18l6.5-6M20.5 18l-6.5-6" stroke-width="1.6"/>',
  mic: '<rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v4M8.5 21.5h7"/>',
  bubbles: '<path d="M14.5 4h-9A2.5 2.5 0 0 0 3 6.5v5A2.5 2.5 0 0 0 5.5 14H6v3l3.5-3h5a2.5 2.5 0 0 0 2.5-2.5v-5A2.5 2.5 0 0 0 14.5 4z"/><path d="M17 8h1.5A2.5 2.5 0 0 1 21 10.5v4.5a2.5 2.5 0 0 1-2.5 2.5H18v2.5l-3-2.5h-3.5a2.5 2.5 0 0 1-2-1"/>',
  trash: '<path d="M4 6.5h16M9.5 6.5V4.5h5v2M6.5 6.5l1 13h9l1-13"/>',
  pencil: '<path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5z"/>',
};
function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
}

/* ================= storage ================= */
const LS = {
  get(k, d) { try { const v = localStorage.getItem('feeds.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('feeds.' + k, JSON.stringify(v)); } catch (e) { console.warn('Storage full?', e); } },
};

const idb = (() => {
  let dbp = null;
  const mem = new Map(); // fallback when IndexedDB is unavailable
  function open() {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        if (!('indexedDB' in window)) return rej(new Error('no idb'));
        const r = indexedDB.open('feeds-reader', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    return dbp;
  }
  async function run(mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('kv', mode);
      const req = fn(t.objectStore('kv'));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = t.onabort = () => rej(t.error);
    });
  }
  return {
    get: k => run('readonly', s => s.get(k)).catch(() => mem.get(k)),
    set: (k, v) => run('readwrite', s => s.put(v, k)).catch(() => { mem.set(k, v); }),
    del: k => run('readwrite', s => s.delete(k)).catch(() => { mem.delete(k); }),
    keys: () => run('readonly', s => s.getAllKeys()).catch(() => [...mem.keys()]),
  };
})();

/* ================= state ================= */
const state = {
  feeds: LS.get('list', []),            // [{id, title, url, site}]
  saved: LS.get('saved', []),           // [item + savedAt]
  settings: Object.assign({ openIn: 'reader', fontSize: 19, serif: false }, LS.get('settings', {})),
  read: new Set(LS.get('read', [])),
  lastRefresh: LS.get('lastRefresh', 0),
  items: new Map(),                     // feedId -> items[]
  byId: new Map(),
  errors: {},
  refreshing: false,
  base: null,
  query: '',
};
const saveFeeds = () => LS.set('list', state.feeds);
const saveSaved = () => LS.set('saved', state.saved);
const saveSettings = () => LS.set('settings', state.settings);
const feedById = id => state.feeds.find(f => f.id === id);
const isSaved = id => state.saved.some(s => s.id === id);

function markRead(id) {
  if (state.read.has(id)) return;
  state.read.add(id);
  if (state.read.size > 5000) state.read = new Set([...state.read].slice(-4000));
  LS.set('read', [...state.read]);
  document.querySelectorAll(`.row[data-id="${CSS.escape(id)}"]`).forEach(r => r.classList.add('is-read'));
}

function rebuildIndex() {
  state.byId = new Map();
  for (const s of state.saved) state.byId.set(s.id, s);
  for (const list of state.items.values()) for (const it of list) state.byId.set(it.id, it);
}

/* ================= network ================= */
async function proxyFetch(url, timeout = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(`${PROXY}?url=${encodeURIComponent(url)}`, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) {
      let msg = `Request failed (${res.status})`;
      try { const j = await res.json(); if (j.error) msg = j.error; } catch {}
      if (res.status === 404) msg = 'fetch.php was not found on the server.';
      throw new Error(msg);
    }
    const text = await res.text();
    if (text.startsWith('<?php')) throw new Error('Your server isn’t running PHP, so fetch.php can’t work. See the README.');
    return { text, finalUrl: res.headers.get('X-Final-Url') || url, type: res.headers.get('X-Upstream-Type') || '' };
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('The site took too long to answer.');
    if (e instanceof TypeError) throw new Error(navigator.onLine === false ? 'You’re offline.' : 'Couldn’t reach your server.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/* ================= feed parsing ================= */
const NS = {
  media: 'http://search.yahoo.com/mrss',
  content: 'http://purl.org/rss/1.0/modules/content/',
  dc: 'http://purl.org/dc/elements/1.1/',
  itunes: 'http://www.itunes.com/dtds/podcast-1.0.dtd',
};
const nsOk = (c, ns) => ns === undefined || (ns === NS.media ? (c.namespaceURI || '').startsWith(ns) : c.namespaceURI === ns);
const kids = (el, name, ns) => el ? [...el.children].filter(c => c.localName === name && nsOk(c, ns)) : [];
const kid = (el, name, ns) => kids(el, name, ns)[0] || null;
const own = (el, name) => el ? [...el.children].find(c => c.localName === name && c.namespaceURI === el.namespaceURI) || null : null;
const txt = el => el ? el.textContent.trim() : '';

const ENTITIES = { nbsp: 160, mdash: 8212, ndash: 8211, hellip: 8230, rsquo: 8217, lsquo: 8216, rdquo: 8221, ldquo: 8220, copy: 169, reg: 174, trade: 8482, eacute: 233, egrave: 232, agrave: 224, ccedil: 231, uuml: 252, ouml: 246, auml: 228, euro: 8364, pound: 163, middot: 183, bull: 8226, laquo: 171, raquo: 187, times: 215 };
function repairXml(s) {
  return s.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)([a-z][a-z0-9]*;)?/gi, (m, name) => {
    if (!name) return '&amp;';
    const code = ENTITIES[name.slice(0, -1).toLowerCase()];
    return code ? `&#${code};` : '&amp;' + name;
  });
}

function parseXml(s) {
  let doc = new DOMParser().parseFromString(s, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) {
    doc = new DOMParser().parseFromString(repairXml(s), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) return null;
  }
  return doc;
}

function looksLikeFeed(t) {
  const head = t.slice(0, 3000);
  return /<(rss|feed|rdf:RDF)[\s>]/i.test(head) || /^\s*<\?xml/i.test(head) && /<(rss|feed|rdf:RDF|channel)[\s>]/i.test(t.slice(0, 20000));
}

function parseFeed(text, url) {
  const t = (text || '').replace(/^\ufeff/, '').trim();
  if (t.startsWith('{')) {
    try { return parseJsonFeed(JSON.parse(t), url); } catch { return null; }
  }
  if (!looksLikeFeed(t)) return null;
  const doc = parseXml(t);
  if (!doc) return null;
  const root = doc.documentElement;
  let chan, entries, kind;
  if (root.localName === 'rss') { chan = kid(root, 'channel'); entries = kids(chan, 'item'); kind = 'rss'; }
  else if (root.localName === 'feed') { chan = root; entries = kids(root, 'entry'); kind = 'atom'; }
  else if (root.localName === 'RDF') { chan = kids(root, 'channel').find(c => c.localName === 'channel'); entries = [...root.children].filter(c => c.localName === 'item'); kind = 'rss'; }
  else return null;
  if (!chan) return null;
  let host = '';
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch {}
  const title = plain(txt(own(chan, 'title'))) || host || 'Untitled feed';
  const site = kind === 'atom' ? atomLink(chan, url) : abs(txt(own(chan, 'link')), url);
  const items = entries.map(e => kind === 'atom' ? parseAtomEntry(e, url) : parseRssItem(e, url)).filter(i => i.link || i.title);
  return { title, site, items };
}

function bestImgInHtml(html, base) {
  if (!html) return '';
  const re = /<img\b[^>]*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const tag = m[0];
    if (/\b(width|height)=["']?1["'\s>]/i.test(tag) || /(feedburner|pixel|tracker|stats\.|\/ads?\/|gravatar|emoji)/i.test(tag)) continue;
    const src = tag.match(/\bsrc=["']([^"']+)["']/i);
    if (src && !src[1].startsWith('data:')) return abs(src[1].replace(/&amp;/g, '&'), base);
  }
  return '';
}

function mediaImage(el, base) {
  const scopes = [el, ...kids(el, 'group', NS.media)];
  for (const s of scopes) {
    const th = kid(s, 'thumbnail', NS.media);
    if (th && th.getAttribute('url')) return abs(th.getAttribute('url'), base);
    for (const c of kids(s, 'content', NS.media)) {
      const u = c.getAttribute('url') || '', ty = c.getAttribute('type') || '', med = c.getAttribute('medium') || '';
      if (u && (med === 'image' || ty.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(u))) return abs(u, base);
      const inner = kid(c, 'thumbnail', NS.media);
      if (inner && inner.getAttribute('url')) return abs(inner.getAttribute('url'), base);
    }
  }
  return '';
}

function parseRssItem(el, base) {
  const guidEl = own(el, 'guid');
  const guid = txt(guidEl);
  let link = txt(own(el, 'link'));
  if (!link && guid && guidEl.getAttribute('isPermaLink') !== 'false' && /^https?:/i.test(guid)) link = guid;
  link = abs(link, base);
  const html = txt(kid(el, 'encoded', NS.content)) || txt(own(el, 'description')) ||
    textToHtml(txt(kid(kid(el, 'group', NS.media), 'description', NS.media)));
  const dateStr = txt(own(el, 'pubDate')) || txt(kid(el, 'date', NS.dc)) || txt(own(el, 'date'));
  let image = mediaImage(el, base), audio = '';
  for (const enc of kids(el, 'enclosure')) {
    const ty = enc.getAttribute('type') || '', u = enc.getAttribute('url');
    if (!u) continue;
    if (!image && ty.startsWith('image/')) image = abs(u, base);
    if (!audio && (ty.startsWith('audio/') || /\.(mp3|m4a|aac|ogg)(\?|$)/i.test(u))) audio = abs(u, base);
  }
  if (!image) { const it = kid(el, 'image', NS.itunes); if (it) image = abs(it.getAttribute('href'), base); }
  if (!image) image = bestImgInHtml(html, base);
  return {
    guid: guid || link,
    title: txt(own(el, 'title')),
    link, html, image, audio,
    date: Date.parse(dateStr) || 0,
    author: txt(kid(el, 'creator', NS.dc)) || txt(own(el, 'author')) || txt(kid(el, 'author', NS.itunes)),
  };
}

function atomLink(el, base) {
  const ls = [...el.children].filter(c => c.localName === 'link' && c.namespaceURI === el.namespaceURI);
  const l = ls.find(x => (x.getAttribute('rel') || 'alternate') === 'alternate') || ls[0];
  return l ? abs(l.getAttribute('href'), base) : '';
}
function atomText(el) {
  if (!el) return '';
  const type = (el.getAttribute('type') || 'text').toLowerCase();
  if (type === 'xhtml') {
    const div = [...el.children].find(c => c.localName === 'div');
    return div ? div.innerHTML : el.innerHTML;
  }
  if (type === 'html' || type.includes('html')) return el.textContent.trim();
  return textToHtml(el.textContent.trim());
}
function textToHtml(t) {
  if (!t) return '';
  return t.split(/\n{2,}/).map(p => '<p>' + esc(p).replace(/\n/g, '<br>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>') + '</p>').join('');
}

function parseAtomEntry(el, base) {
  const link = atomLink(el, base);
  const html = atomText(own(el, 'content')) || atomText(own(el, 'summary')) ||
    textToHtml(txt(kid(kid(el, 'group', NS.media), 'description', NS.media)));
  const author = own(el, 'author');
  let image = mediaImage(el, base);
  if (!image) image = bestImgInHtml(html, base);
  const t = own(el, 'title');
  return {
    guid: txt(own(el, 'id')) || link,
    title: t ? (t.getAttribute('type') === 'html' ? plain(t.textContent) : t.textContent.trim()) : '',
    link, html, image, audio: '',
    date: Date.parse(txt(own(el, 'published')) || txt(own(el, 'updated')) || txt(own(el, 'issued'))) || 0,
    author: author ? txt(own(author, 'name')) : '',
  };
}

function parseJsonFeed(j, url) {
  if (!j || !String(j.version || '').includes('jsonfeed') || !Array.isArray(j.items)) return null;
  return {
    title: j.title || 'Untitled feed',
    site: abs(j.home_page_url || '', url),
    items: j.items.map(i => {
      const html = i.content_html || (i.content_text ? textToHtml(i.content_text) : '') || (i.summary ? textToHtml(i.summary) : '');
      const att = (i.attachments || []).find(a => /^audio\//.test(a.mime_type || ''));
      return {
        guid: String(i.id || i.url || ''),
        title: i.title || plain(i.summary || i.content_text || '').slice(0, 120),
        link: abs(i.url || i.external_url || '', url),
        html,
        image: abs(i.image || i.banner_image || '', url) || bestImgInHtml(html, url),
        audio: att ? abs(att.url, url) : '',
        date: Date.parse(i.date_published || i.date_modified || '') || 0,
        author: (i.authors && i.authors[0] && i.authors[0].name) || (i.author && i.author.name) || '',
      };
    }),
  };
}

function makeItem(feedId, raw) {
  const html = (raw.html || '').slice(0, 300000);
  return {
    id: hash(feedId + '|' + (raw.guid || raw.link || raw.title)),
    feedId,
    title: plain(raw.title) || '(Untitled)',
    link: raw.link || '',
    date: raw.date || 0,
    image: httpsImg(raw.image || ''),
    audio: raw.audio || '',
    author: plain(raw.author || ''),
    html,
    excerpt: plain(html).slice(0, 300),
  };
}

/* ================= finding a feed from any link ================= */
async function tryFeed(url) {
  try {
    const r = await proxyFetch(url);
    const f = parseFeed(r.text, r.finalUrl);
    return f ? { url, ...f } : null;
  } catch { return null; }
}

async function knownPatterns(u) {
  const h = u.hostname.replace(/^(www|m|old|new)\./, '');
  const path = u.pathname;
  if (h === 'reddit.com') {
    const m = path.match(/^\/(r|u|user)\/[^/]+/);
    if (m) return [`https://www.reddit.com${m[0]}/.rss`];
    if (path === '/' || path === '') return ['https://www.reddit.com/.rss'];
  }
  if (h === 'bsky.app') {
    const m = path.match(/^\/profile\/[^/]+/);
    if (m) return [`https://bsky.app${m[0]}/rss`];
  }
  if (h === 'medium.com' && path.startsWith('/@')) return [`https://medium.com/feed/${path.split('/')[1]}`];
  if (h.endsWith('.substack.com')) return [`${u.origin}/feed`];
  if (h === 'youtube.com') {
    const ch = path.match(/^\/channel\/(UC[\w-]+)/);
    if (ch) return [`https://www.youtube.com/feeds/videos.xml?channel_id=${ch[1]}`];
    const list = u.searchParams.get('list');
    if (list) return [`https://www.youtube.com/feeds/videos.xml?playlist_id=${list}`];
  }
  if (h === 'podcasts.apple.com') {
    const m = path.match(/id(\d+)/);
    if (m) {
      try {
        const r = await proxyFetch(`https://itunes.apple.com/lookup?id=${m[1]}&entity=podcast`);
        const j = JSON.parse(r.text);
        const f = j.results && j.results[0] && j.results[0].feedUrl;
        if (f) return [f];
      } catch {}
    }
  }
  if (/^\/@[\w.-]+\/?$/.test(path)) return [`${u.origin}${path.replace(/\/$/, '')}.rss`]; // Mastodon
  return [];
}

async function resolveFeed(input) {
  let s = input.trim();
  if (/^feed:/i.test(s)) s = s.replace(/^feed:(\/\/)?/i, '');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch { throw new Error('That doesn’t look like a link.'); }
  if (!u.hostname.includes('.')) throw new Error('That doesn’t look like a link.');

  for (const c of await knownPatterns(u)) {
    const r = await tryFeed(c);
    if (r) return r;
  }

  const page = await proxyFetch(u.href); // errors here are shown to the user
  const direct = parseFeed(page.text, page.finalUrl);
  if (direct) return { url: u.href, ...direct };

  const doc = new DOMParser().parseFromString(page.text, 'text/html');
  const found = [...doc.querySelectorAll('link[rel~="alternate" i]')]
    .filter(l => /(rss|atom|feed\+json|application\/json)/i.test(l.getAttribute('type') || ''))
    .map(l => abs(l.getAttribute('href'), page.finalUrl)).filter(Boolean);
  if (/youtube\.com$/.test(u.hostname)) {
    const m = page.text.match(/"(?:channelId|externalId)":"(UC[\w-]{22})"/);
    if (m) found.push(`https://www.youtube.com/feeds/videos.xml?channel_id=${m[1]}`);
  }
  // Prefer feeds that aren't comment feeds.
  found.sort((a, b) => /comments/i.test(a) - /comments/i.test(b));
  for (const l of [...new Set(found)]) {
    const r = await tryFeed(l);
    if (r) return r;
  }
  const origin = new URL(page.finalUrl).origin;
  for (const p of ['/feed', '/rss', '/feed.xml', '/rss.xml', '/atom.xml', '/index.xml', '/feed/rss']) {
    const r = await tryFeed(origin + p);
    if (r) return r;
  }
  throw new Error('Couldn’t find a feed at that link.');
}

/* ================= refreshing ================= */
async function refreshFeed(feed) {
  try {
    const r = await proxyFetch(feed.url);
    const f = parseFeed(r.text, r.finalUrl);
    if (!f) throw new Error('This link no longer returns a feed.');
    const old = state.items.get(feed.id) || [];
    const oldMap = new Map(old.map(i => [i.id, i]));
    const now = Date.now();
    const fresh = f.items.map(raw => {
      const it = makeItem(feed.id, raw);
      if (!it.date) it.date = oldMap.has(it.id) ? oldMap.get(it.id).date : now;
      return it;
    });
    const freshIds = new Set(fresh.map(i => i.id));
    const cutoff = now - KEEP_DAYS * 864e5;
    const merged = fresh.concat(old.filter(i => !freshIds.has(i.id) && i.date > cutoff))
      .sort((a, b) => b.date - a.date).slice(0, MAX_ITEMS_PER_FEED);
    state.items.set(feed.id, merged);
    await idb.set('items:' + feed.id, merged);
    delete state.errors[feed.id];
    if (!feed.site && f.site) { feed.site = f.site; saveFeeds(); }
  } catch (e) {
    state.errors[feed.id] = e.message || 'Couldn’t load';
  }
}

async function refreshAll(feeds = state.feeds) {
  if (state.refreshing || !feeds.length) return;
  state.refreshing = true;
  setProgress(0.05);
  document.querySelectorAll('[data-action="refresh"]').forEach(b => b.classList.add('spin'));
  let done = 0;
  const queue = [...feeds];
  const worker = async () => {
    while (queue.length) {
      await refreshFeed(queue.shift());
      setProgress(0.05 + 0.95 * (++done / feeds.length));
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, feeds.length) }, worker));
  state.refreshing = false;
  if (feeds === state.feeds) { state.lastRefresh = Date.now(); LS.set('lastRefresh', state.lastRefresh); }
  rebuildIndex();
  setProgress(null);
  stopPtr();
  rerender();
  const failed = feeds.filter(f => state.errors[f.id]).length;
  if (failed && feeds.length > 1) toast(`${failed} feed${failed > 1 ? 's' : ''} couldn’t be updated.`, 'Details', () => go('#/feeds'));
  else if (failed) toast(state.errors[feeds[0].id]);
}

function maybeRefresh(maxAge = AUTO_REFRESH_MS) {
  if (navigator.onLine !== false && Date.now() - state.lastRefresh > maxAge) refreshAll();
}

let progressTimer;
function setProgress(p) {
  const bar = $('#progress');
  clearTimeout(progressTimer);
  if (p == null) {
    bar.style.width = '100%';
    progressTimer = setTimeout(() => { bar.classList.remove('on'); setTimeout(() => (bar.style.width = '0'), 400); }, 250);
    return;
  }
  bar.classList.add('on');
  bar.style.width = Math.round(p * 100) + '%';
}

/* ================= rendering: lists ================= */
function rowHtml(it, { action = 'save' } = {}) {
  const feed = feedById(it.feedId);
  const src = feed ? feed.title : (it.feedTitle || '');
  const read = state.read.has(it.id) ? ' is-read' : '';
  const saved = action !== 'remove' && isSaved(it.id) ? ' is-saved' : '';
  const act = action === 'remove'
    ? `<button class="act-delete" data-action="unsave" data-id="${esc(it.id)}">${icon('trash')}Remove</button>`
    : (saved
      ? `<button class="act-save" data-action="unsave" data-id="${esc(it.id)}">${icon('bookmarkFill')}Saved</button>`
      : `<button class="act-save" data-action="save" data-id="${esc(it.id)}">${icon('bookmark')}Save</button>`);
  return `<li class="swipe">
    <div class="swipe-actions">${act}</div>
    <a class="swipe-content row${read}${saved}" href="#/read/${encodeURIComponent(it.id)}" data-id="${esc(it.id)}">
      <div class="row-text">
        <div class="src">${esc(src)}</div>
        <div class="title">${esc(it.title)}</div>
        <div class="time">${esc(fmtTime(it.date))}</div>
      </div>
      ${it.image ? `<img class="thumb" src="${esc(it.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}
    </a>
  </li>`;
}

function allItems() {
  const out = [];
  for (const f of state.feeds) out.push(...(state.items.get(f.id) || []));
  return out.sort((a, b) => b.date - a.date);
}

function installBanner() {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!ios || navigator.standalone || LS.get('installDismissed', false)) return '';
  return `<div class="banner"><div><b>Install this app:</b> tap the Share button in Safari, then <b>Add to Home Screen</b>.</div><button data-action="dismiss-install" aria-label="Dismiss">×</button></div>`;
}

function viewTimeline() {
  if (!state.feeds.length) {
    return `${installBanner()}<div class="empty"><h2>No feeds yet</h2>Add a blog, news site, YouTube channel or podcast to start your timeline.<br>
      <button class="btn" data-action="add">${icon('plus')}Add a feed</button>
      <br><button class="btn secondary" data-action="import">Import OPML</button></div>`;
  }
  const items = allItems().slice(0, TIMELINE_LIMIT);
  if (!items.length) {
    return state.refreshing || !state.lastRefresh
      ? '<div class="loading"><div class="spinner"></div></div>'
      : `<div class="empty"><h2>Nothing here yet</h2>Pull down or tap refresh to check your feeds.</div>`;
  }
  return `${installBanner()}<ul class="list">${items.map(i => rowHtml(i)).join('')}</ul>`;
}

function viewFeed(id) {
  const feed = feedById(id);
  if (!feed) return `<div class="empty"><h2>Feed not found</h2><a class="btn" href="#/feeds">Back to feeds</a></div>`;
  const items = state.items.get(id) || [];
  const err = state.errors[id];
  return `<div class="title-row"><a class="icon-btn" href="#/feeds" aria-label="Back">${icon('back')}</a><h1 class="large-title">${esc(feed.title)}</h1></div>
    ${err ? `<div class="banner"><div><b>Couldn’t update:</b> ${esc(err)}</div></div>` : ''}
    ${items.length ? `<ul class="list">${items.map(i => rowHtml(i)).join('')}</ul>`
      : state.refreshing ? '<div class="loading"><div class="spinner"></div></div>' : '<div class="hint">No articles yet.</div>'}`;
}

function viewSaved() {
  const list = [...state.saved].sort((a, b) => b.savedAt - a.savedAt);
  return `<h1 class="large-title">Reading List</h1>
    ${list.length ? `<ul class="list">${list.map(i => rowHtml(i, { action: 'remove' })).join('')}</ul>`
      : `<div class="empty" style="padding-top:12vh"><h2>Nothing saved</h2>Swipe left on any article, or tap the bookmark while reading, to save it here. Saved articles are kept for offline reading.</div>`}`;
}

function viewSearch() {
  return `<h1 class="large-title">Search</h1>
    <label class="search-bar">${icon('search')}<input id="q" type="search" placeholder="Search articles" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" value="${esc(state.query)}"></label>
    <ul class="list" id="results"></ul>`;
}

function runSearch() {
  const box = $('#results');
  if (!box) return;
  const q = state.query.trim().toLowerCase();
  if (!q) { box.innerHTML = `<li class="hint">Search the headlines and summaries of articles you’ve downloaded and saved.</li>`; return; }
  const terms = q.split(/\s+/);
  const seen = new Set();
  const pool = [...state.saved, ...allItems()].filter(i => !seen.has(i.id) && seen.add(i.id));
  const hits = pool.filter(i => {
    const feed = feedById(i.feedId);
    const hay = (i.title + ' ' + (feed ? feed.title : '') + ' ' + (i.excerpt || '') + ' ' + (i.author || '')).toLowerCase();
    return terms.every(t => hay.includes(t));
  }).sort((a, b) => b.date - a.date).slice(0, 200);
  box.innerHTML = hits.length ? hits.map(i => rowHtml(i)).join('') : `<li class="hint">No matches for “${esc(state.query)}”.</li>`;
}

function viewFeeds() {
  const rows = state.feeds.map(f => ({ kind: 'feed', name: f.title, f }));
  rows.push({ kind: 'saved', name: 'Reading List' });
  rows.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const html = rows.map(r => {
    if (r.kind === 'saved') {
      return `<li><a class="cell" href="#/saved"><span class="cell-icon">${icon('books')}</span>
        <span class="cell-label"><span class="name">Reading List</span>${icon('chev', 'chev')}</span></a></li>`;
    }
    const f = r.f, err = state.errors[f.id];
    return `<li class="swipe">
      <div class="swipe-actions">
        <button class="act-edit" data-action="edit" data-id="${esc(f.id)}">${icon('pencil')}Edit</button>
        <button class="act-delete" data-action="delete" data-id="${esc(f.id)}">${icon('trash')}Delete</button>
      </div>
      <a class="swipe-content cell" href="#/feed/${encodeURIComponent(f.id)}"><span class="cell-icon">${icon('newspaper')}</span>
        <span class="cell-label"><span class="name">${esc(f.title)}</span>${err ? '<span class="err">Not updating</span>' : ''}${icon('chev', 'chev')}</span></a>
    </li>`;
  }).join('');
  return `<h1 class="large-title">Feeds</h1><ul class="group">${html}</ul>
    <p class="footnote">${state.feeds.length ? 'Swipe left on a subscription to edit or delete.' : 'Tap + to add your first feed.'}</p>`;
}

/* ================= routing ================= */
function parseHash() {
  const h = location.hash.replace(/^#/, '') || '/';
  return { h, parts: h.split('/').filter(Boolean) };
}

function route() {
  const { h, parts } = parseHash();
  if (parts[0] === 'read') {
    if (!state.base) renderBase('/');
    openReader(decodeURIComponent(parts[1] || ''));
    return;
  }
  closeReader();
  if (h !== state.base) renderBase(h);
  else if (state.dirty) rerender();
}

let navDepth = 0;
function go(hash) { navDepth++; location.hash = hash; }

function renderBase(h, keepScroll = false) {
  const parts = h.split('/').filter(Boolean);
  const scroll = window.scrollY;
  let html, navKey = '/', ctx = [];
  switch (parts[0]) {
    case 'feed': html = viewFeed(decodeURIComponent(parts[1] || '')); navKey = '/feeds'; ctx = ['refresh']; break;
    case 'saved': html = viewSaved(); navKey = '/saved'; break;
    case 'search': html = viewSearch(); navKey = '/search'; break;
    case 'feeds': html = viewFeeds(); navKey = '/feeds'; ctx = ['settings', 'add']; break;
    default: html = viewTimeline(); ctx = state.feeds.length ? ['refresh'] : ['add'];
  }
  state.base = h;
  state.dirty = false;
  $('#view').innerHTML = html;
  renderNav(navKey);
  renderCtx(ctx);
  if (parts[0] === 'search') {
    runSearch();
    const q = $('#q');
    q.addEventListener('input', () => { state.query = q.value; runSearch(); });
    if (!keepScroll && !state.query) setTimeout(() => q.focus(), 50);
  }
  window.scrollTo(0, keepScroll ? scroll : 0);
}

function rerender() {
  if (!$('#reader').hidden) { state.dirty = true; return; }
  if (state.base != null) renderBase(state.base, true);
}

function renderNav(active) {
  const items = [['/', 'leaf', 'Timeline'], ['/search', 'search', 'Search'], ['/saved', 'books', 'Reading List'], ['/feeds', 'lines', 'Feeds']];
  $('#nav').innerHTML = items.map(([href, ic, label]) =>
    `<a href="#${href}" class="${href === active ? 'active' : ''}" aria-label="${label}"${href === active ? ' aria-current="page"' : ''}>${icon(ic)}</a>`).join('');
}

function renderCtx(actions) {
  const el = $('#ctx');
  const defs = { refresh: ['refresh', 'Refresh'], settings: ['gear', 'Settings'], add: ['plus', 'Add feed'] };
  if (!actions.length) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = actions.map(a => `<button data-action="${a}" aria-label="${defs[a][1]}" class="${a === 'refresh' && state.refreshing ? 'spin' : ''}">${icon(defs[a][0])}</button>`).join('');
}

/* ================= reader ================= */
let readerToken = 0;
const readable = new Map();

function applyReaderPrefs() {
  const r = document.documentElement.style;
  r.setProperty('--reader-size', state.settings.fontSize + 'px');
  r.setProperty('--reader-font', state.settings.serif
    ? '"New York", ui-serif, "Iowan Old Style", Georgia, serif'
    : '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif');
}

function openReader(id) {
  const el = $('#reader');
  const item = state.byId.get(id);
  const token = ++readerToken;
  el.hidden = false;
  document.body.classList.add('locked');
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('open')));
  el.scrollTop = 0;
  if (!item) {
    el.innerHTML = readerBar(null) + `<div class="article"><div class="empty"><h2>Article not found</h2>It may have dropped out of the feed.</div></div>`;
    return;
  }
  markRead(id);
  const feed = feedById(item.feedId);
  const isVideo = /youtube\.com|youtu\.be/.test(item.link);
  const metaBits = [item.author, fmtLong(item.date)].filter(Boolean).map(esc).join(' · ');
  el.innerHTML = readerBar(item) + `<article class="article">
      <div class="r-src">${esc(feed ? feed.title : item.feedTitle || '')}</div>
      <h1 class="r-title">${esc(item.title)}</h1>
      <div class="r-meta" id="r-meta">${metaBits}</div>
      ${isVideo && item.image ? `<a class="video-hero" href="${esc(item.link)}" target="_blank" rel="noopener"><img src="${esc(item.image)}" alt=""></a>` : ''}
      ${item.audio ? `<audio controls preload="none" src="${esc(item.audio)}"></audio>` : ''}
      <div class="r-body" id="r-body"><div class="loading"><div class="spinner"></div></div></div>
      <div id="r-note"></div>
      ${item.link ? `<div class="r-open"><a class="btn secondary" href="${esc(item.link)}" target="_blank" rel="noopener">${icon('safari')}Open in Safari</a></div>` : ''}
    </article>`;

  getReadable(item).then(res => {
    if (token !== readerToken) return;
    const body = $('#r-body');
    body.innerHTML = '';
    body.appendChild(cleanHtml(res.html || '<p></p>', res.base || item.link, item, isVideo));
    if (!body.textContent.trim() && !body.querySelector('img')) body.innerHTML = '<p style="color:var(--muted)">This article has no text in its feed.</p>';
    if (res.byline && !item.author) {
      const meta = $('#r-meta');
      meta.innerHTML = [esc(res.byline), esc(fmtLong(item.date))].filter(Boolean).join(' · ');
    }
    if (res.partial && item.link) {
      $('#r-note').innerHTML = `<div class="r-note">This is the summary from the feed. The full article couldn’t be loaded here — tap <b>Open in Safari</b> to read it there.</div>`;
    }
  });
}

function readerBar(item) {
  const saved = item && isSaved(item.id);
  return `<header class="reader-bar">
    <button class="round" data-action="back" aria-label="Back">${icon('back')}</button>
    ${item ? `<div class="reader-actions">
      <button data-action="font" aria-label="Text size">${icon('textsize')}</button>
      <button data-action="${saved ? 'unsave' : 'save'}" data-id="${esc(item.id)}" class="${saved ? 'on' : ''}" aria-label="${saved ? 'Remove from Reading List' : 'Save to Reading List'}">${icon(saved ? 'bookmarkFill' : 'bookmark')}</button>
      <button data-action="share" data-id="${esc(item.id)}" aria-label="Share">${icon('share')}</button>
      ${item.link ? `<button data-action="safari" data-id="${esc(item.id)}" aria-label="Open in Safari">${icon('safari')}</button>` : ''}
    </div>` : ''}
  </header>`;
}

function closeReader() {
  const el = $('#reader');
  if (el.hidden) return;
  readerToken++;
  el.classList.remove('open');
  document.body.classList.remove('locked');
  setTimeout(() => { if (!el.classList.contains('open')) { el.hidden = true; el.innerHTML = ''; } }, 320);
  if (state.dirty) rerender();
}

async function getReadable(item) {
  if (readable.has(item.id)) return readable.get(item.id);
  const stored = await idb.get('article:' + item.id);
  if (stored) { readable.set(item.id, stored); return stored; }

  const feedText = plain(item.html);
  const isVideo = /youtube\.com|youtu\.be/.test(item.link);
  let res = null;
  if (isVideo || !item.link || feedText.length > 2500) {
    res = { html: item.html, base: item.link };
  } else {
    try {
      const r = await proxyFetch(item.link, 25000);
      const doc = new DOMParser().parseFromString(r.text, 'text/html');
      const baseEl = doc.createElement('base');
      baseEl.href = r.finalUrl;
      doc.head.prepend(baseEl);
      const art = new Readability(doc, { charThreshold: 300 }).parse();
      const len = art && art.textContent ? art.textContent.trim().length : 0;
      if (art && len > Math.max(400, feedText.length * 0.8)) {
        res = { html: art.content, byline: art.byline || '', base: r.finalUrl };
      }
    } catch (e) {
      console.warn('Reader extraction failed:', e.message);
    }
    if (!res) res = { html: item.html, base: item.link, partial: true };
  }
  if (!res.partial) readable.set(item.id, res);
  if (isSaved(item.id) && !res.partial) idb.set('article:' + item.id, res);
  return res;
}

function cleanHtml(html, base, item, isVideo) {
  const frag = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'select', 'textarea', 'iframe', 'object', 'embed', 'svg', 'math', 'script', 'noscript', 'link', 'meta'],
    FORBID_ATTR: ['style', 'class', 'id', 'width', 'height', 'align', 'bgcolor', 'color', 'face', 'size', 'autoplay', 'onerror', 'onload'],
  });
  frag.querySelectorAll('a[href]').forEach(a => {
    const href = abs(a.getAttribute('href'), base);
    if (!href || !/^https?:|^mailto:/i.test(href)) { a.removeAttribute('href'); return; }
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
  });
  frag.querySelectorAll('img').forEach(img => {
    let src = img.getAttribute('src') || '';
    const lazy = img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-original');
    if ((!src || src.startsWith('data:')) && lazy) src = lazy;
    src = httpsImg(abs(src, base));
    const isPixel = img.getAttribute('width') === '1' || /feedburner|pixel\.|\/pixel|tracking/i.test(src);
    if (!src || isPixel) { img.remove(); return; }
    img.src = src;
    const ss = img.getAttribute('srcset');
    if (ss && !/https?:/.test(ss)) img.removeAttribute('srcset');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
  });
  frag.querySelectorAll('video, audio').forEach(m => { m.controls = true; m.preload = 'none'; });
  // Drop a heading that repeats the article title, and the video thumbnail we already show.
  const firstHead = frag.querySelector('h1, h2');
  if (firstHead && plain(firstHead.textContent).toLowerCase() === item.title.toLowerCase()) firstHead.remove();
  if (isVideo) frag.querySelectorAll('img').forEach(i => { if (i.src === item.image) i.remove(); });
  return frag;
}

function readerBack() {
  if (navDepth > 0) { navDepth--; history.back(); }
  else location.hash = state.base ? '#' + state.base : '#/';
}

function toggleFontPop() {
  const existing = $('.font-pop');
  if (existing) { existing.remove(); return; }
  const s = state.settings;
  const pop = document.createElement('div');
  pop.className = 'font-pop';
  pop.innerHTML = `<div class="row2"><button data-action="font-smaller" aria-label="Smaller text" style="font-size:14px">A</button><button data-action="font-bigger" aria-label="Larger text" style="font-size:20px">A</button></div>
    <div class="row2"><button data-action="font-sans" class="${s.serif ? '' : 'on'}">Sans</button><button data-action="font-serif" class="${s.serif ? 'on' : ''}" style="font-family:ui-serif,Georgia,serif">Serif</button></div>`;
  $('.reader-bar').appendChild(pop);
}

function setFont(change) {
  const s = state.settings;
  if (change === 'smaller') s.fontSize = Math.max(14, s.fontSize - 1);
  if (change === 'bigger') s.fontSize = Math.min(30, s.fontSize + 1);
  if (change === 'sans') s.serif = false;
  if (change === 'serif') s.serif = true;
  saveSettings();
  applyReaderPrefs();
  const pop = $('.font-pop');
  if (pop) {
    pop.querySelector('[data-action="font-sans"]').classList.toggle('on', !s.serif);
    pop.querySelector('[data-action="font-serif"]').classList.toggle('on', s.serif);
  }
  const lbl = $('#font-size-label');
  if (lbl) lbl.textContent = s.fontSize;
}

/* ================= saving ================= */
function saveItem(id) {
  const it = state.byId.get(id);
  if (!it || isSaved(id)) return;
  const feed = feedById(it.feedId);
  state.saved.push({ ...it, feedTitle: feed ? feed.title : it.feedTitle || '', savedAt: Date.now() });
  saveSaved();
  rebuildIndex();
  // Keep a copy of the readable article for offline reading.
  getReadable(it).then(res => { if (!res.partial) idb.set('article:' + id, res); }).catch(() => {});
  toast('Saved to Reading List');
  updateSaveButtons(id);
}
function unsaveItem(id) {
  const it = state.saved.find(s => s.id === id);
  if (!it) return;
  state.saved = state.saved.filter(s => s.id !== id);
  saveSaved();
  idb.del('article:' + id);
  rebuildIndex();
  if (!state.byId.has(id)) state.byId.set(id, it); // keep it openable this session
  updateSaveButtons(id);
  if (state.base === '/saved') {
    toast('Removed from Reading List', 'Undo', () => {
      state.saved.push(it); saveSaved(); rebuildIndex(); rerender();
    });
  }
}
function updateSaveButtons(id) {
  closeSwipe();
  if (!$('#reader').hidden) {
    const it = state.byId.get(id);
    const bar = $('.reader-bar');
    if (bar && it) bar.outerHTML = readerBar(it);
    state.dirty = true;
  } else {
    rerender();
  }
}

async function shareItem(id) {
  const it = state.byId.get(id);
  if (!it) return;
  if (navigator.share) {
    try { await navigator.share({ title: it.title, url: it.link }); } catch {}
  } else if (navigator.clipboard) {
    await navigator.clipboard.writeText(it.link);
    toast('Link copied');
  }
}

function openExternal(url) {
  if (!url) return;
  const a = document.createElement('a');
  a.href = url; a.target = '_blank'; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}

/* ================= sheets ================= */
let sheetClose = null;
function openSheet(html, onMount) {
  const sheet = $('#sheet'), bd = $('#backdrop');
  sheet.innerHTML = html;
  sheet.hidden = false; bd.hidden = false;
  document.body.classList.add('locked');
  requestAnimationFrame(() => requestAnimationFrame(() => { sheet.classList.add('open'); bd.classList.add('open'); }));
  sheetClose = null;
  if (onMount) onMount(sheet);
}
function closeSheet() {
  const sheet = $('#sheet'), bd = $('#backdrop');
  if (sheet.hidden) return;
  if (document.activeElement) document.activeElement.blur();
  sheet.classList.remove('open'); bd.classList.remove('open');
  if ($('#reader').hidden) document.body.classList.remove('locked');
  setTimeout(() => { if (!sheet.classList.contains('open')) { sheet.hidden = true; bd.hidden = true; sheet.innerHTML = ''; } }, 330);
  if (sheetClose) sheetClose();
}

function openAddSheet() {
  openSheet(`<div class="sheet-head">
      <button class="chip" data-action="close-sheet">Cancel</button>
      <h2>Add by Link</h2>
      <button class="chip primary" id="add-go" disabled>Add</button>
    </div>
    <form id="add-form" autocomplete="off">
      <div class="field">
        <input id="add-url" type="url" inputmode="url" placeholder="https://…" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go">
        ${navigator.clipboard && navigator.clipboard.readText ? `<button type="button" id="add-paste" aria-label="Paste">${icon('paste')}</button>` : ''}
      </div>
      <div class="form-error" id="add-err"></div>
    </form>
    <div class="section-label">Works with</div>
    <ul class="works">
      <li>${icon('newsOutline')}Blogs and news sites</li>
      <li>${icon('rss')}RSS, Atom and JSON feeds</li>
      <li>${icon('play')}YouTube channels</li>
      <li>${icon('mail')}Substack newsletters</li>
      <li>${icon('mic')}Podcasts</li>
      <li>${icon('bubbles')}Reddit, Bluesky, Mastodon</li>
    </ul>`, sheet => {
    const input = $('#add-url', sheet), btn = $('#add-go', sheet), err = $('#add-err', sheet);
    const sync = () => { btn.disabled = !input.value.trim(); err.textContent = ''; };
    input.addEventListener('input', sync);
    const paste = $('#add-paste', sheet);
    if (paste) paste.addEventListener('click', async () => {
      try { input.value = (await navigator.clipboard.readText()).trim(); sync(); } catch {}
    });
    const submit = async e => {
      if (e) e.preventDefault();
      const val = input.value.trim();
      if (!val || btn.dataset.busy) return;
      btn.dataset.busy = '1'; btn.disabled = true; btn.textContent = 'Finding…'; input.blur();
      try {
        const found = await resolveFeed(val);
        const dup = state.feeds.find(f => f.url === found.url);
        if (dup) throw new Error(`You already follow ${dup.title}.`);
        const feed = { id: hash(found.url + Date.now()), title: found.title, url: found.url, site: found.site || '' };
        state.feeds.push(feed);
        saveFeeds();
        // Use the items we just downloaded.
        const items = found.items.map(raw => makeItem(feed.id, raw)).map(it => (it.date ? it : { ...it, date: Date.now() }))
          .sort((a, b) => b.date - a.date).slice(0, MAX_ITEMS_PER_FEED);
        state.items.set(feed.id, items);
        idb.set('items:' + feed.id, items);
        rebuildIndex();
        closeSheet();
        toast(`Added ${feed.title}`);
        rerender();
      } catch (ex) {
        err.textContent = ex.message || 'Something went wrong.';
        btn.disabled = false;
      } finally {
        delete btn.dataset.busy; btn.textContent = 'Add';
      }
    };
    btn.addEventListener('click', submit);
    $('#add-form', sheet).addEventListener('submit', submit);
    setTimeout(() => input.focus(), 80);
  });
}

function openEditSheet(id) {
  const f = feedById(id);
  if (!f) return;
  openSheet(`<div class="sheet-head">
      <button class="chip" data-action="close-sheet">Cancel</button>
      <h2>Edit Feed</h2>
      <button class="chip primary" id="edit-go">Save</button>
    </div>
    <form id="edit-form" autocomplete="off">
      <div class="field-label">Name</div>
      <div class="field"><input id="edit-name" value="${esc(f.title)}" enterkeyhint="done"></div>
      <div class="field-label">Feed link</div>
      <div class="field"><input id="edit-url" type="url" value="${esc(f.url)}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done"></div>
      <div class="form-error" id="edit-err"></div>
    </form>
    ${f.site ? `<p class="help">Website: ${esc(f.site)}</p>` : ''}
    ${state.errors[id] ? `<p class="help"><b>Last update failed:</b> ${esc(state.errors[id])}</p>` : ''}`, sheet => {
    const go = async e => {
      if (e) e.preventDefault();
      const name = $('#edit-name', sheet).value.trim();
      const url = $('#edit-url', sheet).value.trim();
      const err = $('#edit-err', sheet);
      if (!name || !url) { err.textContent = 'Name and link can’t be empty.'; return; }
      if (url !== f.url) {
        const btn = $('#edit-go', sheet);
        btn.textContent = 'Checking…'; btn.disabled = true;
        const r = await tryFeed(/^https?:/i.test(url) ? url : 'https://' + url);
        btn.textContent = 'Save'; btn.disabled = false;
        if (!r) { err.textContent = 'That link doesn’t return a feed.'; return; }
        f.url = r.url;
      }
      f.title = name;
      saveFeeds();
      closeSheet();
      rerender();
      if (state.errors[id]) refreshAll([f]);
    };
    $('#edit-go', sheet).addEventListener('click', go);
    $('#edit-form', sheet).addEventListener('submit', go);
  });
}

function deleteFeed(id) {
  const idx = state.feeds.findIndex(f => f.id === id);
  if (idx < 0) return;
  const [feed] = state.feeds.splice(idx, 1);
  const items = state.items.get(id);
  state.items.delete(id);
  saveFeeds();
  idb.del('items:' + id);
  rebuildIndex();
  closeSwipe();
  rerender();
  toast(`Deleted ${feed.title}`, 'Undo', () => {
    state.feeds.splice(idx, 0, feed);
    if (items) { state.items.set(id, items); idb.set('items:' + id, items); }
    saveFeeds(); rebuildIndex(); rerender();
  });
}

function openSettings() {
  const s = state.settings;
  openSheet(`<div class="sheet-head">
      <span style="min-width:76px"></span><h2>Settings</h2>
      <button class="chip primary" data-action="close-sheet">Done</button>
    </div>
    <div class="section-label">Reading</div>
    <div class="settings-group">
      <div class="setting"><span>Open articles in</span>
        <span class="seg"><button data-action="open-reader" class="${s.openIn === 'reader' ? 'on' : ''}">Reader</button><button data-action="open-safari" class="${s.openIn === 'safari' ? 'on' : ''}">Safari</button></span></div>
      <div class="setting"><span>Text size</span>
        <span class="stepper"><button data-action="font-smaller" aria-label="Smaller">−</button><span id="font-size-label">${s.fontSize}</span><button data-action="font-bigger" aria-label="Larger">+</button></span></div>
      <div class="setting"><span>Font</span>
        <span class="seg"><button data-action="font-sans" class="${s.serif ? '' : 'on'}">Sans</button><button data-action="font-serif" class="${s.serif ? 'on' : ''}">Serif</button></span></div>
    </div>
    <p class="help">Every article has an <b>Open in Safari</b> button. To have Safari open a site in its own Reader every time: open an article from that site in Safari, tap the <b>page menu</b> (the icon at the left of the address bar), choose <b>Website Settings</b>, and turn on <b>Use Reader Automatically</b>.</p>

    <div class="section-label">Subscriptions</div>
    <div class="settings-group">
      <button class="setting" data-action="import">Import OPML…</button>
      <button class="setting" data-action="export">Export OPML</button>
      <button class="setting" data-action="refresh-all">Refresh all feeds</button>
      <button class="setting" data-action="clear-cache" style="color:var(--red)">Clear downloaded articles</button>
    </div>
    <p class="help">Your feeds and Reading List are stored only on this iPhone, inside this app. Export OPML now and then as a backup — it also moves your feeds to another app or device.</p>
    <p class="help" style="text-align:center;margin-top:24px">Feeds ${APP_VERSION} · ${state.feeds.length} subscription${state.feeds.length === 1 ? '' : 's'}</p>`);
}

/* ================= OPML ================= */
function xmlEsc(s) { return esc(s); }
async function exportOpml() {
  const body = state.feeds.map(f =>
    `    <outline type="rss" text="${xmlEsc(f.title)}" title="${xmlEsc(f.title)}" xmlUrl="${xmlEsc(f.url)}"${f.site ? ` htmlUrl="${xmlEsc(f.site)}"` : ''}/>`).join('\n');
  const opml = `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>Feeds subscriptions</title><dateCreated>${new Date().toUTCString()}</dateCreated></head>\n  <body>\n${body}\n  </body>\n</opml>\n`;
  const name = `feeds-${new Date().toISOString().slice(0, 10)}.opml`;
  const file = new File([opml], name, { type: 'text/xml' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function importOpml(file) {
  const text = await file.text();
  const doc = parseXml(text);
  if (!doc) { toast('That file isn’t a valid OPML file.'); return; }
  const added = [];
  for (const o of doc.getElementsByTagName('outline')) {
    const url = (o.getAttribute('xmlUrl') || o.getAttribute('xmlurl') || '').trim();
    if (!/^https?:/i.test(url) || state.feeds.some(f => f.url === url) || added.some(f => f.url === url)) continue;
    added.push({ id: hash(url + Date.now() + added.length), title: (o.getAttribute('title') || o.getAttribute('text') || url).trim(), url, site: o.getAttribute('htmlUrl') || '' });
  }
  if (!added.length) { toast('No new feeds found in that file.'); return; }
  state.feeds.push(...added);
  saveFeeds();
  closeSheet();
  toast(`Imported ${added.length} feed${added.length > 1 ? 's' : ''}`);
  rerender();
  refreshAll(added);
}

async function clearCache() {
  if (!confirm('Delete downloaded articles? Your feeds and Reading List stay.')) return;
  const keys = await idb.keys();
  await Promise.all(keys.filter(k => String(k).startsWith('items:')).map(k => idb.del(k)));
  state.items.clear();
  readable.clear();
  state.lastRefresh = 0;
  LS.set('lastRefresh', 0);
  rebuildIndex();
  closeSheet();
  rerender();
  refreshAll();
}

/* ================= toast ================= */
let toastTimer;
function toast(msg, actionLabel, action) {
  const el = $('#toast');
  clearTimeout(toastTimer);
  el.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button>${esc(actionLabel)}</button>` : ''}`;
  el.hidden = false;
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  if (actionLabel) el.querySelector('button').onclick = () => { el.hidden = true; action(); };
  toastTimer = setTimeout(() => { el.hidden = true; }, actionLabel ? 5000 : 2600);
}

/* ================= swipe to reveal ================= */
let swipe = null, openSwiped = null, suppressClickUntil = 0;
const swipeContent = li => li.querySelector('.swipe-content');
const actionsWidth = li => li.querySelector('.swipe-actions').offsetWidth;
function closeSwipe() {
  if (!openSwiped) return;
  const li = openSwiped, c = swipeContent(li);
  if (c) c.style.transform = '';
  openSwiped = null;
  setTimeout(() => { if (openSwiped !== li) li.classList.remove('opened'); }, 260);
}

document.addEventListener('touchstart', e => {
  const li = e.target.closest('.swipe');
  if (openSwiped && openSwiped !== li && !e.target.closest('.swipe-actions')) closeSwipe();
  if (!li || e.target.closest('.swipe-actions')) { swipe = null; return; }
  const t = e.touches[0];
  swipe = { li, x0: t.clientX, y0: t.clientY, dir: null, x: 0, start: li === openSwiped ? -actionsWidth(li) : 0 };
}, { passive: true });

document.addEventListener('touchmove', e => {
  if (!swipe) return;
  const t = e.touches[0];
  const dx = t.clientX - swipe.x0, dy = t.clientY - swipe.y0;
  if (!swipe.dir) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    swipe.dir = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'h' : 'v';
    if (swipe.dir === 'h') swipe.li.classList.add('dragging');
  }
  if (swipe.dir !== 'h') return;
  e.preventDefault();
  const w = actionsWidth(swipe.li);
  let x = Math.min(0, swipe.start + dx);
  if (x < -w) x = -w + (x + w) / 3;
  swipe.x = x;
  swipeContent(swipe.li).style.transform = `translateX(${x}px)`;
}, { passive: false });

document.addEventListener('touchend', () => {
  if (!swipe) return;
  const s = swipe; swipe = null;
  if (s.dir !== 'h') return;
  suppressClickUntil = Date.now() + 400;
  s.li.classList.remove('dragging');
  const w = actionsWidth(s.li);
  const open = s.x < -w / 2;
  swipeContent(s.li).style.transform = open ? `translateX(${-w}px)` : '';
  if (open) { s.li.classList.add('opened'); openSwiped = s.li; }
  else { openSwiped = null; setTimeout(() => s.li.classList.remove('opened'), 260); }
});

/* ================= pull to refresh ================= */
let ptr = null;
const ptrEl = () => $('#ptr');
function canPull() {
  const b = state.base || '/';
  return $('#reader').hidden && $('#sheet').hidden && (b === '/' || b.startsWith('/feed/')) && state.feeds.length;
}
document.addEventListener('touchstart', e => {
  ptr = (canPull() && window.scrollY <= 0 && !e.target.closest('.pill')) ? { y0: e.touches[0].clientY, x0: e.touches[0].clientX, pull: 0 } : null;
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!ptr || (swipe && swipe.dir === 'h')) return;
  const dy = e.touches[0].clientY - ptr.y0;
  if (dy <= 0 || window.scrollY > 0) { ptr.pull = 0; setPtr(0); return; }
  ptr.pull = Math.min(dy * 0.5, 100);
  setPtr(ptr.pull);
}, { passive: true });
document.addEventListener('touchend', () => {
  if (!ptr) return;
  const p = ptr.pull; ptr = null;
  if (p > 60 && !state.refreshing) {
    const el = ptrEl();
    el.classList.add('go');
    el.style.transform = 'translate(-50%, 16px)';
    el.style.opacity = '1';
    refreshAll().then(stopPtr);
  } else if (!state.refreshing) setPtr(0, true);
});
function setPtr(p, animate) {
  const el = ptrEl();
  el.style.transition = animate ? 'transform .25s, opacity .25s' : 'none';
  el.style.transform = `translate(-50%, ${-60 + p}px) rotate(${p * 4}deg)`;
  el.style.opacity = String(Math.min(1, p / 60));
}
function stopPtr() {
  const el = ptrEl();
  el.classList.remove('go');
  setPtr(0, true);
}

/* ================= clicks ================= */
document.addEventListener('click', e => {
  if (Date.now() < suppressClickUntil && e.target.closest('.swipe-content')) { e.preventDefault(); return; }
  if (openSwiped && e.target.closest('.swipe-content')) { e.preventDefault(); closeSwipe(); return; }
  if (!e.target.closest('.font-pop, [data-action="font"]')) { const p = $('.font-pop'); if (p) p.remove(); }

  const row = e.target.closest('a.row');
  if (row) {
    e.preventDefault();
    const id = row.dataset.id;
    const it = state.byId.get(id);
    if (state.settings.openIn === 'safari' && it && it.link) { markRead(id); openExternal(it.link); }
    else go('#/read/' + encodeURIComponent(id));
    return;
  }
  const navLink = e.target.closest('#nav a, a.icon-btn, .cell');
  if (navLink && navLink.getAttribute('href')) {
    e.preventDefault();
    const href = navLink.getAttribute('href');
    if (location.hash === href || (href === '#/' && !location.hash)) window.scrollTo({ top: 0, behavior: 'smooth' });
    else go(href);
    return;
  }

  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const id = btn.dataset.id;
  switch (btn.dataset.action) {
    case 'refresh': case 'refresh-all': refreshAll(); if (btn.dataset.action === 'refresh-all') closeSheet(); break;
    case 'add': openAddSheet(); break;
    case 'settings': openSettings(); break;
    case 'close-sheet': closeSheet(); break;
    case 'edit': closeSwipe(); openEditSheet(id); break;
    case 'delete': deleteFeed(id); break;
    case 'save': saveItem(id); break;
    case 'unsave': unsaveItem(id); break;
    case 'back': readerBack(); break;
    case 'share': shareItem(id); break;
    case 'safari': { const it = state.byId.get(id); if (it) openExternal(it.link); break; }
    case 'font': toggleFontPop(); break;
    case 'font-smaller': setFont('smaller'); break;
    case 'font-bigger': setFont('bigger'); break;
    case 'font-sans': setFont('sans'); btn.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn)); break;
    case 'font-serif': setFont('serif'); btn.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn)); break;
    case 'open-reader': case 'open-safari':
      state.settings.openIn = btn.dataset.action === 'open-reader' ? 'reader' : 'safari';
      saveSettings();
      btn.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn));
      break;
    case 'import': $('#opml-file').click(); break;
    case 'export': exportOpml(); break;
    case 'clear-cache': clearCache(); break;
    case 'dismiss-install': LS.set('installDismissed', true); btn.closest('.banner').remove(); break;
  }
});

$('#backdrop').addEventListener('click', closeSheet);
$('#opml-file').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0];
  if (f) importOpml(f);
  e.target.value = '';
});
document.addEventListener('error', e => {
  if (e.target.classList && e.target.classList.contains('thumb')) e.target.remove();
}, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!$('#sheet').hidden) closeSheet(); else if (!$('#reader').hidden) readerBack(); }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') maybeRefresh(); });
window.addEventListener('online', () => maybeRefresh());

/* ================= start ================= */
async function init() {
  applyReaderPrefs();
  await Promise.all(state.feeds.map(async f => {
    const items = await idb.get('items:' + f.id);
    if (Array.isArray(items)) state.items.set(f.id, items);
  }));
  rebuildIndex();
  window.addEventListener('hashchange', route);
  route();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  maybeRefresh(5 * 60 * 1000);
}
init();
