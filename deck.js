/* ===========================================================
   The Hexed Deck: Sassafras plays three hands, the other three
   help, and the dealer has one button. Each person has their own
   screen. The rules are in deck-rules.js, the words in
   deck-text.js. The room lives in the same Firebase path as the
   other games, marked game:"deck".
   =========================================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, onValue, get, runTransaction }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";
import { sfx } from "./sfx.js?v=8";
import { avatarHTML, dealerOf, markDealer } from "./cast.js?v=8";
import { TEXT } from "./deck-text.js?v=8";
import { RAIL, newGame, tidy, evalHand, draw, stake, answerShadow, job, next, press, forHer } from "./deck-rules.js?v=8";

const PEOPLE = { sass:"Sassafras", ...RAIL };
const LS = { me:"dmh.deckme", room:"dmh.deckroom" };
const GLYPH = { S:"♠", H:"♥", D:"♦", C:"♣" };
const HAND = `<svg class="hx-hand" viewBox="0 0 120 190" aria-hidden="true"><path d="M44 188C40 150 20 132 10 104 4 88 14 82 22 94L36 114 26 34C24 18 36 16 39 32L50 92 50 12C50-2 63-2 64 12L67 92 80 24C83 10 95 13 93 28L82 100 100 62C107 50 117 56 112 69L92 124C86 144 84 164 86 188Z"/></svg>`;

let db = null, roomRef = null, room = null, code = null, last = null;
let isDealer = false, hidden = false, asking = "", tab = "", feltKey = "", seen = {};
const sel = new Set();

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} return null; };
/* only touch the page when something changed, so a button is never swapped out under a finger */
const put = (id, html) => { const el = $(id); if (el._h !== html){ el._h = html; el.innerHTML = html; } };

const me = store(LS.me) || Math.random().toString(36).slice(2, 11);
store(LS.me, me);

function toast(msg){
  const t = $("toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("on"), 2600);
}

/* every tap is a transaction on the latest table. fn returns false when it no longer applies. */
async function act(fn){
  try {
    await runTransaction(roomRef, cur => {
      if (!cur) return cur;
      return fn(tidy(cur)) === false ? undefined : JSON.parse(JSON.stringify(cur));
    }, { applyLocally:false });
  } catch (e){ console.warn(e); toast("Could not reach the table. Check your connection."); }
}
/* the point in the game a button was drawn for: a second tap, or a late one, does nothing */
const at = s => [s.phase, s.beat, s.hand, s.throws, s.soul].join();
const step = fn => { const was = at(room); return act(s => at(s) === was ? fn(s) : false); };

/* ---------------- the table ---------------- */

const mine = () => Object.keys(PEOPLE).filter(k => room.seats[k] === me);

function cardHTML(c, cls, attrs){
  if (!c) return `<div class="pc back ${cls}" ${attrs}></div>`;
  const r = c[0] === "T" ? "10" : c[0], g = GLYPH[c[1]];
  return `<div class="pc${"HD".includes(c[1]) ? " red" : ""} ${cls}" ${attrs}><span class="idx">${r}<b>${g}</b></span><span class="ctr">${g}</span><span class="idx b">${r}<b>${g}</b></span></div>`;
}
/* a card only moves when its slot shows something new: dealt, turned over, or changed by the shadow */
function rowHTML(id, cards, up, pick, delay){
  const five = cards.length ? cards : [null, null, null, null, null], tag = "#" + room.hand, old = seen[id] || [];
  const now = five.map(c => (c ? up ? c : "back" : "none") + tag);
  const html = five.map((c, i) => {
    const move = old[i] === now[i] || !c ? "" : old[i] === "back" + tag ? "turn" : up && old[i] && old[i].endsWith(tag) && room.beat !== "play" ? "shadein" : "dealt";
    return cardHTML(up ? c : null, `${move} ${pick ? "pick" : ""} ${pick && sel.has(i) ? "sel" : ""}`, `data-i="${i}" style="animation-delay:${delay + i * 90}ms"`);
  }).join("");
  seen[id] = now;
  return `<div class="pk-row">${html}</div>`;
}
function renderFelt(who){
  const sass = who === "sass", open = room.beat === "show" || room.beat === "end", on = room.hero.length > 0;
  const cards = sass && room.alt ? room.alt : room.hero, pick = sass && room.beat === "play" && room.throws > 0;
  const key = JSON.stringify([who, open, open || sass ? cards : on, open ? room.house : 0, room.hand, room.beat === "shadow", pick && [...sel], room.stake, room.beat === "stake", room.extra]);
  if (key === feltKey) return;
  feltKey = key;
  const S = TEXT.stakes, bet = S.two[room.stake];
  const stakes = !room.hand || room.beat === "sit" ? "Three hands. The last one is for " + S.three
    : room.beat === "stake" ? "What will she bet?" : "For " + (room.beat === "staked" || room.hand === 2 ? bet && bet.bet : room.hand === 1 ? S.one : S.three);
  $("felt").innerHTML = `<section class="pk-felt">
    <div class="pk-side"><div class="pk-who"><span class="av pic npc"><img src="img/ferryman.webp" alt="" draggable="false"></span><span class="eyebrow">The dealer</span></div>
      ${rowHTML("house", room.house, open, false, 0)}<p class="pk-rank late">${open && on ? evalHand(room.house).name : ""}</p></div>
    <div class="pk-mid">${esc(stakes)}</div>
    <div class="pk-side"><p class="pk-rank ${sass ? "" : "late"}">${on && (sass || open) ? evalHand(cards).name + (room.extra && open ? ", and one more" : "") : ""}</p>
      ${rowHTML("hero", cards, sass || open, pick, open ? 900 : 0)}
      ${room.extra && open ? `<div class="pk-row late">${cardHTML(room.extra, "sm dead", "")}</div>` : ""}
      <div class="pk-who">${avatarHTML("Sassafras")}<span class="eyebrow">Sassafras</span></div></div>
    ${!sass && room.beat === "shadow" ? HAND : ""}</section>`;
}

/* ---------------- each person's card ---------------- */

const btn = (label, a, cls = "", more = "") => `<button class="btn ${cls}" data-a="${a}" ${more}>${label}</button>`;

function sassHTML(){
  const b = room.beat, S = TEXT.stakes, W = TEXT.shadow;
  if (b === "play" && room.throws) return `<p class="hint">Tap up to three cards to throw back, then draw.</p><div class="hx-stack">${btn(sel.size ? "Throw back " + sel.size : "Keep all five", "draw", "primary")}</div>`;
  if (b === "stake") return `<p class="hint">${esc(room.soul ? "The dealer shakes its head. " + S.refused.line : S.ask)}</p><div class="hx-stack">
    ${Object.entries(S.two).map(([k, x]) => btn(esc(x.button), "stake", "", `data-v="${k}"`)).join("")}
    ${btn(esc(S.refused.button), "stake", "", `data-v="refused" ${room.soul ? "disabled" : ""}`)}</div>`;
  if (b === "shadow") return `<p class="hx-big">${esc(W.hers)}</p><div class="hx-stack">${btn(esc(W.keep), "keep", "primary")}${btn(esc(W.back), "back")}</div>`;
  if (b === "end") return `<p class="hx-big">${esc(TEXT.won)}</p>`;
  return `<p class="hint">${b === "sit" ? "The chair is pulled out for you." : b === "staked" ? "Tell them what it is about. Only that." : b === "show" ? "The cards are over." : "Your draw is made. Wait for the dealer."}</p>`;
}
function railHTML(k){
  const J = TEXT.jobs, notes = room.notes[k].map(t => `<div class="note mag"><b>Only you know this</b>${esc(t)}</div>`).join("");
  if (room.used[k]) asking = "";
  if (room.beat === "shadow") return notes + `<p class="hx-big">${esc(TEXT.shadow.theirs)}</p>`;
  if (room.used[k]) return notes + `<p class="hint">You have done your part: ${esc(J[room.used[k]].name.toLowerCase())}.</p>`;
  if (room.beat === "end") return notes + `<p class="hint">The deck is hers.</p>`;
  const free = j => !Object.values(room.used).includes(j);
  if (asking && free(asking) && room.beat === "play"){
    const x = J[asking];
    return `<p class="hint">Roll ${esc(x.check)} in D&amp;D Beyond. You need ${x.dc} or more.</p><div class="hx-stack">
      ${btn(x.dc + " or more", "roll", "primary", `data-v="1"`)}${btn("Under " + x.dc, "roll")}${btn("Go back", "ask", "ghost", `data-v=""`)}</div>`;
  }
  return `<p class="hint">${room.beat === "play" ? "You can do one thing for her, once in the whole game." : "You can do one thing for her while a hand is being played."}</p><div class="hx-stack">
    ${Object.entries(J).map(([j, x]) => btn(`<b>${esc(x.name)}</b><small>${free(j) ? esc(x.check + ". " + x.gives) : esc(RAIL[Object.keys(room.used).find(w => room.used[w] === j)]) + " did this"}</small>`,
      "ask", "hx-job", `data-v="${j}" ${free(j) && room.beat === "play" ? "" : "disabled"}`)).join("")}</div>`;
}
function dealerHTML(){
  if (hidden) return `<div><p class="small">Your notes are hidden, so this screen is safe to share.</p><div class="row">${btn("Show my notes", "hide", "ghost")}</div></div>`;
  const n = next(room), jobs = Object.keys(RAIL).map(k => `${RAIL[k]}: ${room.used[k] ? TEXT.jobs[room.used[k]].name.toLowerCase() : "nothing yet"}`).join(". ");
  const cards = room.beat === "shadow" ? "She is looking at aces and eights." : "";
  return `<div><div><p>${esc(n.say)}</p><p class="small">${esc(cards || jobs + ".")}</p></div>
    <div class="row">${btn(esc(n.t), "go", "primary", n.wait ? "disabled" : "")}${n.wait && !n.over ? btn("Do it for her", "forher") : ""}
    ${btn("Hide", "hide", "ghost sm")}${btn(n.over ? "Play again" : "Start over", "lobby", "ghost sm")}</div></div>`;
}

/* ---------------- screens ---------------- */

function show(v){ for (const x of ["wait", "lobby", "table"]) $("view-" + x).hidden = x !== v; }

function renderLobby(){
  show("lobby"); $("dm").hidden = true; feltKey = ""; seen = {}; sel.clear(); asking = "";
  $("lobbyCode").textContent = code;
  put("chairs", Object.entries(PEOPLE).map(([k, n]) => {
    const own = room.seats[k] === me, taken = room.seats[k] && !own;
    return `<li><button class="chair${own ? " mine" : ""}${taken ? " taken" : ""}" data-a="sit" data-k="${k}" ${taken ? "disabled" : ""}>${avatarHTML(n)}
      <span><span class="nm">${n}</span><span class="st">${own ? "you, tap to leave" : taken ? "taken" : k === "sass" ? "free, plays the cards" : "free"}</span></span></button></li>`;
  }).join(""));
  $("lobbyHint").textContent = "Sassafras plays. The other three help her. One person can take more than one seat.";
  $("dealerLobby").hidden = !isDealer;
  const empty = Object.keys(PEOPLE).filter(k => !room.seats[k]).map(k => PEOPLE[k]);
  $("dealerHint").textContent = empty.length ? `Still free: ${empty.join(", ")}. You can start anyway.` : "Everyone is here.";
}
function render(){
  if (!room) return show("wait");
  document.body.classList.toggle("hx-dealer", isDealer);
  if (room.phase === "lobby") return renderLobby();
  show("table");
  const seats = mine();
  if (!seats.includes(tab)) tab = seats[0] || "";
  if (!room.throws || room.beat !== "play") sel.clear();
  put("tabs", seats.length > 1 ? seats.map(k => btn(PEOPLE[k], "tab", "sm" + (k === tab ? " on" : ""), `data-k="${k}"`)).join("") : "");
  $("tabs").hidden = seats.length < 2;
  renderFelt(tab);
  $("mine").hidden = !tab && isDealer;
  put("mine", `<h2>${tab ? PEOPLE[tab] : "Watching"}</h2><div class="body">${tab === "sass" ? sassHTML() : tab ? railHTML(tab) : `<p class="hint">${room.beat === "shadow" ? esc(TEXT.shadow.theirs) : "Sassafras is playing the dealer for its deck."}</p>`}</div>`);
  // her own list leaves out the shadow: she has to hear about it from the others
  const log = room.log.filter(l => tab !== "sass" || l !== TEXT.shadow.log);
  put("log", log.slice(-9).reverse().map(l => `<li>${esc(l)}</li>`).join(""));
  $("dm").hidden = !isDealer;
  if (isDealer) put("dm", dealerHTML());
}

/* ---------------- sound ---------------- */

function sounds(a, b){
  if (!a) return;
  if (b.phase === "lobby"){ if (Object.keys(b.seats).length > Object.keys(a.seats).length) sfx.sit(); return; }
  if (b.hand !== a.hand && b.beat === "play") return sfx.cards();
  if (b.beat !== a.beat){
    if (b.beat === "shadow") return tab === "sass" ? sfx.draw() : sfx.shadow();
    if (b.beat === "staked") return sfx.bid();
    if (b.beat === "end") return sfx.over();
    if (b.beat === "show"){ sfx.reveal(); setTimeout(() => b.result === "house" ? sfx.lose() : sfx.bid(), 1900); return; }
  }
  if (b.throws < a.throws) return sfx.draw();
  if (Object.keys(b.used).length > Object.keys(a.used).length) return sfx.trait();
  if (b.soul && !a.soul) sfx.challenge();
}

/* ---------------- taps ---------------- */

document.addEventListener("click", e => {
  if (!room) return;
  const card = e.target.closest(".pick"), b = e.target.closest("[data-a]");
  if (card){
    const i = +card.dataset.i;
    if (sel.has(i)) sel.delete(i); else if (sel.size < 3) sel.add(i); else return toast("Three at most.");
    sfx.pick(); return render();
  }
  if (!b || b.disabled) return;
  const { a, k, v } = b.dataset, as = tab, own = (who, fn) => step(s => s.seats[who] === me ? fn(s) : false);
  if (a === "sit") act(s => { if (s.seats[k] === me) delete s.seats[k]; else if (s.seats[k]) return false; else s.seats[k] = me; });
  if (a === "tab"){ tab = k; asking = ""; seen = {}; render(); }
  if (a === "ask"){ asking = v; render(); }
  if (a === "roll"){ const j = asking; asking = ""; act(s => s.seats[as] === me ? job(s, as, j, !!v) : false); }
  if (a === "draw"){ const idx = [...sel].sort(); own("sass", s => draw(s, idx)); }
  if (a === "stake") own("sass", s => stake(s, v));
  if (a === "keep" || a === "back") own("sass", s => answerShadow(s, a === "keep"));
  if (!isDealer) return;
  if (a === "hide"){ hidden = !hidden; render(); }
  if (a === "go") step(s => press(s));
  if (a === "forher") step(s => forHer(s));
  if (a === "open" || a === "openlast") act(s => { if (s.phase !== "lobby") return false; s.phase = "table"; if (a === "openlast") s.hand = 2; });
  if (a === "empty") act(s => { s.seats = { house:"dealer" }; });
  if (a === "lobby"){
    if (room.beat !== "end" && b.dataset.sure !== "1"){ b.dataset.sure = "1"; b.textContent = "Tap again to start over"; setTimeout(() => { b.dataset.sure = ""; b.textContent = "Start over"; }, 3500); return; }
    act(s => { const seats = s.seats; for (const x of Object.keys(s)) delete s[x]; Object.assign(s, newGame(), { seats }); });
  }
});
$("btnCopy").onclick = async () => {
  const url = new URL(location.href); url.search = "?t=" + code;
  try { await navigator.clipboard.writeText(url.toString()); toast("Link copied. Send it to the table."); } catch { toast(url.toString()); }
};
$("btnSound").textContent = sfx.label();
$("btnSound").onclick = () => { sfx.cycle(); $("btnSound").textContent = sfx.label(); sfx.unlock(); sfx.flip(); };
document.addEventListener("pointerdown", () => sfx.unlock(), { once:true });
sfx.setTheme("poker");

/* ---------------- connecting ---------------- */

const lost = msg => { $("waitNote").textContent = msg; room = null; render(); };

function attach(c){
  code = c; roomRef = ref(db, "rooms/" + c); isDealer = dealerOf(c); store(LS.room, c);
  const url = new URL(location.href);
  if (url.searchParams.get("dealer")){ markDealer(c); isDealer = true; }   // the way back in for a dealer on a new device
  url.search = "?t=" + c; history.replaceState(null, "", url);
  onValue(roomRef, snap => {
    const v = snap.val();
    if (!v || v.game !== "deck") return lost("That table is not there any more.");
    const was = last;
    room = tidy(v); last = JSON.parse(JSON.stringify(room));
    try { sounds(was, room); } catch (e){ console.warn("sound", e); }
    render();
  }, () => toast("Lost the table. Reload to reconnect."));
}
async function boot(){
  try { db = getDatabase(initializeApp(firebaseConfig)); } catch { return lost("Firebase has not been set up yet. See the README."); }
  const q = new URLSearchParams(location.search);
  if (q.get("new")){
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZ", c = Array.from({ length:4 }, () => A[Math.floor(Math.random() * A.length)]).join("");
    const res = await runTransaction(ref(db, "rooms/" + c), cur => cur ? undefined : JSON.parse(JSON.stringify(newGame())), { applyLocally:false });
    if (!res.committed) return boot();   // that code was in use: try another
    markDealer(c); return attach(c);
  }
  const c = (q.get("t") || store(LS.room) || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  if (c.length !== 4) return lost("Open the link your dealer sent you.");
  if ((await get(ref(db, "rooms/" + c))).exists()) attach(c); else lost("No table with that code.");
}
boot().catch(e => { console.warn(e); lost("Could not reach the table. Check your connection."); });
