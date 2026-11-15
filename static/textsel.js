/* Shares a text selection with the other people in the room.

   A selection is sent as a list of ranges. Each end of a range is a path of
   child indexes from a stable root (#lesson on the lessons page, #note on the
   trainer) plus a character offset inside a text node. The receiver rebuilds a
   DOM Range and paints its client rectangles in an overlay above the page, so
   the page's own HTML is never rewritten: selections survive scrolling, window
   resizes and a remote re-render, and text that is not shared cannot be broken
   by a stale selection of another version of the page.

   The caller owns the socket:
     const sharing = createSelectionSharing({
       root: $('lesson'),
       page: () => ({lesson: currentId(), lang}),   // selections only match the same page
       send: m => send(m),                          // m already has type: 'selection'
     });
   and passes incoming messages to receive(), leave messages to remove(), and
   clears everything when the socket drops. */

const MAX_RANGES = 3;   // Ctrl+click can select several blocks; enough for a room
const MAX_RECTS = 240;  // a selection over a big table: stop before the DOM suffers
const DEBOUNCE = 60;

const STYLE = `
.tsel-layer{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:18}
.tsel-box{position:absolute;border-radius:2px}
.tsel-tag{position:absolute;left:0;bottom:100%;padding:0 5px;border-radius:3px 3px 3px 0;
  color:#fff;font:600 10px/1.5 system-ui,sans-serif;white-space:nowrap}
@media print{.tsel-layer{display:none}}
`;

function rgba(hex, a) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return `rgba(31,122,77,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

function samePage(a, b) {
  if (!a || !b) return false;
  return String(a.lesson) === String(b.lesson) && a.lang === b.lang
    && String(a.task == null ? '' : a.task) === String(b.task == null ? '' : b.task);
}

export function createSelectionSharing({ root, page, send }) {
  if (!root) return { receive() {}, remove() {}, clear() {}, sync() {}, draw() {} };

  const peers = new Map();  // cid -> {name, color, page, ranges}
  let layer = null;
  let queued = false;
  let lastSent = '';
  let timer = null;

  function ensureLayer() {
    if (layer) return layer;
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);
    layer = document.createElement('div');
    layer.className = 'tsel-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
    return layer;
  }

  /* ---------- local selection -> {path, offset} ---------- */
  function pathOf(node) {
    const path = [];
    let n = node;
    while (n && n !== root) {
      const parent = n.parentNode;
      if (!parent) return null;
      path.unshift([...parent.childNodes].indexOf(n));
      n = parent;
    }
    return n === root ? path : null;
  }

  function endOf(node, offset) {
    const p = pathOf(node);
    return p ? { p, o: offset } : null;
  }

  function localRanges() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return [];
    const out = [];
    for (let i = 0; i < sel.rangeCount && out.length < MAX_RANGES; i++) {
      const range = sel.getRangeAt(i);
      if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) continue;
      const a = endOf(range.startContainer, range.startOffset);
      const b = endOf(range.endContainer, range.endOffset);
      if (a && b) out.push({ a, b });
    }
    return out;
  }

  /* ---------- {path, offset} -> DOM Range ---------- */
  function nodeAt(path) {
    let n = root;
    for (const i of path || []) {
      if (!n || !n.childNodes) return null;
      n = n.childNodes[i];
      if (!n) return null;
    }
    return n;
  }

  function domRange(r) {
    try {
      const a = nodeAt(r.a.p), b = nodeAt(r.b.p);
      if (!a || !b) return null;
      const clamp = (node, offset) => Math.max(0, Math.min(offset,
        node.nodeType === Node.TEXT_NODE ? node.data.length : node.childNodes.length));
      const range = document.createRange();
      range.setStart(a, clamp(a, r.a.o));
      range.setEnd(b, clamp(b, r.b.o));
      return range;
    } catch (e) { return null; }
  }

  /* ---------- drawing ---------- */
  function paint() {
    ensureLayer();
    layer.textContent = '';
    const mine = page ? page() : null;
    let drawn = 0;
    peers.forEach(peer => {
      if (!samePage(peer.page, mine)) return;
      if (!peer.ranges || !peer.ranges.length) return;
      let first = true;
      for (const range of peer.ranges) {
        const dom = domRange(range);
        if (!dom) continue;
        for (const rect of dom.getClientRects()) {
          if (drawn >= MAX_RECTS) return;
          if (rect.width <= 0 || rect.height <= 0) continue;
          const box = document.createElement('div');
          box.className = 'tsel-box';
          box.style.left = (rect.left + window.scrollX) + 'px';
          box.style.top = (rect.top + window.scrollY) + 'px';
          box.style.width = rect.width + 'px';
          box.style.height = rect.height + 'px';
          box.style.background = rgba(peer.color, 0.18);
          box.style.boxShadow = `inset 0 0 0 1px ${rgba(peer.color, 0.45)}`;
          if (first) {
            const tag = document.createElement('span');
            tag.className = 'tsel-tag';
            tag.textContent = peer.name || '';
            tag.style.background = peer.color;
            box.appendChild(tag);
            first = false;
          }
          layer.appendChild(box);
          drawn++;
        }
      }
    });
  }

  function draw() {
    if (queued) return;
    queued = true;
    // Not requestAnimationFrame: it is paused in a background tab, so a
    // selection that arrives while the tab is hidden would stay unpainted
    // until the user comes back. A timer still runs (throttled, but runs).
    setTimeout(() => { if (queued) { queued = false; paint(); } }, 0);
  }

  /* ---------- sending ---------- */
  function emit() {
    if (!send) return;
    const msg = { type: 'selection', ranges: localRanges(), page: page ? page() : {} };
    const json = JSON.stringify(msg);
    if (json === lastSent) return;
    lastSent = json;
    send(msg);
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(emit, DEBOUNCE);
  }

  document.addEventListener('selectionchange', schedule);
  // A selection can be made with the mouse or the keyboard; both fire
  // selectionchange. Clicking elsewhere collapses it, and that empty message
  // hides our highlight on the other screens.

  /* A re-render replaces the nodes: the paths still describe the same place,
     so just paint again instead of dropping the other people's selections. */
  new MutationObserver(draw).observe(root, { childList: true, subtree: true, characterData: true });
  // A resize reflows the text, so boxes painted before it no longer sit on
  // their words. Fonts arriving late move the text in the same way.
  window.addEventListener('resize', draw);
  if (window.ResizeObserver) new ResizeObserver(draw).observe(root);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw).catch(() => {});

  function receive(msg) {
    if (!msg || !msg.ranges || !msg.ranges.length) {
      peers.delete(msg && msg.cid);
      draw();
      return;
    }
    peers.set(msg.cid, {
      name: msg.name || '', color: msg.color || '#1f7a4d',
      page: msg.page || null, ranges: msg.ranges,
    });
    draw();
  }

  function remove(cid) {
    if (!cid) return;
    if (peers.delete(cid)) draw();
  }

  function clear() {
    peers.clear();
    lastSent = '';
    if (layer) layer.textContent = '';
  }

  function sync() {   // resend our current selection, e.g. after reconnecting
    lastSent = '';
    emit();
  }

  window.addEventListener('pagehide', () => {
    if (send) send({ type: 'selection', ranges: [], page: page ? page() : {} });
  });

  return { receive, remove, clear, sync, draw };
}
