(() => {
  "use strict";

  const MAX_INFLIGHT = 12;
  const cache = new Map();
  const queue = [];
  let inflight = 0;
  let redrawScheduled = false;
  let pendingRedraw = null;

  function scheduleRedraw() {
    if (redrawScheduled || typeof pendingRedraw !== "function") return;
    redrawScheduled = true;
    const raf =
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame
        : (cb) => setTimeout(cb, 16);
    raf(() => {
      redrawScheduled = false;
      const cb = pendingRedraw;
      pendingRedraw = null;
      if (typeof cb === "function") {
        try {
          cb();
        } catch (_) {
          /* ignore redraw errors */
        }
      }
    });
  }

  function pumpQueue() {
    while (inflight < MAX_INFLIGHT && queue.length > 0) {
      const entry = queue.shift();
      if (!entry) continue;
      const { src, key } = entry;
      const cached = cache.get(key);
      if (!cached || cached.status !== "loading") continue;

      inflight++;
      const img = new Image();
      cached.img = img;

      const finish = (status) => {
        inflight = Math.max(0, inflight - 1);
        const cur = cache.get(key);
        if (cur) cur.status = status;
        if (status === "loaded") scheduleRedraw();
        pumpQueue();
      };

      img.onload = () => finish("loaded");
      img.onerror = () => finish("error");
      img.src = src;
    }
  }

  function getOrQueueIcon(src, key) {
    let entry = cache.get(key);
    if (entry) {
      if (entry.status === "error") return entry;
      return entry;
    }
    entry = { status: "loading" };
    cache.set(key, entry);
    queue.push({ src, key });
    pumpQueue();
    return entry;
  }

  function clearCache() {
    cache.clear();
    queue.length = 0;
    inflight = 0;
    redrawScheduled = false;
    pendingRedraw = null;
  }

  function drawNodeIcon(ctx, node, x, y, radius, opts, requestRedraw) {
    if (typeof requestRedraw === "function") pendingRedraw = requestRedraw;

    if (!ctx || !node || !node.icon) return false;
    if (!(radius >= 3.2)) return false;

    const isAllocated = !!(opts && opts.isAllocated);
    const isActive = !!(opts && opts.isActive);
    const isLight = !!(opts && opts.isLight);

    if (node.name === "Attribute") return false;

    const src =
      opts && typeof opts.artUrlFn === "function"
        ? opts.artUrlFn(node.icon)
        : "/api/art?path=" + encodeURIComponent(node.icon);

    if (!src) return false;

    const entry = getOrQueueIcon(src, src);
    if (!entry || entry.status !== "loaded") return false;

    const img = entry.img;
    if (!img || !img.complete || !(img.naturalWidth > 0)) return false;

    const isSmall = radius < 5;
    const innerR = isSmall
      ? Math.max(1.8, radius - 0.4)
      : Math.max(2, radius - 0.8);

    ctx.save();

    // Circular backdrop
    ctx.beginPath();
    ctx.arc(x, y, innerR, 0, Math.PI * 2);
    ctx.fillStyle = isLight ? "#f2eadb" : "#0c101a";
    ctx.fill();

    // Clip and draw image
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, innerR, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, x - innerR, y - innerR, innerR * 2, innerR * 2);
    ctx.restore();

    // Outer ring
    let ringColor;
    let lineWidth;

    const isKeystone = !!node.k;
    const isNotable = !!node.n;
    const isAscendancy = !!node.a;

    if (isActive || isAllocated || isKeystone) {
      ringColor = isLight ? "#b8801f" : "#f4c556";
      lineWidth = isKeystone ? 2.4 : 2.0;
    } else if (isNotable) {
      ringColor = isLight ? "#8a6420" : "#c89b3c";
      lineWidth = 1.5;
    } else if (isAscendancy) {
      ringColor = isLight ? "#6d28d9" : "#a78bfa";
      lineWidth = 1.5;
    } else {
      ringColor = isLight ? "#94a3b8" : "#475569";
      lineWidth = 1.0;
    }

    if (isSmall) lineWidth = 0.9;

    ctx.beginPath();
    ctx.arc(x, y, innerR, 0, Math.PI * 2);
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = lineWidth;
    ctx.stroke();

    ctx.restore();

    return true;
  }

  window.PoE2TreeIcons = { drawNodeIcon, clearCache };
})();
