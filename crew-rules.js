/* ===========================================================
   Crew rules: the players together against the house.
   Pure functions on a room object. No page, no network, so the
   table, the dealer's advice and the tests all run the same code.

   Two sides take turns, crew then house. On a crew turn one player
   (the caller, drawn at random) decides, and the others each send
   one silent sign. If the crew is wrong, every player loses a die.
   If the house is wrong, it loses dice instead. First side with
   no dice loses.
   =========================================================== */

export const FULL = 5, SHORT = 3;       // dice each player starts on, full game or short
export const HOUSE_LOSS = 2;            // dice a lone house seat loses when it is wrong

const rnd = n => Math.floor(Math.random() * n);
const d6 = () => 1 + rnd(6);
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--){ const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export const crewOf  = r => (r.seats || []).filter(s => s.kind === "pc");
export const houseOf = r => (r.seats || []).filter(s => s.kind === "npc");
export const seatOf  = (r, id) => (r.seats || []).find(s => s.id === id) || null;
export const pot     = r => (r.seats || []).reduce((a, s) => a + (s.dice || []).length, 0);
export const crewLives = r => Math.max(0, ...crewOf(r).map(s => s.count));
export const houseDice = r => houseOf(r).reduce((a, s) => a + s.count, 0);
export const counts  = (dice, f) => (dice || []).filter(d => d === f || (d === 1 && f !== 1)).length;
export const tally   = (r, f) => (r.seats || []).reduce((a, s) => a + counts(s.dice, f), 0);
export const beats   = (b, count, face) => !b || count > b.count || (count === b.count && face > b.face);
export const names   = a => a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : (a[0] || "");

function log(r, html){ r.log = (r.log || []).concat(html).slice(-70); }
function stat(r, id, key){
  r.crew.stats = r.crew.stats || {};
  const s = r.crew.stats[id] = r.crew.stats[id] || {};
  s[key] = (s[key] || 0) + 1;
}

export const startDice = r => (r.crew && r.crew.start) || r.length || FULL;
/* what a lone house seat starts on: five and one more per player, or fewer in a short game */
export const houseStart = (players, len = FULL) => len === SHORT ? Math.max(3, players + 1) : 5 + players;

/* ---------------- who calls ---------------- */

/* A shuffled bag: everyone gets one go, in a random order, before anyone gets a second.
   Empty chairs are left out unless nobody has sat down at all. */
function callers(r){
  const pcs = crewOf(r), sat = pcs.filter(s => s.claimed || s.bot);
  return (sat.length ? sat : pcs).map(s => s.id);
}
function fillBag(r){
  const ok = callers(r);
  r.crew.bag = (r.crew.bag || []).filter(id => ok.includes(id));
  while (r.crew.bag.length < 2){
    const more = shuffle(ok.slice());
    const last = r.crew.bag.length ? r.crew.bag[r.crew.bag.length - 1] : r.crew.caller;
    if (more.length > 1 && more[0] === last) more.push(more.shift());     // never the same person twice running
    r.crew.bag = r.crew.bag.concat(more);
  }
}
export const nextCaller = r => ((r.crew && r.crew.bag) || [])[0] || null;

/* ---------------- turns ---------------- */

function toCrew(r){
  const c = r.crew;
  c.side = "crew"; c.turnNo = (c.turnNo || 0) + 1; c.signs = {};
  fillBag(r);
  c.caller = c.bag.shift();
  fillBag(r);
  r.turn = c.caller;
}
function toHouse(r){
  const c = r.crew, h = houseOf(r).filter(s => s.count > 0);
  c.side = "house"; c.turnNo = (c.turnNo || 0) + 1;
  c.houseAt = ((c.houseAt || 0) + 1) % h.length;
  r.turn = h[c.houseAt].id;
}

export function start(r){
  const len = r.length === SHORT ? SHORT : FULL;
  crewOf(r).forEach(s => { s.count = len; s.out = false; });
  const h = houseOf(r);
  h.forEach(s => { s.count = h.length > 1 ? len : houseStart(crewOf(r).length, len); s.out = false; });
  r.round = 0; r.log = []; r.winner = null; r.ending = null; r.back = null;
  r.crew = { start:len, side:"crew", turnNo:0, caller:null, bag:[], signs:{}, past:{}, caught:null, handed:{}, stats:{}, opener:"crew", houseAt:-1 };
  deal(r);
}

export function deal(r){
  r.seats.forEach(s => { s.dice = Array.from({ length:Math.max(0, s.count) }, d6); s.out = s.count <= 0; });
  r.bid = null; r.reveal = null; r.reveals = []; r.pokerFace = null;
  r.phase = "bidding"; r.round = (r.round || 0) + 1;
  r.crew.past = {}; r.crew.caught = null; r.crew.signs = {};
  log(r, `<b>Round ${r.round}</b>. ${pot(r)} dice on the table.`);
  (r.crew.opener === "house" ? toHouse : toCrew)(r);
}

/* Every action names the turn it was meant for, so a late or doubled tap does nothing. */
const live = (r, turnNo) => !!r && r.phase === "bidding" && !!r.crew && r.crew.turnNo === turnNo;

/* ---------------- signs ---------------- */

/* val: 1 to 6 for a face you hold, or "liar" for "he is lying" */
export function sign(r, turnNo, seatId, val){
  const s = seatOf(r, seatId);
  if (!live(r, turnNo) || r.crew.side !== "crew" || !s || s.kind !== "pc" || seatId === r.crew.caller) return false;
  if (val === "liar" ? !r.bid : !(val >= 1 && val <= 6)) return false;
  r.crew.signs = r.crew.signs || {};
  if (r.crew.signs[seatId] === val) delete r.crew.signs[seatId];
  else r.crew.signs[seatId] = val;
}

/* when the caller commits, the signs are done: file them, and the house notices one */
function closeSigns(r, spotted){
  const c = r.crew, ids = Object.keys(c.signs || {});
  c.past = c.past || {};
  ids.forEach(id => { c.past[id] = (c.past[id] || []).concat(c.signs[id]); stat(r, id, "signs"); });
  c.caught = null;
  if (spotted && ids.length){
    const id = ids[rnd(ids.length)];
    c.caught = { seat:id, val:c.signs[id] };
    const v = c.signs[id];
    log(r, `${r.opponent === "sinner" ? "He" : "The house"} catches <b>${esc(seatOf(r, id).name)}</b> signing <span class="lo">${v === "liar" ? (r.opponent === "sinner" ? "he is lying" : "the house is lying") : v + "s"}</span>.`);
  }
  c.signs = {};
}

/* ---------------- moves ---------------- */

export function bid(r, turnNo, count, face){
  if (!live(r, turnNo) || !beats(r.bid, count, face) || count < 1 || count > pot(r) || face < 1 || face > 6) return false;
  const s = seatOf(r, r.turn), crew = r.crew.side === "crew";
  r.bid = { count, face, by:s.id, side:r.crew.side };
  log(r, `<b>${esc(s.name)}</b> bids ${crew ? "for the crew: " : ""}<span class="hi">${count} &times; ${face}</span>`);
  if (crew){ stat(r, s.id, "calls"); closeSigns(r, true); toHouse(r); }
  else toCrew(r);
}

/* kind: "challenge" or "spot". Only the crew may call spot on. */
export function call(r, turnNo, kind){
  if (!live(r, turnNo) || !r.bid) return false;
  const crew = r.crew.side === "crew";
  if (kind === "spot" && !crew) return false;
  const who = seatOf(r, r.turn), bidder = seatOf(r, r.bid.by);
  const got = tally(r, r.bid.face), over = got < r.bid.count;
  const right = kind === "spot" ? got === r.bid.count : over;
  const loser = right ? (crew ? "house" : "crew") : (crew ? "crew" : "house");
  if (crew){
    const signs = r.crew.signs || {};
    if (kind === "challenge" && right) Object.keys(signs).forEach(id => { if (signs[id] === "liar") stat(r, id, "sniffed"); });
    stat(r, who.id, "calls"); if (right) stat(r, who.id, kind === "spot" ? "spots" : "caught");
    closeSigns(r, false);
  }
  r.reveal = { id:uid(), kind, challenger:who.id, bidder:bidder.id, face:r.bid.face, need:r.bid.count, got,
    overbid:over, spot:kind === "spot" && right, loser,
    hands:r.seats.filter(s => (s.dice || []).length).map(s => ({ id:s.id, name:s.name, dice:s.dice.slice() })) };
  r.phase = "reveal";
  const heal = r.reveal.spot && crewLives(r) < startDice(r);
  log(r, `<b>${esc(who.name)}</b> ${kind === "spot" ? "says spot on" : "calls liar"}. There ${got === 1 ? "was" : "were"} <b>${got}</b> &times; ${r.bid.face}. ` +
    (loser === "crew" ? `<span class="lo">The whole crew loses a die each.</span>`
                      : `<span class="hi">The house loses ${houseHit(r)} dice.${heal ? " The crew wins a die back." : ""}</span>`));
}

export const houseHit = r => { const h = houseOf(r).filter(s => s.count > 0); return h.length > 1 ? h.length : Math.min(HOUSE_LOSS, h.length ? h[0].count : 0); };

/* the dealer moves on from the reveal: pay for it, then deal again or finish */
export function next(r, revealId){
  if (!r || r.phase !== "reveal" || !r.reveal || r.reveal.id !== revealId || r.pokerFace) return false;
  const v = r.reveal;
  if (v.loser === "crew") crewOf(r).forEach(s => { s.count = Math.max(0, s.count - 1); });
  else {
    const h = houseOf(r).filter(s => s.count > 0), each = h.length > 1 ? 1 : HOUSE_LOSS;
    h.forEach(s => { s.count = Math.max(0, s.count - each); });
    if (v.spot) crewOf(r).forEach(s => { s.count = Math.min(startDice(r), s.count + 1); });
  }
  r.crew.opener = v.loser;
  if (!crewLives(r) || !houseDice(r)){
    const won = !houseDice(r);
    r.seats.forEach(s => { s.out = s.count <= 0; });
    r.phase = "over"; r.reveal = null; r.bid = null; r.winner = null;
    const who = won ? crewOf(r) : houseOf(r);
    r.ending = { kind:won ? "crewwin" : "crewlose", names:who.map(s => s.name) };
    log(r, won ? `<b>The crew takes the table.</b>` : `<b>The house takes the table.</b>`);
    return;
  }
  deal(r);
}

/* the caller hands the decision to a mate, once each per game */
export function handOver(r, turnNo, toId){
  if (!live(r, turnNo) || r.crew.side !== "crew" || toId === r.crew.caller || !crewOf(r).some(s => s.id === toId)) return false;
  r.crew.handed = r.crew.handed || {};
  if (r.crew.handed[r.crew.caller]) return false;
  r.crew.handed[r.crew.caller] = true;
  setCaller(r, turnNo, toId);
}
export function setCaller(r, turnNo, toId){
  if (!live(r, turnNo) || r.crew.side !== "crew" || toId === r.crew.caller || !crewOf(r).some(s => s.id === toId)) return false;
  const from = seatOf(r, r.crew.caller), to = seatOf(r, toId);
  const i = (r.crew.bag || []).indexOf(toId);
  if (i >= 0) r.crew.bag[i] = r.crew.caller;               // swap their places, so nobody loses a go
  r.crew.caller = r.turn = toId;
  if (r.crew.signs) delete r.crew.signs[toId];
  fillBag(r);
  log(r, `<b>${esc(from ? from.name : "?")}</b> hands the call to <b>${esc(to.name)}</b>.`);
}

/* ---------------- cheats ---------------- */

const left = (s, id) => { const t = s && s.traits && s.traits[id]; return t ? t.cap - t.used : 0; };
const spend = (r, s, id) => { s.traits[id].used++; stat(r, s.id, "cheats"); };

/* Poker Face answers his challenge after the dice are shown. It only matters if the crew was caught out. */
export const pokerOpen = r => r.phase === "reveal" && !!r.reveal && r.reveal.loser === "crew" &&
  r.reveal.kind === "challenge" && (seatOf(r, r.reveal.bidder) || {}).kind === "pc" && !r.pokerFace && !r.reveal.pfTried;

export function cheat(r, seatId, id, arg){
  const s = seatOf(r, seatId);
  if (!r || !s || !r.crew || left(s, id) <= 0) return false;
  if (id === "poker"){
    if (!pokerOpen(r)) return false;
    r.pokerFace = { by:seatId }; spend(r, s, id);
    log(r, `<b>${esc(s.name)}</b> plays <span class="hi">Poker Face</span>.`);
    return;
  }
  if (r.phase !== "bidding" || !(s.dice || []).length) return false;
  if (id === "fated"){ s.dice = s.dice.map(d6); }
  else if (id === "deft" || id === "daring"){
    const now = s.dice, want = arg || [], n = now.filter((d, i) => d !== want[i]).length;
    if (want.length !== now.length || want.some(d => !(d >= 1 && d <= 6)) || !n || (id === "deft" && n > 1)) return false;
    s.dice = want.slice();
  }
  else if (id === "hardread"){
    const t = seatOf(r, arg);
    if (!t || t.kind !== "npc" || !(t.dice || []).length) return false;
    r.reveals = (r.reveals || []).concat({ to:seatId, from:t.id, dice:t.dice.slice() });
  }
  else if (id === "sly"){
    r.reveals = (r.reveals || []).concat({ to:"crew", from:seatId, dice:s.dice.slice() });
  }
  else return false;
  spend(r, s, id);
  const say = { fated:"calls <span class='hi'>Fated Luck</span> and rerolls.", deft:"uses <span class='hi'>Deft Hands</span>.",
    daring:"uses <span class='hi'>Daring Dicer</span>.", hardread:"takes a <span class='hi'>Hard Read</span> on the house.",
    sly:"makes a <span class='hi'>Sly Reveal</span> to the crew." }[id];
  log(r, `<b>${esc(s.name)}</b> ${say}`);
}
export function pokerResult(r, won){
  if (!r || !r.pokerFace || r.phase !== "reveal") return false;
  const s = seatOf(r, r.pokerFace.by);
  r.pokerFace = null; r.reveal.pfTried = true;
  if (!won){ log(r, `<span class="lo">He does not believe it.</span>`); return; }
  stat(r, s.id, "faced");
  log(r, `<span class="hi">He believes it. Nobody loses a die.</span>`);
  r.crew.opener = "crew";
  deal(r);
}
export function redeal(r){
  if (!r || r.phase !== "bidding") return false;
  r.round--; deal(r);
}

/* ---------------- how the house thinks ---------------- */

const LF = [0]; for (let i = 1; i < 120; i++) LF[i] = LF[i - 1] + Math.log(i);
export function atLeast(n, p, k){
  if (k <= 0) return 1; if (k > n) return 0;
  let s = 0;
  for (let i = k; i <= n; i++) s += Math.exp(LF[n] - LF[i] - LF[n - i] + i * Math.log(p) + (n - i) * Math.log(1 - p));
  return Math.min(1, s);
}

/* What a house seat would do, using only what it can know: its own dice, how many
   others there are, the bids it has heard and the one sign it caught.
   Two house seats play as partners and know each other's dice (they signal). */
export function advise(r){
  const me = seatOf(r, r.turn);
  if (!me || me.kind !== "npc") return null;
  const mine = houseOf(r).flatMap(s => s.dice || []), other = pot(r) - mine.length, b = r.bid, c = r.crew.caught;
  const hint = f => (b && b.side === "crew" && b.face === f ? 1 : 0) + (c && c.val === f ? 1 : 0);
  const p = (count, face) => atLeast(other, face === 1 ? 1/6 : 1/3, count - counts(mine, face) - hint(face));
  const opts = [];
  for (let f = 2; f <= 6; f++){
    const low = b ? (f > b.face ? b.count : b.count + 1) : Math.max(1, Math.round(counts(mine, f) + other / 5));
    for (let n = low; n < low + 3 && n <= pot(r); n++) opts.push({ count:n, face:f, p:p(n, f), own:counts(mine, f) });
  }
  // his habit: his own most common number, pushed one higher than he needs to
  opts.forEach(o => { o.s = o.p + o.own * .04; });
  opts.sort((x, y) => y.s - x.s);
  const safe = opts[0] || null;
  const bold = safe && opts.filter(o => (o.count > safe.count || (o.count === safe.count && o.face > safe.face)) && o.p > .2)
    .sort((x, y) => (y.own - x.own) || (y.p - x.p))[0] || null;
  const truth = b ? p(b.count, b.face) : 1;
  const callIt = !!b && (!safe || (1 - truth) > safe.p * 1.05);
  return { safe, bold, truth, callIt, own:b ? counts(mine, b.face) : 0, caught:c || null };
}

/* ---------------- playing without a person ---------------- */

/* The house's move, picked for you. Mostly steady, sometimes pushy, and now and then it
   calls a bid it only half doubts, so it cannot be read like a machine. */
export function houseMove(r){
  const a = advise(r); if (!a) return null;
  const x = Math.random();
  if (r.bid && (!a.safe || (a.callIt ? x < .88 : a.truth < .5 && x < .12))) return { call:true };
  const m = a.bold && Math.random() < .3 ? a.bold : a.safe;
  return { count:m.count, face:m.face };
}
export function playHouse(r, turnNo){
  if (!live(r, turnNo) || r.crew.side !== "house") return false;
  const m = houseMove(r);
  return m.call ? call(r, turnNo, "challenge") : bid(r, turnNo, m.count, m.face);
}

const bestFace = dice => [2,3,4,5,6].map(f => [counts(dice, f) + Math.random() * .5, f]).sort((a, b) => b[0] - a[0])[0][1];

/* A computer crewmate signs what it has most of, or that the bid is a lie. It sees only its own dice. */
export function botSigns(r, turnNo){
  if (!live(r, turnNo) || r.crew.side !== "crew") return false;
  const todo = crewOf(r).filter(s => s.bot && s.id !== r.crew.caller && !(r.crew.signs || {})[s.id]);
  if (!todo.length) return false;
  todo.forEach(s => sign(r, turnNo, s.id, r.bid && !counts(s.dice, r.bid.face) && r.bid.count > pot(r) * .36 ? "liar" : bestFace(s.dice)));
}
/* and when it is the caller it goes on its own dice, the signs, and anything shown to the whole crew */
export function crewMove(r){
  const me = seatOf(r, r.crew.caller), b = r.bid, total = pot(r), signs = Object.values(r.crew.signs || {}), each = me.dice.length;
  const known = me.dice.concat(...(r.reveals || []).filter(v => v.to === "crew" && v.from !== me.id).map(v => v.dice)), other = total - known.length;
  const p = (count, f) => {
    let k = count - counts(known, f) - each * (.2 * signs.filter(v => v === f).length - .05 * signs.filter(v => v !== f && v !== "liar").length);
    if (b && b.face === f) k += each / 3 * signs.filter(v => v === "liar").length - (b.side === "house" ? .8 : 0);
    const a = Math.floor(k); return (1 - k + a) * atLeast(other, 1/3, a) + (k - a) * atLeast(other, 1/3, a + 1);
  };
  let best = null;
  for (let f = 2; f <= 6; f++){
    const n = b ? (f > b.face ? b.count : b.count + 1) : Math.max(1, Math.round(total / 5)), q = n <= total ? p(n, f) : -1;
    if (q >= 0 && (!best || q > best.p)) best = { count:n, face:f, p:q };
  }
  return b && (!best || 1 - p(b.count, b.face) > best.p) ? { call:true } : best;
}
export function playBot(r, turnNo){
  const s = live(r, turnNo) && r.crew.side === "crew" && seatOf(r, r.crew.caller);
  if (!s || !s.bot) return false;
  const m = crewMove(r);
  return m.call ? call(r, turnNo, "challenge") : bid(r, turnNo, m.count, m.face);
}
/* people the caller is still waiting on */
export const unsigned = r => crewOf(r).filter(s => s.claimed && !s.bot && s.id !== r.crew.caller && !(r.crew.signs || {})[s.id]);
