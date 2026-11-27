// ===== Moteur d'échecs embarqué (règles + IA affaiblie) =====
// v3 : table de transposition (Zobrist), terme de finale « mop-up », profil d'erreur humain (lvl.human).
const Engine = (() => {
  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  const KN = [33, 31, 18, 14, -33, -31, -18, -14];
  const KG = [1, -1, 16, -16, 17, 15, -17, -15];
  const BD = [17, 15, -17, -15];
  const RD = [1, -1, 16, -16];
  const INF = 1e9, MATE = 100000;
  const isW = p => p < 'a';
  // Hachage Zobrist (deux mots de 32 bits) : clé de la table de transposition.
  const PI = { P: 0, N: 1, B: 2, R: 3, Q: 4, K: 5, p: 6, n: 7, b: 8, r: 9, q: 10, k: 11 };
  const Z1 = new Int32Array(12 * 128 + 16 + 8 + 1), Z2 = new Int32Array(Z1.length);
  {
    let state = 0x2545f491;
    function next() {
      state = (state + 0x9e3779b9) | 0;
      let value = Math.imul(state ^ (state >>> 16), 0x21f0aaad);
      value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
      return value ^ (value >>> 15);
    }
    for (let i = 0; i < Z1.length; i++) { Z1[i] = next(); Z2[i] = next(); }
  }
  const ZC = 12 * 128, ZE = ZC + 16, ZS = ZE + 8;
  const cmask = c => (c.K ? 1 : 0) | (c.Q ? 2 : 0) | (c.k ? 4 : 0) | (c.q ? 8 : 0);
  function hash(pos) {
    let a = 0, b = 0;
    for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) { sq += 7; continue; } const p = pos.b[sq]; if (p) { a ^= Z1[PI[p] * 128 + sq]; b ^= Z2[PI[p] * 128 + sq]; } }
    a ^= Z1[ZC + cmask(pos.castle)]; b ^= Z2[ZC + cmask(pos.castle)];
    if (pos.ep !== -1) { a ^= Z1[ZE + (pos.ep & 7)]; b ^= Z2[ZE + (pos.ep & 7)]; }
    if (pos.turn === 'b') { a ^= Z1[ZS]; b ^= Z2[ZS]; }
    pos.h1 = a; pos.h2 = b;
  }
  const sqName = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
  const parseSq = n => (n.charCodeAt(0) - 97) + 16 * (n.charCodeAt(1) - 49);

  function fromFEN(fen) {
    const [pl, turn, cas, ep, half, full] = fen.split(' ');
    const b = new Array(128).fill(null);
    const rows = pl.split('/');
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of rows[r]) {
        if (/\d/.test(ch)) f += +ch; else { b[(7 - r) * 16 + f] = ch; f++; }
      }
    }
    const pos = {
      b, turn,
      castle: { K: cas.includes('K'), Q: cas.includes('Q'), k: cas.includes('k'), q: cas.includes('q') },
      ep: ep === '-' ? -1 : parseSq(ep), half: +half || 0, full: +full || 1, kings: { w: -1, b: -1 }
    };
    for (let s = 0; s < 128; s++) { if (b[s] === 'K') pos.kings.w = s; else if (b[s] === 'k') pos.kings.b = s; }
    hash(pos);
    return pos;
  }

  function attacked(pos, sq, by) {
    const b = pos.b, w = by === 'w';
    const pd = w ? -16 : 16, P = w ? 'P' : 'p';
    let s = sq + pd + 1; if (!(s & 0x88) && b[s] === P) return true;
    s = sq + pd - 1; if (!(s & 0x88) && b[s] === P) return true;
    const N_ = w ? 'N' : 'n', K_ = w ? 'K' : 'k', B_ = w ? 'B' : 'b', R_ = w ? 'R' : 'r', Q_ = w ? 'Q' : 'q';
    for (const d of KN) { s = sq + d; if (!(s & 0x88) && b[s] === N_) return true; }
    for (const d of KG) { s = sq + d; if (!(s & 0x88) && b[s] === K_) return true; }
    for (const d of BD) { s = sq + d; while (!(s & 0x88)) { const p = b[s]; if (p) { if (p === B_ || p === Q_) return true; break; } s += d; } }
    for (const d of RD) { s = sq + d; while (!(s & 0x88)) { const p = b[s]; if (p) { if (p === R_ || p === Q_) return true; break; } s += d; } }
    return false;
  }

  const mk = (from, to, piece, captured) => ({ from, to, piece, captured, promo: null, flag: '' });

  function gen(pos, capsOnly) {
    const b = pos.b, w = pos.turn === 'w', moves = [];
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq]; if (!p || isW(p) !== w) continue;
      const t = p.toLowerCase();
      if (t === 'p') {
        const dir = w ? 16 : -16, start = w ? 1 : 6, last = w ? 7 : 0;
        const add = (to, cap) => {
          if ((to >> 4) === last) { for (const pr of ['q', 'r', 'b', 'n']) moves.push({ from: sq, to, piece: p, captured: cap, promo: pr, flag: '' }); }
          else moves.push(mk(sq, to, p, cap));
        };
        const one = sq + dir;
        if (!(one & 0x88) && !b[one]) {
          if (!capsOnly || (one >> 4) === last) add(one, null);
          const two = one + dir;
          if (!capsOnly && (sq >> 4) === start && !b[two]) moves.push({ from: sq, to: two, piece: p, captured: null, promo: null, flag: 'd' });
        }
        for (const d of [dir + 1, dir - 1]) {
          const to = sq + d; if (to & 0x88) continue;
          const q = b[to];
          if (q && isW(q) !== w) add(to, q);
          else if (to === pos.ep && !q) moves.push({ from: sq, to, piece: p, captured: w ? 'p' : 'P', promo: null, flag: 'e' });
        }
      } else if (t === 'n' || t === 'k') {
        for (const d of (t === 'n' ? KN : KG)) {
          const to = sq + d; if (to & 0x88) continue;
          const q = b[to];
          if (!q) { if (!capsOnly) moves.push(mk(sq, to, p, null)); }
          else if (isW(q) !== w) moves.push(mk(sq, to, p, q));
        }
      } else {
        const dirs = t === 'b' ? BD : t === 'r' ? RD : KG;
        for (const d of dirs) {
          let to = sq + d;
          while (!(to & 0x88)) {
            const q = b[to];
            if (!q) { if (!capsOnly) moves.push(mk(sq, to, p, null)); }
            else { if (isW(q) !== w) moves.push(mk(sq, to, p, q)); break; }
            to += d;
          }
        }
      }
    }
    if (!capsOnly) {
      const c = pos.castle;
      if (w) {
        if (c.K && b[4] === 'K' && b[7] === 'R' && !b[5] && !b[6] && !attacked(pos, 4, 'b') && !attacked(pos, 5, 'b') && !attacked(pos, 6, 'b'))
          moves.push({ from: 4, to: 6, piece: 'K', captured: null, promo: null, flag: 'k' });
        if (c.Q && b[4] === 'K' && b[0] === 'R' && !b[1] && !b[2] && !b[3] && !attacked(pos, 4, 'b') && !attacked(pos, 3, 'b') && !attacked(pos, 2, 'b'))
          moves.push({ from: 4, to: 2, piece: 'K', captured: null, promo: null, flag: 'q' });
      } else {
        if (c.k && b[116] === 'k' && b[119] === 'r' && !b[117] && !b[118] && !attacked(pos, 116, 'w') && !attacked(pos, 117, 'w') && !attacked(pos, 118, 'w'))
          moves.push({ from: 116, to: 118, piece: 'k', captured: null, promo: null, flag: 'k' });
        if (c.q && b[116] === 'k' && b[112] === 'r' && !b[113] && !b[114] && !b[115] && !attacked(pos, 116, 'w') && !attacked(pos, 115, 'w') && !attacked(pos, 114, 'w'))
          moves.push({ from: 116, to: 114, piece: 'k', captured: null, promo: null, flag: 'q' });
      }
    }
    return moves;
  }

  function make(pos, m) {
    if (pos.h1 === undefined || pos.h2 === undefined) hash(pos);
    const b = pos.b, w = pos.turn === 'w';
    const u = { m, castle: { ...pos.castle }, ep: pos.ep, half: pos.half, capSq: m.to, h1: pos.h1, h2: pos.h2 };
    let h1 = pos.h1 ^ Z1[ZC + cmask(pos.castle)] ^ Z1[ZS], h2 = pos.h2 ^ Z2[ZC + cmask(pos.castle)] ^ Z2[ZS];
    if (pos.ep !== -1) { h1 ^= Z1[ZE + (pos.ep & 7)]; h2 ^= Z2[ZE + (pos.ep & 7)]; }
    const X = (p, sq) => { h1 ^= Z1[PI[p] * 128 + sq]; h2 ^= Z2[PI[p] * 128 + sq]; };
    b[m.from] = null;
    if (m.flag === 'e') { u.capSq = m.to + (w ? -16 : 16); b[u.capSq] = null; }
    b[m.to] = m.promo ? (w ? m.promo.toUpperCase() : m.promo) : m.piece;
    X(m.piece, m.from); X(b[m.to], m.to); if (m.captured) X(m.captured, u.capSq);
    if (m.flag === 'k') { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = null; X(b[m.to - 1], m.to + 1); X(b[m.to - 1], m.to - 1); }
    if (m.flag === 'q') { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = null; X(b[m.to + 1], m.to - 2); X(b[m.to + 1], m.to + 1); }
    if (m.piece === 'K') { pos.kings.w = m.to; pos.castle.K = pos.castle.Q = false; }
    else if (m.piece === 'k') { pos.kings.b = m.to; pos.castle.k = pos.castle.q = false; }
    for (const s of [m.from, m.to]) {
      if (s === 0) pos.castle.Q = false; else if (s === 7) pos.castle.K = false;
      else if (s === 112) pos.castle.q = false; else if (s === 119) pos.castle.k = false;
    }
    pos.ep = m.flag === 'd' ? m.from + (w ? 16 : -16) : -1;
    pos.half = (m.piece === 'P' || m.piece === 'p' || m.captured) ? 0 : pos.half + 1;
    if (!w) pos.full++;
    pos.turn = w ? 'b' : 'w';
    h1 ^= Z1[ZC + cmask(pos.castle)]; h2 ^= Z2[ZC + cmask(pos.castle)];
    if (pos.ep !== -1) { h1 ^= Z1[ZE + (pos.ep & 7)]; h2 ^= Z2[ZE + (pos.ep & 7)]; }
    pos.h1 = h1; pos.h2 = h2;
    return u;
  }

  function unmake(pos, u) {
    const m = u.m, b = pos.b;
    pos.turn = pos.turn === 'w' ? 'b' : 'w';
    if (pos.turn === 'b') pos.full--;
    b[m.to] = null;
    b[m.from] = m.piece;
    if (m.captured) b[u.capSq] = m.captured;
    if (m.flag === 'k') { b[m.to + 1] = b[m.to - 1]; b[m.to - 1] = null; }
    if (m.flag === 'q') { b[m.to - 2] = b[m.to + 1]; b[m.to + 1] = null; }
    if (m.piece === 'K') pos.kings.w = m.from; else if (m.piece === 'k') pos.kings.b = m.from;
    pos.castle = u.castle; pos.ep = u.ep; pos.half = u.half; pos.h1 = u.h1; pos.h2 = u.h2;
  }

  const opp = c => c === 'w' ? 'b' : 'w';
  function inCheck(pos) { return attacked(pos, pos.kings[pos.turn], opp(pos.turn)); }
  function legal(pos) {
    const us = pos.turn, them = opp(us);
    return gen(pos, false).filter(m => { const u = make(pos, m); const ok = !attacked(pos, pos.kings[us], them); unmake(pos, u); return ok; });
  }

  function perft(pos, d) {
    if (d === 0) return 1;
    let n = 0; const us = pos.turn;
    for (const m of gen(pos, false)) { const u = make(pos, m); if (!attacked(pos, pos.kings[us], opp(us))) n += perft(pos, d - 1); unmake(pos, u); }
    return n;
  }

  // ---- Évaluation ----
  function pst(t, sq, white, eg) {
    const f = sq & 7, r = white ? (sq >> 4) : 7 - (sq >> 4);
    const cd = Math.abs(3.5 - f) + Math.abs(3.5 - r);
    switch (t) {
      case 'p': return [0, 0, 5, 12, 22, 38, 65, 0][r] * (eg ? 1.6 : 1) + ((f >= 2 && f <= 5 && r >= 2 && r <= 4) ? 8 : 0);
      case 'n': return 30 - cd * 10;
      case 'b': return 15 - cd * 4;
      case 'r': return r === 6 ? 20 : 0;
      case 'q': return 8 - cd * 2;
      case 'k': return eg ? 30 - cd * 10 : (r === 0 ? 10 : -25 * r);
    }
    return 0;
  }
  function rookBoxSpan(line, king) {
    return king < line ? line : king > line ? 7 - line : Math.max(line, 7 - line);
  }

  function evaluate(pos) {
    const b = pos.b; let s = 0, nonPawn = 0;
    let matW = 0, matB = 0;
    const pf = { w: [0, 0, 0, 0, 0, 0, 0, 0], b: [0, 0, 0, 0, 0, 0, 0, 0] }, pawns = { w: [], b: [] }, bish = { w: 0, b: 0 };
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq]; if (!p) continue;
      const t = p.toLowerCase(), c = isW(p) ? 'w' : 'b';
      if (t !== 'p' && t !== 'k') nonPawn += VAL[t];
      if (c === 'w') matW += VAL[t]; else matB += VAL[t];
      if (t === 'p') { pf[c][sq & 7]++; pawns[c].push(sq); }
      if (t === 'b') bish[c]++;
    }
    const eg = nonPawn < 1400;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq]; if (!p) continue;
      const t = p.toLowerCase(), w = isW(p);
      const v = VAL[t] + pst(t, sq, w, eg);
      s += w ? v : -v;
    }
    for (const c of ['w', 'b']) {
      const sign = c === 'w' ? 1 : -1, o = c === 'w' ? 'b' : 'w';
      let st = bish[c] >= 2 ? 30 : 0;
      for (let f = 0; f < 8; f++) {
        if (pf[c][f] > 1) st -= 12 * (pf[c][f] - 1);
        if (pf[c][f] && !(f > 0 && pf[c][f - 1]) && !(f < 7 && pf[c][f + 1])) st -= 10 * pf[c][f];
      }
      for (const sq of pawns[c]) {
        const f = sq & 7, r = sq >> 4, rel = c === 'w' ? r : 7 - r;
        let passed = true;
        for (const q of pawns[o]) { const qf = q & 7, qr = q >> 4; if (Math.abs(qf - f) <= 1 && (c === 'w' ? qr > r : qr < r)) { passed = false; break; } }
        if (passed) st += [0, 5, 10, 20, 35, 60, 100, 0][rel] * (eg ? 1.5 : 1);
      }
      s += sign * st;
    }
    // Finale gagnée : pousser le roi adverse vers le bord et rapprocher les rois.
    if (eg && Math.abs(matW - matB) >= 400 && Math.min(matW, matB) <= 330) {
      const strong = matW > matB ? 'w' : 'b', kS = pos.kings[strong], kL = pos.kings[strong === 'w' ? 'b' : 'w'];
      const edge = Math.abs(3.5 - (kL & 7)) + Math.abs(3.5 - (kL >> 4));
      const dist = Math.abs((kS & 7) - (kL & 7)) + Math.abs((kS >> 4) - (kL >> 4));
      const sign = strong === 'w' ? 1 : -1;
      s += sign * (12 * edge + 6 * (14 - dist));
      if (Math.abs(matW - matB) === 500 && Math.min(matW, matB) === 0) {
        const rook = b.indexOf(strong === 'w' ? 'R' : 'r');
        if (rook >= 0) {
          const width = rookBoxSpan(rook & 7, kL & 7), height = rookBoxSpan(rook >> 4, kL >> 4);
          // Une tour réduit la surface accessible au roi isolé avant de chercher le mat.
          s += sign * 2 * (49 - width * height);
        }
      }
    }
    return pos.turn === 'w' ? s : -s;
  }

  // ---- Recherche ----
  // Alpha-bêta + recherche de calme, avec : tri des coups (captures, coups « killer », historique),
  // coup nul, réductions des coups tardifs, extension d'échec, approfondissement itératif borné dans le temps.
  let nodes = 0, deadline = Infinity, nodeLimit = Infinity, stopped = false, canStop = false;
  let killers = [], hist = {};
  // Budget de la vérification tactique des préférences : il suit la profondeur du niveau (1 200 nœuds au minimum).
  let confirmBudget = 1200;
  const same = (a, b) => a && b && a.from === b.from && a.to === b.to && a.promo === b.promo;
  function mscore(m, ply, ttMove) {
    if (ttMove !== undefined && ttMove === code(m)) return 200000;
    if (m.captured) return 100000 + VAL[m.captured.toLowerCase()] * 10 - VAL[m.piece.toLowerCase()];
    if (m.promo) return 90000;
    const k = killers[ply];
    if (k) { if (same(k[0], m)) return 80000; if (same(k[1], m)) return 79000; }
    return hist[m.piece + m.to] || 0;
  }
  const code = m => (m.from * 128 + m.to) * 5 + (m.promo ? 'qrbn'.indexOf(m.promo) + 1 : 0);
  function order(ms, ply = 0, ttMove) {
    const keyed = ms.map(m => [mscore(m, ply, ttMove), m]);
    keyed.sort((a, b) => b[0] - a[0]);
    for (let i = 0; i < ms.length; i++) ms[i] = keyed[i][1];
    return ms;
  }
  // Table de transposition, vidée à chaque appel de choose() pour rester reproductible.
  const TT_BITS = 18, TT_MASK = (1 << TT_BITS) - 1;
  const ttKey = new Int32Array(1 << TT_BITS), ttDepth = new Int8Array(1 << TT_BITS), ttFlag = new Int8Array(1 << TT_BITS);
  const ttScore = new Int32Array(1 << TT_BITS), ttMove = new Int32Array(1 << TT_BITS);
  const EXACT = 0, LOWER = 1, UPPER = 2;
  const clearTT = () => ttDepth.fill(-1);
  function hasPieces(pos, c) {
    for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) { sq += 7; continue; } const p = pos.b[sq]; if (p && isW(p) === (c === 'w') && 'nbrq'.includes(p.toLowerCase())) return true; }
    return false;
  }

  function quiesce(pos, alpha, beta, qd) {
    nodes++;
    if (canStop && nodes >= nodeLimit) { stopped = true; return 0; }
    const stand = evaluate(pos);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (qd <= 0) return stand;
    const us = pos.turn;
    for (const m of order(gen(pos, true))) {
      // élagage delta : une prise qui ne peut pas remonter alpha est ignorée
      if (m.captured && stand + VAL[m.captured.toLowerCase()] + 200 < alpha && !m.promo) continue;
      const u = make(pos, m);
      if (attacked(pos, pos.kings[us], opp(us))) { unmake(pos, u); continue; }
      const s = -quiesce(pos, -beta, -alpha, qd - 1);
      unmake(pos, u);
      if (stopped) return 0;
      if (s >= beta) return s;
      if (s > alpha) alpha = s;
    }
    return alpha;
  }

  function negamax(pos, depth, alpha, beta, ply, q, allowNull) {
    const us = pos.turn, inChk = attacked(pos, pos.kings[us], opp(us));
    if (inChk && ply < 12) depth++;
    if (depth <= 0) return q ? quiesce(pos, alpha, beta, q) : evaluate(pos);
    nodes++;
    if (canStop && (nodes >= nodeLimit || ((nodes & 1023) === 0 && Date.now() > deadline))) stopped = true;
    if (stopped) return 0;
    const slot = pos.h1 & TT_MASK;
    let hashMove;
    if (ttDepth[slot] >= 0 && ttKey[slot] === pos.h2) {
      hashMove = ttMove[slot];
      if (ttDepth[slot] >= depth) {
        const s = ttScore[slot], f = ttFlag[slot];
        if (f === EXACT || (f === LOWER && s >= beta) || (f === UPPER && s <= alpha)) return s;
      }
    }
    const alpha0 = alpha;
    if (allowNull && !inChk && depth >= 3 && beta < MATE - 1000 && hasPieces(pos, us)) {
      const ep = pos.ep, h1 = pos.h1, h2 = pos.h2; pos.ep = -1; pos.turn = opp(us);
      pos.h1 ^= Z1[ZS] ^ (ep !== -1 ? Z1[ZE + (ep & 7)] : 0); pos.h2 ^= Z2[ZS] ^ (ep !== -1 ? Z2[ZE + (ep & 7)] : 0);
      const s = -negamax(pos, depth - 3, -beta, -beta + 1, ply + 1, q, false);
      pos.turn = us; pos.ep = ep; pos.h1 = h1; pos.h2 = h2;
      if (stopped) return 0;
      if (s >= beta) return s;
    }
    let any = false, best = -INF, i = 0, bestMove = -1;
    for (const m of order(gen(pos, false), ply, hashMove)) {
      const u = make(pos, m);
      if (attacked(pos, pos.kings[us], opp(us))) { unmake(pos, u); continue; }
      any = true;
      let s;
      if (i >= 3 && depth >= 3 && !inChk && !m.captured && !m.promo) {
        s = -negamax(pos, depth - 2, -alpha - 1, -alpha, ply + 1, q, true);
        if (s > alpha && !stopped) s = -negamax(pos, depth - 1, -beta, -alpha, ply + 1, q, true);
      } else s = -negamax(pos, depth - 1, -beta, -alpha, ply + 1, q, true);
      unmake(pos, u); i++;
      if (stopped) return 0;
      if (s > best) { best = s; bestMove = code(m); }
      if (s > alpha) alpha = s;
      if (alpha >= beta) {
        if (!m.captured) { killers[ply] = [m, (killers[ply] || [])[0]]; hist[m.piece + m.to] = (hist[m.piece + m.to] || 0) + depth * depth; }
        break;
      }
    }
    if (!any) return inChk ? -MATE + ply : 0;
    if (Math.abs(best) < MATE - 1000) {
      ttKey[slot] = pos.h2; ttDepth[slot] = depth; ttScore[slot] = best; ttMove[slot] = bestMove;
      ttFlag[slot] = best <= alpha0 ? UPPER : best >= beta ? LOWER : EXACT;
    }
    return best;
  }

  function confirmPreference(pos, original, preferred, depth) {
    const limit = nodeLimit;
    const previouslyStopped = stopped;
    const previousCanStop = canStop;

    function review(move) {
      if (Date.now() >= deadline) return undefined;
      nodeLimit = nodes + confirmBudget;
      stopped = false; canStop = true; killers = []; hist = {}; clearTT();
      const undo = make(pos, move);
      const score = -negamax(pos, depth - 1, -INF, INF, 1, 4, false);
      unmake(pos, undo);
      return stopped || Date.now() >= deadline ? undefined : score;
    }

    try {
      const before = review(original);
      if (before === undefined || before < -400) return false;
      const after = review(preferred);
      return after !== undefined && after >= before;
    } finally {
      nodeLimit = limit; stopped = previouslyStopped; canStop = previousCanStop;
    }
  }

  function confirmBookPreference(pos, original, preferred, maxNodes) {
    hash(pos);
    nodes = 0;
    deadline = Infinity;
    confirmBudget = Math.max(1200, Math.round(maxNodes / 8));
    return confirmPreference(pos, original, preferred, 4);
  }

  // Couche d'affaiblissement : chaque coup racine reçoit un score (approfondissement itératif,
  // dans la limite de lvl.depth et lvl.time ms), puis le coup est tiré au sort :
  //   - avec la probabilité lvl.rate : un coup quelconque à moins de lvl.margin du meilleur (gaffe) ;
  //   - sinon : tirage pondéré exp((score - meilleur) / lvl.temp) (plus temp est bas, plus le jeu est précis).
  function softmax(list, best, temp, random, bonus) {
    const ws = list.map((x, i) => Math.exp(Math.max(-50, (x.s + (bonus ? bonus[i] : 0) - best) / Math.max(1, temp))));
    let r = random() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) { r -= ws[i]; if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }

  // Modèle d'erreur « humain » :
  //  - inattention : avec la probabilité lvl.miss, le coup est choisi sur une vision courte
  //    (lvl.blind demi-coups, sans recherche de calme) : il rate une reprise, une menace, une pièce en prise ;
  //  - naturel : un petit bonus (prior, en centipions, × lvl.natural) pour les coups qu'un humain envisage d'abord ;
  //  - conversion : quand l'avantage est net, l'Automate devient plus appliqué (température et inattention réduites).
  function humanPick(pos, lvl, scored, best, reached, random, prior) {
    const calm = Math.abs(best) > 300 ? 300 / Math.abs(best) : 1;
    const bonuses = moves => prior ? moves.map(x => lvl.natural * prior(pos, x.m)) : undefined;
    if (random() < lvl.miss * calm && Math.abs(best) < MATE - 1000) {
      const depth = Math.max(1, Math.min(lvl.blind, reached - 1));
      const saved = [nodeLimit, stopped, canStop];
      nodeLimit = nodes + 4000; canStop = depth > 1; stopped = false; clearTT(); // vision courte : rien de la recherche complète
      const view = [];
      for (const x of scored) {
        const u = make(pos, x.m);
        const s = depth === 1 ? -evaluate(pos) : -negamax(pos, depth - 1, -INF, INF, 1, 0, false);
        unmake(pos, u);
        if (stopped) break;
        view.push({ x, s });
      }
      [nodeLimit, stopped, canStop] = saved;
      if (view.length === scored.length) {
        const top = Math.max(...view.map(v => v.s));
        // Le coup reste « plausible » dans la vision courte, même s'il est mauvais en réalité.
        return softmax(view, top, lvl.temp, random, bonuses(scored)).x;
      }
    }
    // A fail-low is an upper bound. It must not become a plausible move because of a natural prior.
    const exact = scored.filter(move => move.exact);
    return softmax(exact, best, lvl.temp * calm, random, bonuses(exact));
  }

  function choose(pos, lvl, { random = Math.random, maxNodes, prefer, prior } = {}) {
    confirmBudget = Math.max(1200, Math.round((maxNodes ?? 0) / 8));
    killers = []; hist = {}; // remis à zéro AVANT le premier tri : sinon le coup dépend de l'appel précédent
    const ms = order(legal(pos));
    if (!ms.length) return null;
    nodes = 0; stopped = false;
    hash(pos); clearTT();
    nodeLimit = maxNodes ?? Infinity;
    deadline = maxNodes === undefined && lvl.time ? Date.now() + lvl.time : Infinity;
    let scored = ms.map(m => ({ m, s: 0 })), best = -INF, reached = 0;
    const width = Math.max(lvl.margin, (lvl.human ? 4 : 3) * lvl.temp, 60);
    for (let d = 1; d <= lvl.depth; d++) {
      canStop = d > 1;
      scored.sort((a, b) => b.s - a.s);
      const cur = []; let bestD = -INF;
      for (const x of scored) {
        const u = make(pos, x.m);
        const lo = bestD > -INF ? bestD - width : -INF;
        const s = -negamax(pos, d - 1, -INF, -lo, 1, lvl.q, true);
        unmake(pos, u);
        if (stopped) break;
        cur.push({ m: x.m, s, exact: s > lo }); if (s > bestD) bestD = s;
      }
      if (stopped) break;
      scored = cur; best = bestD; reached = d;
      if (Math.abs(best) > MATE - 100) break;
    }
    let pick;
    if (lvl.human) pick = humanPick(pos, lvl, scored, best, reached, random, prior);
    else if (random() < lvl.rate) {
      const pool = scored.filter(x => x.s >= best - lvl.margin);
      pick = pool[Math.floor(random() * pool.length)];
    } else pick = softmax(scored, best, lvl.temp, random);
    const scoreWithoutPreference = pick.s;
    const moveWithoutPreference = pick.m;
    if (prefer && pick.exact && Math.abs(pick.s) < MATE - 1000) {
      // A fail-low is only an upper bound. Use exact scores at this search depth.
      const alternatives = scored.filter(candidate => candidate !== pick && candidate.exact &&
        candidate.s >= pick.s && candidate.s <= pick.s + 12);
      if (alternatives.length) {
        const preferredMove = prefer(pos, pick.m, alternatives.map(candidate => candidate.m));
        const alternative = alternatives.find(candidate => candidate.m === preferredMove);
        if (alternative && confirmPreference(pos, pick.m, alternative.m, Math.max(3, Math.min(4, reached + 1)))) pick = alternative;
      }
    }
    return { move: pick.m, nodes, best, depth: reached, score: pick.s, scoreWithoutPreference, moveWithoutPreference };
  }

  // Notation algébrique française (R D T F C)
  const FR = { k: 'R', q: 'D', r: 'T', b: 'F', n: 'C' };
  function san(pos, m, legalMs) {
    let s;
    if (m.flag === 'k') s = 'O-O';
    else if (m.flag === 'q') s = 'O-O-O';
    else {
      const t = m.piece.toLowerCase(); s = '';
      if (t !== 'p') {
        s = FR[t];
        const others = legalMs.filter(x => x.piece === m.piece && x.to === m.to && x.from !== m.from);
        if (others.length) {
          const sf = others.some(x => (x.from & 7) === (m.from & 7));
          const sr = others.some(x => (x.from >> 4) === (m.from >> 4));
          s += !sf ? sqName(m.from)[0] : !sr ? sqName(m.from)[1] : sqName(m.from);
        }
      }
      if (m.captured) { if (t === 'p') s += sqName(m.from)[0]; s += 'x'; }
      s += sqName(m.to);
      if (m.promo) s += '=' + FR[m.promo];
    }
    const u = make(pos, m);
    if (inCheck(pos)) s += legal(pos).length ? '+' : '#';
    unmake(pos, u);
    return s;
  }

  function legacyKey(pos) {
    const c = pos.castle;
    return pos.b.map(p => p || '.').join('') + pos.turn + (c.K ? 1 : 0) + (c.Q ? 1 : 0) + (c.k ? 1 : 0) + (c.q ? 1 : 0) + pos.ep;
  }

  function key(pos) {
    // En passant changes position identity only when the capture is legal.
    if (pos.ep === -1 || legal(pos).some(move => move.flag === 'e')) return legacyKey(pos);
    return legacyKey({ ...pos, ep: -1 });
  }

  function insufficient(pos) {
    const pcs = [];
    for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) { sq += 7; continue; } const p = pos.b[sq]; if (p && p.toLowerCase() !== 'k') pcs.push({ t: p.toLowerCase(), sq }); }
    if (!pcs.length) return true;
    if (pcs.some(x => 'pqr'.includes(x.t))) return false;
    if (pcs.length === 1) return true;
    if (pcs.every(x => x.t === 'b')) { const c = x => ((x.sq & 7) + (x.sq >> 4)) % 2; return pcs.every(x => c(x) === c(pcs[0])); }
    return false;
  }

  return { hash, fromFEN, legal, make, unmake, inCheck, attacked, choose, confirmBookPreference, san, key, insufficient, perft, sqName, parseSq, isW, evaluate };
})();

export default Engine;
