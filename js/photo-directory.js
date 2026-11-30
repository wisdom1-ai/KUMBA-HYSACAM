/* HYSACAM Dustbin Directory: photos and landmarks.
   Visitors: photo thumbnails on cards, a photo gallery and a "How to find it" note in the details sheet.
   Administrators: an "Add photos" sheet (add and remove up to 5 photos, edit the landmark note).
   Needs the database setup in bin-photos.sql. Until that is run, the page looks exactly as before.
   Security note: showing the admin buttons only to admins is a convenience. The real protection is
   the Row Level Security in bin-photos.sql, which blocks anyone else from uploading or editing. */
(function () {
  'use strict';
  var BASE = 'https://edylcpvigtmyuehjeibe.supabase.co';
  var API = BASE + '/rest/v1/';
  var KEY = 'sb_publishable_M2JBYBmf8mLJbUS88et3Ww_K3spt6Bh';          /* the same public key directory.js uses */
  var FILES = BASE + '/storage/v1/object/public/bin-photos/';
  var BUCKET = 'bin-photos', MAX = 5;

  var $ = function (id) { return document.getElementById(id); };
  var listEl = $('dp-list'), dlg = $('dp-dialog'), acts = $('dp-dactions');
  if (!listEl || !dlg || !acts) return;

  var photos = {}, notes = {}, isAdmin = false, client = null, user = null, sheet = null, cur = null;

  function svg(p, s, w) { return '<svg viewBox="0 0 24 24" width="' + (s || 14) + '" height="' + (s || 14) + '" fill="none" stroke="currentColor" stroke-width="' + (w || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; }
  var ICON = {
    cam: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
    cam16: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 16),
    cam22: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 22),
    pin: svg('<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>'),
    x: svg('<path d="M6 6l12 12M18 6 6 18"/>', 14, 2.4),
    x22: svg('<path d="M6 6l12 12M18 6 6 18"/>', 22, 2.2),
    plus: svg('<path d="M12 5v14M5 12h14"/>', 22),
    gal: svg('<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m4 17 5-4 4 3 3-2 4 3"/>', 16),
    lock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', 13)
  };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function el(tag, cls) { var n = document.createElement(tag); if (cls) n.className = cls; return n; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function toast(t) { var n = $('dp-toast'); if (!n) return; n.textContent = t; n.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { n.hidden = true; }, 2600); }

  /* ---------- load photos and notes (public, read only) ---------- */
  function get(path) {
    return fetch(API + path, { headers: { apikey: KEY, Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function load() {
    return Promise.all([
      get('bin_photos?select=id,bin_id,path,position&order=position.asc,created_at.asc&limit=2000'),
      get('bin_info?select=bin_id,landmark&limit=2000').catch(function () { return []; })
    ]).then(function (r) {
      photos = {}; notes = {};
      r[0].forEach(function (p) { (photos[String(p.bin_id)] = photos[String(p.bin_id)] || []).push({ id: p.id, path: p.path, url: FILES + encodeURI(p.path) }); });
      r[1].forEach(function (n) { if (n.landmark) notes[String(n.bin_id)] = n.landmark; });
    }).catch(function () { photos = {}; notes = {}; });   /* tables not created yet: the page stays as it was */
  }

  /* ---------- cards ---------- */
  function decorateCards() {
    listEl.querySelectorAll('.dp-card').forEach(function (c) {
      var btn = c.querySelector('[data-open]'); if (!btn) return;
      var id = btn.getAttribute('data-open'), ps = photos[id] || [], lm = notes[id];
      var ico = c.querySelector('.dp-ico');
      if (ico && ps.length) {
        var t = el('div', 'ph-thumb'); t.setAttribute('role', 'img'); t.setAttribute('aria-label', 'Photo of this dustbin');
        t.innerHTML = '<img src="' + esc(ps[0].url) + '" alt="" loading="lazy"><span class="ph-count">' + ICON.cam + ps.length + '</span>';
        ico.replaceWith(t);
      } else if (ico && isAdmin) {
        var a = el('button', 'ph-empty'); a.type = 'button'; a.setAttribute('data-addph', id);
        a.innerHTML = ICON.cam22 + '<span>Add photo</span>'; ico.replaceWith(a);
      }
      if (lm && !c.querySelector('.ph-lm')) {
        var meta = c.querySelector('.dp-meta');
        if (meta) { var p = el('p', 'ph-lm'); p.innerHTML = ICON.pin + '<span>' + esc(lm) + '</span>'; meta.insertAdjacentElement('afterend', p); }
      }
    });
    var any = Object.keys(photos).length;
    if (any && !$('ph-tip')) {
      var bar = document.querySelector('.dp-bar'), tip = el('div', 'ph-tip'); tip.id = 'ph-tip';
      tip.innerHTML = ICON.cam16 + '<span>Photos and landmarks from HYSACAM help you spot each bin</span>';
      if (bar) bar.parentNode.insertBefore(tip, bar);
    }
  }

  /* ---------- details sheet ---------- */
  function gallery(ps) {
    var g = el('div', 'ph-gal');
    g.innerHTML = '<div class="ph-track" tabindex="0" aria-label="Photos of this dustbin">' + ps.map(function (p, i) {
      return '<img src="' + esc(p.url) + '" alt="Photo ' + (i + 1) + ' of ' + ps.length + '" loading="' + (i ? 'lazy' : 'eager') + '">';
    }).join('') + '</div><span class="ph-pos">1 / ' + ps.length + '</span>' +
      (ps.length > 1 ? '<div class="ph-thumbs">' + ps.map(function (p, i) {
        return '<button type="button" data-ph-go="' + i + '" aria-label="Show photo ' + (i + 1) + '"' + (i ? '' : ' aria-current="true"') + '><img src="' + esc(p.url) + '" alt=""></button>';
      }).join('') + '</div>' : '');
    var tr = g.querySelector('.ph-track'), pos = g.querySelector('.ph-pos');
    tr.addEventListener('scroll', function () {
      var i = Math.round(tr.scrollLeft / (tr.clientWidth || 1));
      pos.textContent = (i + 1) + ' / ' + ps.length;
      g.querySelectorAll('[data-ph-go]').forEach(function (b, k) { if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    });
    g.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ph-go]');
      if (b) tr.scrollTo({ left: tr.clientWidth * (+b.getAttribute('data-ph-go')), behavior: 'smooth' });
    });
    return g;
  }
  function decorateDialog() {
    var sh = acts.querySelector('[data-share]'); if (!sh) return;
    var id = sh.getAttribute('data-share'), ps = photos[id] || [], lm = notes[id];
    dlg.querySelectorAll('.ph-gal,.ph-how').forEach(function (n) { n.remove(); });
    if (ps.length) dlg.insertBefore(gallery(ps), $('dp-dhead'));
    if (lm) {
      var how = el('div', 'ph-how');
      how.innerHTML = '<p class="ph-how-h">HOW TO FIND IT</p><p class="ph-how-t">' + ICON.pin + '<span>' + esc(lm) + '</span></p>';
      dlg.insertBefore(how, $('dp-dstats'));
    }
    if (isAdmin && !acts.querySelector('[data-addph]')) acts.insertAdjacentHTML('beforeend', '<button type="button" class="dp-btn wide" data-addph="' + esc(id) + '">' + ICON.cam16 + 'Add photos</button>');
  }

  /* ---------- admin: who am I ---------- */
  function pickClient() {
    try { return (typeof supabaseClient !== 'undefined' && supabaseClient) || window.supabaseClient || null; } catch (e) { return window.supabaseClient || null; }
  }
  function loadScript(src) {
    return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  }
  async function whoAmI() {
    if (!document.documentElement.classList.contains('auth-yes')) return;       /* visitors never load the sign-in library */
    try {
      if (!pickClient()) { await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'); await loadScript('js/supabase.js?v=64119a7a'); }
      for (var i = 0; i < 60 && !pickClient(); i++) await sleep(100);
      client = pickClient(); if (!client) return;
      var s = await client.auth.getSession(); user = s.data && s.data.session ? s.data.session.user : null; if (!user) return;
      var role = (user.app_metadata && user.app_metadata.role) || '';
      try { var r = await client.from('profiles').select('role').eq('id', user.id).maybeSingle(); if (r.data && r.data.role) role = r.data.role; } catch (e) {}
      isAdmin = String(role).toLowerCase() === 'admin';
      if (isAdmin) { decorateCards(); decorateDialog(); }
    } catch (e) { /* stay as a normal visitor */ }
  }

  /* ---------- admin: add photos sheet ---------- */
  function binName(id) {
    var b = listEl.querySelector('[data-open="' + id + '"]'), h = b && b.closest('.dp-card') && b.closest('.dp-card').querySelector('h3');
    return h ? h.textContent : ($('dp-dtitle') ? $('dp-dtitle').textContent : '');
  }
  function openAdmin(id) {
    if (!isAdmin) return;
    cur = { id: id, existing: (photos[id] || []).slice(), staged: [], removed: [], note: notes[id] || '' };
    if (!sheet) {
      sheet = el('dialog', 'ph-admin'); sheet.setAttribute('aria-label', 'Add photos');
      (document.querySelector('.dp') || document.body).appendChild(sheet);
      sheet.addEventListener('click', onSheetClick);
      sheet.addEventListener('change', onFiles);
      sheet.addEventListener('input', function (e) { if (e.target.id === 'ph-note') $('ph-len').textContent = e.target.value.length + ' / 160'; });
    }
    sheet.innerHTML = '<div class="ph-head"><button type="button" class="ph-close" data-close aria-label="Close">' + ICON.x22 + '</button><h2>Add photos</h2><span class="ph-chip">' + ICON.lock + 'Admin</span></div>' +
      '<div class="ph-body"><p class="ph-sub">' + esc(binName(id)) + '</p><div class="ph-grid" id="ph-grid"></div><p class="ph-hint" id="ph-count"></p>' +
      '<div class="ph-two"><button type="button" class="dp-btn" data-cam>' + ICON.cam16 + 'Take photo</button><button type="button" class="dp-btn" data-gal>' + ICON.gal + 'From gallery</button></div>' +
      '<label class="ph-field">How to find it<textarea id="ph-note" maxlength="160"></textarea></label>' +
      '<div class="ph-row"><span>Describe a landmark so people can spot the bin</span><span id="ph-len"></span></div>' +
      '<p class="ph-msg" id="ph-msg" role="status" aria-live="polite"></p>' +
      '<button type="button" class="dp-btn solid ph-save" data-save>Save photos and note</button>' +
      '<p class="ph-lock">' + ICON.lock + 'Only administrators can see this screen</p></div>' +
      '<input id="ph-file" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden><input id="ph-cam" type="file" accept="image/*" capture="environment" hidden>';
    $('ph-note').value = cur.note; $('ph-len').textContent = cur.note.length + ' / 160';
    grid();
    if (sheet.showModal) sheet.showModal(); else sheet.setAttribute('open', '');
  }
  function tile(url, key, cover) {
    return '<div class="ph-tile"><img src="' + esc(url) + '" alt="">' + (cover ? '<span class="ph-cover">Cover</span>' : '') +
      '<button type="button" class="ph-x" data-rm="' + key + '" aria-label="Remove photo"><span>' + ICON.x + '</span></button></div>';
  }
  function grid() {
    var n = cur.existing.length + cur.staged.length;
    $('ph-grid').innerHTML =
      cur.existing.map(function (p, i) { return tile(p.url, 'e' + i, i === 0); }).join('') +
      cur.staged.map(function (p, i) { return tile(p.url, 's' + i, !cur.existing.length && i === 0); }).join('') +
      (n < MAX ? '<button type="button" class="ph-addtile" data-gal aria-label="Add another photo">' + ICON.plus + 'Add</button>' : '');
    $('ph-count').textContent = n + ' of ' + MAX + ' photos · JPG, PNG or WEBP, resized automatically';
  }
  function say(t, bad) { var m = $('ph-msg'); if (m) { m.textContent = t || ''; m.style.color = bad ? 'var(--fl)' : 'var(--brand)'; } }
  function onSheetClick(e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-close')) { sheet.close ? sheet.close() : sheet.removeAttribute('open'); }
    else if (b.hasAttribute('data-gal')) $('ph-file').click();
    else if (b.hasAttribute('data-cam')) $('ph-cam').click();
    else if (b.hasAttribute('data-save')) save(b);
    else if (b.hasAttribute('data-rm')) {
      var k = b.getAttribute('data-rm'), i = +k.slice(1);
      if (k[0] === 'e') cur.removed.push(cur.existing.splice(i, 1)[0]); else URL.revokeObjectURL(cur.staged.splice(i, 1)[0].url);
      grid();
    }
  }
  function shrink(f) {
    return new Promise(function (res, rej) {
      var img = new Image();
      img.onload = function () {
        var s = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        c.toBlob(function (b) { b ? res(b) : rej(new Error('Could not prepare that picture')); }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { rej(new Error('Could not read that picture')); };
      img.src = URL.createObjectURL(f);
    });
  }
  async function onFiles(e) {
    if (e.target.id !== 'ph-file' && e.target.id !== 'ph-cam') return;
    var files = Array.prototype.slice.call(e.target.files || []); e.target.value = '';
    for (var i = 0; i < files.length; i++) {
      if (cur.existing.length + cur.staged.length >= MAX) { say('You can add up to ' + MAX + ' photos', true); break; }
      var f = files[i];
      if (['image/jpeg', 'image/png', 'image/webp'].indexOf(f.type) < 0) { say('Choose a JPG, PNG or WEBP image', true); continue; }
      if (f.size > 15 * 1024 * 1024) { say('That picture is too large. Choose one under 15 MB', true); continue; }
      try { var blob = await shrink(f); cur.staged.push({ blob: blob, url: URL.createObjectURL(blob) }); say(''); } catch (err) { say(err.message, true); }
    }
    grid();
  }
  function friendly(e) {
    var m = String((e && e.message) || '');
    if (/row-level security|not authorized|permission|jwt|401|403/i.test(m)) return 'You do not have permission to change photos';
    if (/does not exist|schema cache|could not find the table|bucket not found|404/i.test(m)) return 'Photo storage is not set up yet. Ask the developer to run the photo setup';
    return m || 'Could not save. Please try again';
  }
  async function save(btn) {
    var note = $('ph-note').value.trim(), label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Saving…'; say('Saving…');
    try {
      for (var i = 0; i < cur.removed.length; i++) {
        var d = await client.from('bin_photos').delete().eq('id', cur.removed[i].id); if (d.error) throw d.error;
        client.storage.from(BUCKET).remove([cur.removed[i].path]).then(function () {}, function () {});
      }
      var pos = 0; cur.existing.forEach(function (p, k) { pos = Math.max(pos, k + 1); });
      for (var j = 0; j < cur.staged.length; j++) {
        var path = cur.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
        var up = await client.storage.from(BUCKET).upload(path, cur.staged[j].blob, { contentType: 'image/jpeg', cacheControl: '3600' }); if (up.error) throw up.error;
        var ins = await client.from('bin_photos').insert({ bin_id: cur.id, path: path, position: pos++, created_by: user.id }); if (ins.error) throw ins.error;
      }
      if (note !== cur.note) {
        var nu = await client.from('bin_info').upsert({ bin_id: cur.id, landmark: note || null, updated_by: user.id, updated_at: new Date().toISOString() }, { onConflict: 'bin_id' }); if (nu.error) throw nu.error;
      }
      await load();
      var rb = $('dp-refresh'); if (rb) rb.click();            /* redraws the list with the new photos */
      decorateDialog();
      if (sheet.close) sheet.close(); else sheet.removeAttribute('open');
      toast('Photos saved');
    } catch (err) {
      console.error('Photo save failed:', err);
      say(friendly(err), true);
    } finally { btn.disabled = false; btn.textContent = label; }
  }

  /* ---------- start ---------- */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-addph]');
    if (a) openAdmin(a.getAttribute('data-addph'));
  });
  var lObs = new MutationObserver(function () { decorateCards(); lObs.takeRecords(); });
  lObs.observe(listEl, { childList: true });
  var dObs = new MutationObserver(function () { decorateDialog(); dObs.takeRecords(); });
  dObs.observe(acts, { childList: true });
  load().then(function () { decorateCards(); decorateDialog(); });
  whoAmI();
})();
