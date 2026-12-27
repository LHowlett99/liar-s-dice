/* ===========================================================
   The Hexed Deck: three hands of five-card draw. Rules only, no
   screens. The words are in deck-text.js. Every action takes the
   table and changes it, and returns false if it is not allowed.
   =========================================================== */

import { TEXT } from "./deck-text.js?v=8";

const RANKS = "23456789TJQKA";
const DEAD = ["AS", "AC", "8S", "8C", "JD"];
const ONE = { 2:"Deuce", 3:"Three", 4:"Four", 5:"Five", 6:"Six", 7:"Seven", 8:"Eight", 9:"Nine", 10:"Ten", 11:"Jack", 12:"Queen", 13:"King", 14:"Ace" };
const many = v => ONE[v] === "Six" ? "Sixes" : ONE[v] + "s";
const SUIT = { S:"spades", H:"hearts", D:"diamonds", C:"clubs" };
const rv = c => RANKS.indexOf(c[0]) + 2;
const cardName = c => `${ONE[rv(c)]} of ${SUIT[c[1]]}`;
export const RAIL = { ryn:"Ryn", fizz:"Fizzwick", maple:"Sister Maple" };

export function evalHand(cards){
  const vals = cards.map(rv).sort((a, b) => b - a), n = {};
  vals.forEach(v => { n[v] = (n[v] || 0) + 1; });
  const g = Object.keys(n).map(v => [+v, n[v]]).sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const flush = cards.every(c => c[1] === cards[0][1]), top = g[0][0];
  let run = 0;
  if (g.length === 5) run = vals[0] - vals[4] === 4 ? vals[0] : vals.join() === "14,5,4,3,2" ? 5 : 0;
  const dead = DEAD.slice(0, 4).every(c => cards.includes(c));
  const cat = dead ? 9 : run && flush ? 8 : g[0][1] === 4 ? 7 : g[0][1] === 3 && g[1][1] === 2 ? 6 : flush ? 5 : run ? 4
    : g[0][1] === 3 ? 3 : g[0][1] === 2 && g[1][1] === 2 ? 2 : g[0][1] === 2 ? 1 : 0;
  const name = [`${ONE[top]} high`, `Pair of ${many(top)}`, `Two pair, ${many(top)} and ${g[1] ? many(g[1][0]) : ""}`, `Three ${many(top)}`,
    `Straight, ${ONE[run]} high`, `Flush, ${ONE[top]} high`, `Full house, ${many(top)} over ${g[1] ? many(g[1][0]) : ""}`, `Four ${many(top)}`,
    run === 14 ? "Royal flush" : `Straight flush, ${ONE[run]} high`, "The Dead Man's Hand"][cat];
  return { key:[cat].concat(cat === 8 || cat === 4 ? [run] : g.map(x => x[0])), name, dead };
}
function compare(a, b){
  const x = evalHand(a).key, y = evalHand(b).key;
  for (let i = 0; i < Math.max(x.length, y.length); i++){ const d = (x[i] || 0) - (y[i] || 0); if (d) return Math.sign(d); }
  return 0;
}

export function newGame(){
  return tidy({ v:4, game:"deck", phase:"lobby", seats:{ house:"dealer" }, beat:"sit", hand:0, log:[TEXT.opening] });
}
/* the database drops empty lists and nulls, so put them back before anything reads them */
export function tidy(s){
  s.seats = s.seats || {}; s.used = s.used || {}; s.log = s.log || []; s.notes = s.notes || {};
  for (const k of ["hero", "house", "deck"]) s[k] = s[k] || [];
  for (const k of ["alt", "result", "extra", "kept"]) if (s[k] === undefined) s[k] = null;
  for (const k of Object.keys(RAIL)) s.notes[k] = s.notes[k] || [];
  s.throws = s.throws || 0; s.stake = s.stake || ""; s.soul = !!s.soul;
  return s;
}

function deal(s, rnd){
  const d = [];
  s.hand++;
  // the shadow's cards are already missing from the last deck, so no card can turn up twice
  for (const r of RANKS) for (const x of "SHDC") if (s.hand < 3 || !DEAD.includes(r + x)) d.push(r + x);
  for (let i = d.length - 1; i > 0; i--){ const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  s.hero = d.splice(0, 5); s.house = d.splice(0, 5); s.deck = d;
  s.throws = 1; s.alt = null; s.result = null; s.extra = null; s.beat = "play";
  s.log.push(`Hand ${s.hand}. Five cards each.`);
}

/* Sassafras */
export function draw(s, idx){
  if (s.beat !== "play" || !s.throws || idx.length > 3) return false;
  idx.forEach(i => { s.hero[i] = s.deck.shift(); });
  s.throws--;
  s.log.push(idx.length ? `Sassafras throws back ${idx.length}.` : "Sassafras keeps her cards.");
}
export function stake(s, what){
  if (s.beat !== "stake") return false;
  if (what === "refused"){ s.soul = true; s.log.push("Sassafras makes a bet. The dealer shakes its head."); return; }
  if (!TEXT.stakes.two[what]) return false;
  s.stake = what;
  s.log.push(`Sassafras bets ${TEXT.stakes.two[what].bet}.`);
  s.beat = "staked";
}
export function answerShadow(s, keep){
  if (s.beat !== "shadow") return false;
  if (keep) s.hero = s.alt; else s.log.push(TEXT.shadow.backLog);
  s.alt = null; s.kept = keep;
  showdown(s);
}

/* the other three: one job each, one go, and each job is only done once */
export function job(s, who, what, passed){
  if (s.used[who] || Object.values(s.used).includes(what) || s.beat !== "play") return false;
  const J = TEXT.jobs[what];
  if (!J || !RAIL[who]) return false;
  s.used[who] = what;
  const say = (k, t) => s.notes[k].push(t);
  if (what === "read"){
    const n = {}; s.house.forEach(c => { n[c[0]] = (n[c[0]] || 0) + 1; });
    const c = s.house.slice().sort((a, b) => n[b[0]] - n[a[0]] || rv(b) - rv(a))[0];
    say(who, passed ? J.pass.replace("{card}", cardName(c)) : J.fail);
    s.log.push(`${RAIL[who]} ${J.done}`);
  } else if (what === "crowd"){
    if (passed) s.throws++;
    s.log.push(`${RAIL[who]} ${passed ? J.done : J.fail}`);
  } else {
    say(who, !passed ? J.fail : s.hand < 3 ? J.pass : J.passLast);
    s.log.push(`${RAIL[who]} ${J.done}`);
  }
}

function houseDraw(s){
  const n = {}; s.house.forEach(c => { n[c[0]] = (n[c[0]] || 0) + 1; });
  const best = Math.max(...s.house.map(rv)), pairs = Object.values(n).some(x => x > 1), made = evalHand(s.house).key[0] >= 4;
  let k = 0;
  s.house = s.house.map(c => made || (pairs ? n[c[0]] > 1 : rv(c) === best) ? c : (k++, s.deck.shift()));
  s.log.push(k ? `The dealer draws ${k}.` : "The dealer keeps its cards.");
}
function showdown(s){
  const c = compare(s.hero, s.house);
  s.result = c > 0 ? "hero" : c < 0 ? "house" : "tie";
  if (s.hand === 3 && s.result !== "hero"){ s.extra = "AS"; s.log.push(TEXT.shadow.extra); s.result = "hero"; }
  else s.log.push(s.result === "hero" ? "Sassafras wins the hand." : s.result === "house" ? "The dealer wins the hand." : "Neither hand beats the other.");
  s.beat = "show";
}

/* the DM's one button. Returns what it would do next; press() does it. */
export function next(s){
  const Y = TEXT.you, bet = TEXT.stakes.two[s.stake] || {};
  if (s.beat === "sit") return { t:s.hand ? "Deal the last hand" : "Deal the first hand", say:s.hand ? Y.skip : Y.sit.replace("{one}", TEXT.stakes.one) };
  if (s.beat === "stake") return { wait:true, t:"Waiting for Sassafras's stake", say:s.soul ? `\u201c${TEXT.stakes.refused.line}\u201d Then wait for another stake.` : Y.ask };
  if (s.beat === "staked") return { t:"Deal the second hand", say:bet.after };
  if (s.beat === "play" && s.throws) return { wait:true, t:"Waiting for Sassafras to draw", say:Y.draw };
  if (s.beat === "play") return s.hand === 3 ? { t:"Let the shadow move", say:Y.move } : { t:"Turn the cards over", say:Y.turn };
  if (s.beat === "shadow") return { wait:true, t:"Waiting for Sassafras to choose", say:Y.wait };
  if (s.beat === "show" && s.hand === 1) return { t:"Push her coins back", say:Y.afterOne };
  if (s.beat === "show" && s.hand === 2) return { t:"Cut the thread and deal the last hand", say:s.result === "house" ? bet.lose : bet.win };
  if (s.beat === "show") return { t:"Push the deck across", say:Y.afterThree };
  return { wait:true, over:true, t:"The deck is hers", say:Y.end };
}
/* when her player is away or stuck, the dealer can take her turn: a sensible draw, the first stake, the shadow's cards */
export function forHer(s){
  if (s.beat === "stake") return stake(s, Object.keys(TEXT.stakes.two)[0]);
  if (s.beat === "shadow") return answerShadow(s, true);
  if (s.beat !== "play" || !s.throws) return false;
  const n = {}; s.hero.forEach(c => { n[c[0]] = (n[c[0]] || 0) + 1; });
  const low = s.hero.map((c, i) => i).filter(i => n[s.hero[i][0]] < 2).sort((a, b) => rv(s.hero[a]) - rv(s.hero[b])).slice(0, 3);
  return draw(s, evalHand(s.hero).key[0] >= 4 ? [] : low);
}
export function press(s, rnd = Math.random){
  if (next(s).wait) return false;
  if (s.beat === "sit" || s.beat === "staked") deal(s, rnd);
  else if (s.beat === "play"){
    houseDraw(s);
    if (s.hand === 3){ s.beat = "shadow"; s.alt = DEAD.slice(); s.log.push(TEXT.shadow.log); }
    else showdown(s);
  }
  else if (s.hand === 1){ s.beat = "stake"; s.hero = []; s.house = []; }
  else if (s.hand === 2) deal(s, rnd);
  else { s.beat = "end"; s.log.push("The dealer pushes the deck across to Sassafras."); }
}
