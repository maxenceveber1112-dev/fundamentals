// ═══════════════════════════════════════════════════════════════
// FUNDAMENTALS — Moteur Sankey budget générique (hiérarchique)
// Consomme un modèle { income:[...], outflows:[...] } et rend un SVG.
// Chaque item peut avoir des children (1 niveau) -> Sankey multi-colonnes.
//   Revenus (sources[/sous-sources]) -> Budget -> Catégories[/sous-cat.]
// Utilisé par simulateur-budget.html (modes Guidé et Libre).
// API : renderBudgetSankey(model, isDark) -> { html, viewBox }
//       downloadBudgetSankeyPNG(svgEl, { isDark, title })
// ═══════════════════════════════════════════════════════════════
(function () {
  'use strict';

  /* ── Nuances ──────────────────────────────────────────────────
     Les sous-postes doivent appartenir visuellement a leur categorie.
     On garde la teinte et la saturation du parent, on ne fait varier que
     la luminosite : une categorie verte donne des verts, une violette
     des violets. */
  function _hex2rgb(hex) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function _rgb2hsl(rr, gg, bb) {
    rr /= 255; gg /= 255; bb /= 255;
    var mx = Math.max(rr, gg, bb), mn = Math.min(rr, gg, bb);
    var h = 0, sa = 0, l = (mx + mn) / 2;
    if (mx !== mn) {
      var d = mx - mn;
      sa = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === rr) h = (gg - bb) / d + (gg < bb ? 6 : 0);
      else if (mx === gg) h = (bb - rr) / d + 2;
      else h = (rr - gg) / d + 4;
      h /= 6;
    }
    return [h, sa, l];
  }
  function _hsl2hex(h, sa, l) {
    function f(pp, qq, t) {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return pp + (qq - pp) * 6 * t;
      if (t < 1 / 2) return qq;
      if (t < 2 / 3) return pp + (qq - pp) * (2 / 3 - t) * 6;
      return pp;
    }
    var rr, gg, bb;
    if (sa === 0) { rr = gg = bb = l; }
    else {
      var q = l < 0.5 ? l * (1 + sa) : l + sa - l * sa, pp = 2 * l - q;
      rr = f(pp, q, h + 1 / 3); gg = f(pp, q, h); bb = f(pp, q, h - 1 / 3);
    }
    function c2(x) { var v = Math.round(x * 255).toString(16); return v.length === 1 ? '0' + v : v; }
    return '#' + c2(rr) + c2(gg) + c2(bb);
  }
  /* n nuances du plus soutenu au plus clair. Renvoie null si la couleur
     n'est pas un hexadecimal — les rgba() du « reste », par exemple. */
  function nuancesDe(hex, n) {
    if (!/^#[0-9a-fA-F]{3,8}$/.test(String(hex))) return null;
    if (n <= 1) return [hex];
    var rgb = _hex2rgb(hex), hsl = _rgb2hsl(rgb[0], rgb[1], rgb[2]);
    /* Plage resserree autour du parent, et saturation plafonnee : sans ce
       plafond, assombrir une teinte deja saturee la rend criarde
       (#818CF8 donnait #0c20de). Les nuances doivent se lire comme une
       famille. */
    var sa = Math.min(hsl[1], 0.72);
    var lo = Math.max(0.34, hsl[2] - 0.14);
    var hi = Math.min(0.80, hsl[2] + 0.12);
    if (hi - lo < 0.10) { lo = Math.max(0.30, hsl[2] - 0.07); hi = Math.min(0.84, lo + 0.16); }
    var out = [];
    for (var k = 0; k < n; k++) out.push(_hsl2hex(hsl[0], sa, lo + (hi - lo) * (k / (n - 1))));
    return out;
  }

  // Montants exacts sous 10 000 € ; au-delà (5 chiffres et +) : xx,xx k€.
  /* L'espace fine de toLocaleString disparait sous 20 px : on lui substitue
     l'insecable ordinaire. Fait ici, ce module pouvant etre charge seul. */
  function fmtK(v) { v = Math.round(v); return v >= 10000 ? (v / 1000).toFixed(2).replace('.', ',') + ' k€' : v.toLocaleString('fr-FR').replace(/\u202F/g, '\u00A0') + ' €'; }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function r(v) { return Math.round(v * 10) / 10; }

  // Normalise un côté : calcule val (= somme des enfants si présents), filtre val>0
  function norm(items) {
    return (items || []).map(function (it) {
      var children = (it.children && it.children.length)
        ? it.children.map(function (c) { return { name: c.name || 'Sous-poste', val: +c.val || 0, color: c.color }; }).filter(function (c) { return c.val > 0; })
        : null;
      if (children && !children.length) children = null;
      var val = children ? children.reduce(function (s, c) { return s + c.val; }, 0) : (+it.val || 0);
      return { name: it.name || 'Poste', val: val, color: it.color, kind: it.kind, children: children };
    }).filter(function (it) { return it.val > 0; });
  }

  function renderBudgetSankey(model, isDark, opts) {
    opts = opts || {};
    var income = norm(model.income);
    var outflows = norm(model.outflows);
    var totalInc = income.reduce(function (s, i) { return s + i.val; }, 0);
    if (totalInc <= 0) return null;

    var normalOut = outflows.filter(function (o) { return o.kind !== 'epargne' && o.kind !== 'reste'; });
    var specialOut = outflows.filter(function (o) { return o.kind === 'epargne' || o.kind === 'reste'; });
    var orderedOut = normalOut.concat(specialOut);

    var incomeHasChildren = income.some(function (i) { return i.children; });
    var expenseHasChildren = normalOut.some(function (o) { return o.children; });

    var violetP = ['#7C3AED', '#8B5CF6', '#A78BFA', '#9333EA', '#A855F7', '#C084FC', '#6D28D9'];
    var indigoP = ['#6366F1', '#818CF8', '#4F46E5', '#4338CA', '#A5B4FC'];
    var greenP = ['#16A34A', '#4ADE80', '#22C55E'];
    var cBudget = '#8B93B8';
    var cEp = '#22C55E';
    var cReste = isDark ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.08)';
    var cResteDot = isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.32)';
    var sep = isDark ? '#161824' : '#ffffff';
    var tc = isDark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.45)';
    var pillBg = isDark ? 'rgba(28,28,46,0.97)' : '#ffffff';
    var pillBd = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.10)';
    var pillTx = isDark ? 'rgba(255,255,255,0.90)' : 'rgba(0,0,0,0.80)';
    var lead = isDark ? 'rgba(255,255,255,0.30)' : 'rgba(0,0,0,0.22)';

    function colorierEnfants(it, replis) {
      if (!it.children || !it.children.length) return;
      var nu = nuancesDe(it.color, it.children.length);
      it.children.forEach(function (c, j) {
        if (c.color) return;                          // couleur imposee : on n'y touche pas
        c.color = nu ? nu[j] : replis[(j + 1) % replis.length];
      });
    }

    income.forEach(function (it, i) {
      if (!it.color) it.color = greenP[i % greenP.length];
      colorierEnfants(it, greenP);
    });
    normalOut.forEach(function (it, i) {
      var pal = (i % 2 === 0) ? violetP : indigoP;
      if (!it.color) it.color = pal[i % pal.length];
      colorierEnfants(it, pal);
    });
    specialOut.forEach(function (it) { if (it.kind === 'epargne') { it.color = cEp; it.dot = cEp; } else { it.color = cReste; it.dot = cResteDot; } });

    // ── Géométrie (paramétrable pour l'aération) ──
    var barW = opts.barW || 26;
    var catGap = (opts.catGap != null) ? opts.catGap : 0;   // espace entre catégories/sources
    var gapCol = opts.gapCol || 20;                          // espace avant épargne/reste
    var H_BASE = opts.H_BASE || 320;
    var innerGap = opts.innerGap || 150;                     // espace entre colonnes
    var subGap = (opts.subGap != null) ? opts.subGap : 3;    // espacement leger entre sous-postes
    var bands = !!opts.bands;                                // bandes de fond colorées par catégorie
    var TOP_PAD = 34, BOT_PAD = 22, dy = TOP_PAD;
    var hasGap = specialOut.length > 0 && normalOut.length > 0;

    // Marges latérales dynamiques : assez larges pour ne pas couper les pastilles.
    function lblW(n, v) { return pillW(esc(n) + ' : ' + fmtK(v)); }
    var leftMax = 0, rightMax = 0;
    if (incomeHasChildren) income.forEach(function (it) { (it.children || []).forEach(function (c) { leftMax = Math.max(leftMax, lblW(c.name, c.val)); }); });
    else income.forEach(function (it) { leftMax = Math.max(leftMax, lblW(it.name, it.val)); });
    if (expenseHasChildren) orderedOut.forEach(function (it) { if (it.children) it.children.forEach(function (c) { rightMax = Math.max(rightMax, lblW(c.name, c.val)); }); else rightMax = Math.max(rightMax, lblW(it.name, it.val)); });
    else orderedOut.forEach(function (it) { rightMax = Math.max(rightMax, lblW(it.name, it.val)); });
    var LPz = Math.max(150, leftMax + 24), RPz = Math.max(150, rightMax + 24);
    var nIncomeCols = incomeHasChildren ? 2 : 1;
    var nExpenseCols = expenseHasChildren ? 2 : 1;
    var nMid = nIncomeCols + 1 + nExpenseCols;
    var W = LPz + nMid * barW + (nMid - 1) * innerGap + RPz;

    var xs = [], xcur = LPz;
    for (var ci = 0; ci < nMid; ci++) { xs.push(xcur); xcur += barW + innerGap; }
    var idx = 0;
    var xIncLeaf = incomeHasChildren ? xs[idx++] : null;
    var xIncGroup = xs[idx++];
    var xBudget = xs[idx++];
    var xExpGroup = xs[idx++];
    var xExpLeaf = expenseHasChildren ? xs[idx++] : null;

    function ribbon(xa, y0t, y0b, xb, y1t, y1b, fill, op) {
      var mx = (xa + xb) / 2;
      return '<path d="M' + r(xa) + ',' + r(y0t) + ' C' + r(mx) + ',' + r(y0t) + ' ' + r(mx) + ',' + r(y1t) + ' ' + r(xb) + ',' + r(y1t) +
        ' L' + r(xb) + ',' + r(y1b) + ' C' + r(mx) + ',' + r(y1b) + ' ' + r(mx) + ',' + r(y0b) + ' ' + r(xa) + ',' + r(y0b) + ' Z" fill="' + fill + '" opacity="' + op + '"/>';
    }
    function bar(x, y, h, color) {
      return '<rect x="' + r(x) + '" y="' + r(y) + '" width="' + barW + '" height="' + r(Math.max(0, h)) + '" rx="3" fill="' + color + '" stroke="' + sep + '" stroke-width="0.75"/>';
    }
    function title(x, t) { return '<text x="' + r(x) + '" y="' + r(dy - 13) + '" text-anchor="middle" font-size="12" font-family="Inter,system-ui,sans-serif" font-weight="700" letter-spacing="0.05em" fill="' + tc + '">' + t + '</text>'; }
    function pillW(label) { return Math.round(label.length * 5.95 + 26); }
    function pill(x, ly, label, color) {
      var w = pillW(label);
      return '<rect x="' + r(x) + '" y="' + r(ly - 8.5) + '" width="' + w + '" height="17" rx="8.5" fill="' + pillBg + '" stroke="' + pillBd + '" stroke-width="1"/>' +
        '<circle cx="' + r(x + 10) + '" cy="' + r(ly) + '" r="3.2" fill="' + color + '"/>' +
        '<text x="' + r(x + 19) + '" y="' + r(ly + 3.6) + '" text-anchor="start" font-size="11" font-family="Inter,system-ui,sans-serif" font-weight="500" fill="' + pillTx + '">' + label + '</text>';
    }
    function labels(nodes, edgeX, anchorX, side, HH) {
      var minGap = 19, top = dy + 2, bot = dy + HH - 9;
      var a = nodes.map(function (z) { return { yc: z.yc, name: z.name, val: z.val, color: z.dot || z.color, ly: z.yc }; });
      a.sort(function (u, v) { return u.yc - v.yc; });
      for (var i = 1; i < a.length; i++) { if (a[i].ly - a[i - 1].ly < minGap) a[i].ly = a[i - 1].ly + minGap; }
      if (a.length && a[a.length - 1].ly > bot) { a[a.length - 1].ly = bot; for (var j = a.length - 2; j >= 0; j--) { if (a[j].ly > a[j + 1].ly - minGap) a[j].ly = a[j + 1].ly - minGap; } }
      if (a.length && a[0].ly < top) { a[0].ly = top; for (var k = 1; k < a.length; k++) { if (a[k].ly < a[k - 1].ly + minGap) a[k].ly = a[k - 1].ly + minGap; } }
      var right = side === 'right', out = '';
      a.forEach(function (z) {
        var label = esc(z.name) + ' : ' + fmtK(z.val);
        var w = pillW(label);
        var pillL = right ? anchorX : anchorX - w;
        var leadEnd = right ? pillL - 4 : pillL + w + 4;
        out += '<path d="M' + r(edgeX) + ',' + r(z.yc) + ' L' + r(leadEnd) + ',' + r(z.ly) + '" fill="none" stroke="' + lead + '" stroke-width="0.75"/>';
        out += pill(pillL, z.ly, label, z.color);
      });
      return out;
    }

    var html = '';

    // ── Positions avec espacement (catGap) ──
    var y = dy, incGroupPos = [];
    income.forEach(function (it, i) { if (i > 0) y += catGap; var h = it.val / totalInc * H_BASE; incGroupPos.push({ it: it, y0: y, y1: y + h }); y += h; });
    var incBottom = y;

    y = dy; var outGroupPos = [];
    normalOut.forEach(function (it, i) { if (i > 0) y += catGap; var h = it.val / totalInc * H_BASE; outGroupPos.push({ it: it, y0: y, y1: y + h }); y += h; });
    if (specialOut.length) { y += (hasGap ? gapCol : catGap); }
    specialOut.forEach(function (it, i) { if (i > 0) y += catGap; var h = it.val / totalInc * H_BASE; outGroupPos.push({ it: it, y0: y, y1: y + h }); y += h; });
    var outBottom = y;

    var H = Math.max(incBottom, outBottom, dy + H_BASE) - dy;

    // Disposition des sous-postes d'une catégorie, avec un espacement léger (subGap).
    function childLayout(g) {
      var kids = g.it.children, k = kids.length, Hc = g.y1 - g.y0;
      var sg = (k > 1) ? Math.min(subGap, (Hc * 0.35) / (k - 1)) : 0;
      var avail = Hc - (k - 1) * sg, cy = g.y0, arr = [];
      kids.forEach(function (c, ci) { if (ci > 0) cy += sg; var h = c.val / g.it.val * avail; arr.push({ c: c, y0: cy, y1: cy + h }); cy += h; });
      return arr;
    }

    // ── Bandes de fond par catégorie (option) ──
    if (bands && expenseHasChildren) {
      outGroupPos.forEach(function (g) {
        if (!g.it.children) return;
        var pad = catGap > 0 ? catGap / 2 - 1 : 3;
        html += '<rect x="' + r(xExpGroup - 8) + '" y="' + r(g.y0 - pad) + '" width="' + r((xExpLeaf + barW) - (xExpGroup - 8) + 8) + '" height="' + r((g.y1 - g.y0) + pad * 2) + '" rx="10" fill="' + g.it.color + '" opacity="0.06"/>';
      });
    }

    // ── Rubans income leaf -> group ──
    if (incomeHasChildren) {
      incGroupPos.forEach(function (g) {
        var cy = g.y0; var kids = g.it.children || [{ name: g.it.name, val: g.it.val, color: g.it.color }];
        kids.forEach(function (c) { var h = c.val / g.it.val * (g.y1 - g.y0); html += ribbon(xIncLeaf + barW, cy, cy + h, xIncGroup, cy, cy + h, c.color, 0.12); cy += h; });
      });
    }
    // ── Rubans income group -> budget (budget contigu) ──
    var bl = dy;
    incGroupPos.forEach(function (g) { var h = g.it.val / totalInc * H_BASE; html += ribbon(xIncGroup + barW, g.y0, g.y1, xBudget, bl, bl + h, g.it.color, 0.12); bl += h; });
    // ── Rubans budget -> outflow (budget contigu ; direct vers feuille si sans enfant) ──
    var br = dy;
    outGroupPos.forEach(function (g) { var h = g.it.val / totalInc * H_BASE; var tx = (expenseHasChildren && !g.it.children) ? xExpLeaf : xExpGroup; html += ribbon(xBudget + barW, br, br + h, tx, g.y0, g.y1, g.it.color, 0.12); br += h; });
    // ── Rubans outflow group -> leaf ──
    if (expenseHasChildren) {
      outGroupPos.forEach(function (g) {
        if (!g.it.children) return;
        childLayout(g).forEach(function (p) { html += ribbon(xExpGroup + barW, p.y0, p.y1, xExpLeaf, p.y0, p.y1, p.c.color, 0.12); });
      });
    }

    // ── Barres ──
    if (incomeHasChildren) {
      incGroupPos.forEach(function (g) { var cy = g.y0; var kids = g.it.children || [{ name: g.it.name, val: g.it.val, color: g.it.color }]; kids.forEach(function (c) { var h = c.val / g.it.val * (g.y1 - g.y0); html += bar(xIncLeaf, cy, h, c.color); cy += h; }); });
    }
    incGroupPos.forEach(function (g) { html += bar(xIncGroup, g.y0, g.y1 - g.y0, g.it.color); });
    html += '<rect x="' + r(xBudget) + '" y="' + r(dy) + '" width="' + barW + '" height="' + r(H_BASE) + '" rx="4" fill="' + cBudget + '"/>';
    if (expenseHasChildren) {
      outGroupPos.forEach(function (g) {
        if (g.it.children) {
          html += bar(xExpGroup, g.y0, g.y1 - g.y0, g.it.color);
          childLayout(g).forEach(function (p) { html += bar(xExpLeaf, p.y0, p.y1 - p.y0, p.c.color); });
        } else {
          html += bar(xExpLeaf, g.y0, g.y1 - g.y0, g.it.color);
        }
      });
    } else {
      outGroupPos.forEach(function (g) { html += bar(xExpGroup, g.y0, g.y1 - g.y0, g.it.color); });
    }

    // ── Titres ──
    if (incomeHasChildren) html += title(xIncLeaf + barW / 2, 'DÉTAIL');
    html += title(xIncGroup + barW / 2, 'REVENUS');
    html += title(xBudget + barW / 2, 'BUDGET');
    html += title(xExpGroup + barW / 2, expenseHasChildren ? 'CATÉGORIES' : 'RÉPARTITION');
    if (expenseHasChildren) html += title(xExpLeaf + barW / 2, 'DÉTAIL');

    // ── Étiquettes ──
    var incLeafNodes = [];
    if (incomeHasChildren) {
      incGroupPos.forEach(function (g) { var cy = g.y0; var kids = g.it.children || [{ name: g.it.name, val: g.it.val, color: g.it.color }]; kids.forEach(function (c) { var h = c.val / g.it.val * (g.y1 - g.y0); incLeafNodes.push({ yc: cy + h / 2, name: c.name, val: c.val, color: c.color }); cy += h; }); });
      html += labels(incLeafNodes, xIncLeaf, xIncLeaf - 16, 'left', H);
    } else {
      incGroupPos.forEach(function (g) { incLeafNodes.push({ yc: (g.y0 + g.y1) / 2, name: g.it.name, val: g.it.val, color: g.it.color }); });
      html += labels(incLeafNodes, xIncGroup, xIncGroup - 16, 'left', H);
    }
    (function () { var label = 'Budget : ' + fmtK(totalInc); var w = pillW(label); html += pill(xBudget + barW / 2 - w / 2, dy + H_BASE / 2, label, cBudget); })();
    if (expenseHasChildren) {
      var catNodes = outGroupPos.filter(function (g) { return g.it.children; }).map(function (g) { return { yc: (g.y0 + g.y1) / 2, name: g.it.name, val: g.it.val, color: g.it.color }; });
      html += labels(catNodes, xExpGroup + barW, xExpGroup + barW + 16, 'right', H);
      var leafNodes = [];
      outGroupPos.forEach(function (g) {
        if (g.it.children) { childLayout(g).forEach(function (p) { leafNodes.push({ yc: (p.y0 + p.y1) / 2, name: p.c.name, val: p.c.val, color: p.c.color }); }); }
        else { leafNodes.push({ yc: (g.y0 + g.y1) / 2, name: g.it.name, val: g.it.val, color: g.it.dot || g.it.color }); }
      });
      html += labels(leafNodes, xExpLeaf + barW, xExpLeaf + barW + 16, 'right', H);
    } else {
      var expNodes = outGroupPos.map(function (g) { return { yc: (g.y0 + g.y1) / 2, name: g.it.name, val: g.it.val, color: g.it.dot || g.it.color }; });
      html += labels(expNodes, xExpGroup + barW, xExpGroup + barW + 16, 'right', H);
    }

    return { html: html, viewBox: '0 0 ' + W + ' ' + r(dy + H + BOT_PAD), W: W, H: r(dy + H + BOT_PAD) };
  }

  // ── Export PNG ──
  function downloadBudgetSankeyPNG(svgEl, opts) {
    opts = opts || {};
    if (!svgEl) return;
    // Le fond de l'export suit le thème réellement rendu dans le SVG
    // (détecté via la couleur des pastilles), pour éviter des pastilles
    // sombres sur fond clair si le thème a changé sans re-rendu.
    var isDark = /rgba\(28, ?28, ?46/.test(svgEl.innerHTML);
    var vb = (svgEl.getAttribute('viewBox') || '0 0 800 400').split(/\s+/).map(Number);
    var W = vb[2], H = vb[3];
    var bg = isDark ? '#12121f' : '#ffffff';
    var fg = isDark ? '#f5f5fa' : '#1a1a2e';
    var sub = isDark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.5)';
    var pad = 30, headerH = 56, footerH = 36, scale = 2;
    var outW = W + pad * 2, outH = H + pad * 2 + headerH + footerH;
    var title = opts.title || 'Mon budget';
    // innerHTML ecrit les espaces insecables « &nbsp; », inconnu en XML :
    // l'image ne se chargeait jamais et aucun fichier ne sortait.
    var xml = new XMLSerializer();
    var dessin = Array.prototype.map.call(svgEl.childNodes, function (n) { return xml.serializeToString(n); }).join('');
    function echec() {
      alert('L\u2019image n\u2019a pas pu \u00eatre cr\u00e9\u00e9e. R\u00e9essaie, ou fais une capture d\u2019\u00e9cran.');
    }
    var wrap = '<svg xmlns="http://www.w3.org/2000/svg" width="' + outW + '" height="' + outH + '" viewBox="0 0 ' + outW + ' ' + outH + '">' +
      '<rect width="' + outW + '" height="' + outH + '" fill="' + bg + '"/>' +
      '<text x="' + pad + '" y="' + (pad + 18) + '" font-family="Georgia,serif" font-style="italic" font-size="23" fill="' + fg + '">' + esc(title) + '</text>' +
      '<text x="' + (outW - pad) + '" y="' + (pad + 17) + '" text-anchor="end" font-family="Inter,sans-serif" font-weight="700" font-size="13" fill="' + sub + '">Fundamentals</text>' +
      '<g transform="translate(' + pad + ',' + (pad + headerH) + ')">' + dessin + '</g>' +
      '<text x="' + pad + '" y="' + (outH - pad + 2) + '" font-family="Inter,sans-serif" font-size="11" fill="' + sub + '">Simulateur de budget · ' + (typeof SITE_DOMAINE === 'string' ? SITE_DOMAINE : 'fundamentals-education.com') + '</text>' +
      '</svg>';
    var url = URL.createObjectURL(new Blob([wrap], { type: 'image/svg+xml;charset=utf-8' }));
    var img = new Image();
    img.onload = function () {
      var canvas = document.createElement('canvas'); canvas.width = outW * scale; canvas.height = outH * scale;
      var ctx = canvas.getContext('2d'); ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob(function (png) {
        if (!png) { echec(); return; }
        var a = document.createElement('a'); var dl = URL.createObjectURL(png);
        a.href = dl; a.download = 'mon-budget.png'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(dl); }, 1500);
      }, 'image/png');
    };
    img.onerror = function () { URL.revokeObjectURL(url); echec(); };
    img.src = url;
  }

  window.nuancesSankey = nuancesDe;
  window.renderBudgetSankey = renderBudgetSankey;
  window.downloadBudgetSankeyPNG = downloadBudgetSankeyPNG;
})();
