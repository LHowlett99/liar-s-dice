/* ===========================================================
   Liar's Dice at the Dead Man's Hand
   Firebase Realtime Database backs one document per table.
   Every device renders from that document; only the seat you
   claimed shows its own dice.
   =========================================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, onValue, set, get, runTransaction }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";
import { sfx } from "./sfx.js?v=8";
import { avatarHTML, dealerOf, markDealer, dealerCodes } from "./cast.js?v=8";
import * as Crew from "./crew.js?v=8";
import { openLesson, seenLesson } from "./tutorial.js?v=8";
import { start as startCrew, houseStart, FULL, SHORT } from "./crew-rules.js?v=8";

/* ---------------- constants ---------------- */

const TRAITS = [
  { id:"hardread", name:"Hard Read",   skill:"Insight",          desc:"One opponent shows you their dice, and only you." },
  { id:"deft",     name:"Deft Hands",  skill:"Sleight of Hand",  desc:"Change one of your dice to any number." },
  { id:"sly",      name:"Sly Reveal",  skill:"Stealth",          desc:"Show your dice to one opponent." },
  { id:"poker",    name:"Poker Face",  skill:"Deception",        desc:"Beat a challenge with a check instead of dice." },
  { id:"daring",   name:"Daring Dicer",skill:"Dice set",         desc:"Change any number of your dice." },
  { id:"fated",    name:"Fated Luck",  skill:"Any",              desc:"Reroll every die you have left." }
];
/* Cheats are granted per character sheet, once per proficiency (twice with
   expertise). A name with no entry here gets none. */
const PROFICIENCIES = {
  "Sassafras":    { hardread:1, deft:2, sly:1, poker:2, daring:1, fated:1 },
  "Sister Maple": { hardread:1 },
  "Fizzwick":     { poker:1, deft:1 },
  "Ryn":          { hardread:1, poker:1 }
};
const PIPS = {1:[3],2:[1,5],3:[1,3,5],4:[1,2,4,5],5:[1,2,3,4,5],6:[1,2,6,7,4,5]};
const LS = { room:"dmh.room", seat:"dmh.seat", dealer:"dmh.dealer" };

/* ---------------- state ---------------- */

let db = null, roomRef = null, room = null, roomCode = null, unsub = null;
let mySeat = null, isDealer = false, castMode = false;
let draft = { count:1, face:2 }, armed = null, selDie = -1, daringSpent = false;
let lastRound = -1, seenReveal = null, seenFinale = null, lastSnap = null;


function sfxDiff(prev, cur){
  if (!prev || !cur) return;
  const traitsLeft = r => (r.seats || []).reduce((a, s) => a + Object.keys(s.traits || {}).reduce((b, k) => b + (s.traits[k].cap - s.traits[k].used), 0), 0);
  const claimed = r => (r.seats || []).filter(s => s.kind === "pc" && s.claimed).length;
  if (cur.phase === "lobby"){ if (claimed(cur) > claimed(prev)) sfx.sit(); return; }
  if (cur.phase === "over" && prev.phase !== "over") return sfx.over();
  if (isCrew(cur) && isCrew(prev) && cur.phase === "bidding" && prev.phase === "bidding" && cur.round === prev.round){
    const a = prev.crew, b = cur.crew, signs = c => JSON.stringify(c.signs || {});
    if (a.turnNo !== b.turnNo) return b.side === "crew" && mySeat ? sfx.turn() : sfx.bid();   // every player is up, every crew turn
    if (signs(a) !== signs(b)) return sfx.tick();
  }
  if (cur.reveal && (!prev.reveal || prev.reveal.id !== cur.reveal.id)) return cur.reveal.kind === "spot" ? sfx.spot() : sfx.challenge();
  if (cur.phase === "bidding" && ((cur.round || 0) > (prev.round || 0) || prev.phase === "lobby")){
    const was = (prev.seats || []).reduce((a, s) => a + s.count, 0), now = (cur.seats || []).reduce((a, s) => a + s.count, 0);
    if (now < was) sfx.lose();
    return sfx.deal();
  }
  if (cur.phase === "bidding" && prev.phase === "bidding" && cur.pokerFace && !prev.pokerFace) return sfx.trait();
  if (traitsLeft(cur) < traitsLeft(prev)) return sfx.trait();
  const pb = prev.bid, cb = cur.bid;
  if (cb && (!pb || pb.count !== cb.count || pb.face !== cb.face || pb.by !== cb.by)){
    return (cur.turn === mySeat) ? sfx.turn() : sfx.bid();
  }
  if (cur.phase === "bidding" && cur.turn !== prev.turn && cur.turn === mySeat) sfx.turn();
}

/* the players together against the house, or everyone for themselves */
const isCrew = r => !!r && r.mode === "crew";

/* ---------------- tiny helpers ---------------- */

const $  = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));
const d6 = () => 1 + Math.floor(Math.random()*6);
const rollN = n => Array.from({length:n}, d6);
const uid = () => Math.random().toString(36).slice(2,9);

function toast(msg){
  const t = $("toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("on"), 2600);
}
/* when the standing bid moves, start everyone's stepper on the smallest raise */
function syncDraft(prev, cur){
  const pb = prev && prev.bid, cb = cur.bid;
  if (!cb){ if (pb || !prev) draft = { count:1, face:draft.face }; return; }
  if (pb && pb.count === cb.count && pb.face === cb.face && pb.by === cb.by) return;
  const pot = (cur.seats || []).filter(s => !s.out).reduce((a, s) => a + (s.dice ? s.dice.length : 0), 0);
  draft = cb.count < pot ? { count:cb.count + 1, face:cb.face } : { count:cb.count, face:Math.min(6, cb.face + 1) };
}
function dieHTML(v, cls = ""){
  const pips = (PIPS[v] || []).map(p => `<i class="pip p${p}"></i>`).join("");
  return `<div class="die ${cls}${v === 1 ? " wild" : ""}">${pips}</div>`;
}
function handHTML(dice, cls = ""){ return dice.map(d => dieHTML(d, cls)).join(""); }
function hiddenHTML(n){ return Array.from({length:n}, () => `<div class="die sm hidden"></div>`).join(""); }

/* ---------------- room model ---------------- */

const seatById = id => room ? (room.seats || []).find(s => s.id === id) : null;
const liveSeats = () => room ? (room.seats || []).filter(s => !s.out) : [];
const potCount  = () => liveSeats().reduce((a,s) => a + (s.dice ? s.dice.length : 0), 0);

/* the next seat still in the game, going round from fromId (which may itself be out) */
function nextSeat(fromId){
  const all = room.seats || [];
  const i = all.findIndex(s => s.id === fromId);
  for (let k = 1; k <= all.length; k++){
    const s = all[(i + k) % all.length];
    if (s && !s.out) return s.id;
  }
  return null;
}
function traitsFor(name){
  const grant = PROFICIENCIES[name] || {};
  const t = {};
  TRAITS.forEach(tr => { t[tr.id] = { cap: grant[tr.id] || 0, used: 0 }; });
  return t;
}
function traitCap(seat, id){ return (seat && seat.traits && seat.traits[id] && seat.traits[id].cap) || 0; }
function traitUsed(seat, id){ return (seat && seat.traits && seat.traits[id] && seat.traits[id].used) || 0; }
function traitLeft(seat, id){ return traitCap(seat, id) - traitUsed(seat, id); }
function spendTrait(seat, id){
  seat.traits = seat.traits || {};
  seat.traits[id] = seat.traits[id] || { cap:0, used:0 };
  seat.traits[id].used++;
}
function traitsLeftTotal(seat){
  if (!seat || !seat.traits) return 0;
  return Object.keys(seat.traits).reduce((a,id) => a + traitLeft(seat, id), 0);
}
function tallyFace(face){
  let n = 0;
  liveSeats().forEach(s => (s.dice||[]).forEach(d => {
    if (d === face || (d === 1 && face !== 1)) n++;
  }));
  return n;
}
function logAdd(html){
  room.log = room.log || [];
  room.log.push(html);
  if (room.log.length > 70) room.log = room.log.slice(-70);
}
async function save(){
  render();
  if (!roomRef) return;
  try { await set(roomRef, JSON.parse(JSON.stringify(room))); }
  catch (e){ toast("Could not reach the table. Check your connection."); }
}

/* The crew game has several people tapping at once, so every action is a transaction on
   the latest table instead of a copy of this device's one. fn changes the room in place,
   or returns false when the action no longer applies. */
async function act(fn){
  if (!roomRef) return false;
  try {
    const res = await runTransaction(roomRef, cur => {
      if (!cur) return cur;
      return fn(cur) === false ? undefined : JSON.parse(JSON.stringify(cur));
    }, { applyLocally:false });
    return res.committed;
  } catch (e){ console.warn(e); toast("Could not reach the table. Check your connection."); }
}

/* ---------------- game actions ---------------- */

function npcSeatsFor(opponent, pcCount){
  const npc = (name, count) => ({ id:uid(), name, kind:"npc", dice:[], count, out:false, traits:traitsFor(name), claimed:true });
  if (opponent === "king") return [npc("Vander Boone", 5), npc("Lyla Webb", 5)];
  if (opponent === "sinner") return [npc("Mister Crossroads", 5 + pcCount)];
  return [npc("The House", 5)];
}

function makeRoom(opponent, names){
  const seats = names.map(n => ({
    id:uid(), name:n, kind:"pc", dice:[], count:5, out:false, traits:traitsFor(n), claimed:false
  })).concat(npcSeatsFor(opponent, names.length));
  return {
    v:2, opponent, phase:"lobby", round:0,
    seats, turn:seats[0].id, opener:seats[0].id,
    bid:null, reveal:null, reveals:[], pokerFace:null, log:[], winner:null
  };
}

function dealRound(){
  room.seats.forEach(s => { if (!s.out) s.dice = rollN(s.count); });
  room.bid = null; room.reveal = null; room.reveals = []; room.pokerFace = null;
  room.phase = "bidding";
  room.round = (room.round || 0) + 1;
  room.turn = room.opener;
  logAdd(`<b>Round ${room.round}</b> &mdash; ${potCount()} dice on the table.`);
  selDie = -1; armed = null;
  save();
}

function placeBid(count, face){
  const s = seatById(room.turn); if (!s) return;
  room.bid = { count, face, by:s.id };
  logAdd(`<b>${esc(s.name)}</b> bids <span class="hi">${count} &times; ${face}</span>`);
  room.turn = nextSeat(s.id);
  draft = { count, face };
  save();
}

function doChallenge(){
  const challenger = seatById(room.turn);
  const bidder = seatById(room.bid.by);
  const got = tallyFace(room.bid.face);
  const overbid = got < room.bid.count;
  const loser = overbid ? bidder : challenger;
  room.reveal = {
    id: uid(),
    challenger: challenger.id, bidder: bidder.id,
    face: room.bid.face, need: room.bid.count, got,
    loser: loser.id, overbid,
    hands: room.seats.filter(s => !s.out).map(s => ({ id:s.id, name:s.name, dice:(s.dice||[]).slice() }))
  };
  room.phase = "reveal";
  logAdd(`<b>${esc(challenger.name)}</b> challenges &mdash; there ${got === 1 ? "was" : "were"} <b>${got}</b> &times; ${room.bid.face}. ` +
         `<span class="${overbid ? "lo" : "hi"}">${esc(loser.name)} loses a die.</span>`);
  save();
}

/* Spot on: the player whose turn it is says the standing bid is exactly right.
   If it is, nobody loses a die and they open the next round. If not, they lose one. */
function doSpotOn(){
  const caller = seatById(room.turn);
  const bidder = seatById(room.bid.by);
  const got = tallyFace(room.bid.face);
  const spot = got === room.bid.count;
  room.reveal = {
    id: uid(), kind: "spot",
    challenger: caller.id, bidder: bidder.id,
    face: room.bid.face, need: room.bid.count, got,
    loser: spot ? null : caller.id, overbid: got < room.bid.count, spot,
    hands: room.seats.filter(s => !s.out).map(s => ({ id:s.id, name:s.name, dice:(s.dice||[]).slice() }))
  };
  room.phase = "reveal";
  logAdd(`<b>${esc(caller.name)}</b> calls <span class="hi">spot on</span> &mdash; there ${got === 1 ? "was" : "were"} <b>${got}</b> &times; ${room.bid.face}. ` +
         (spot ? `<span class="hi">Dead right. Nobody loses a die.</span>` : `<span class="lo">${esc(caller.name)} loses a die.</span>`));
  save();
}

function nextRound(){
  if (!room.reveal.loser){                       // a spot on call that was right: no dice lost
    room.opener = room.reveal.challenger;
    room.reveal = null;
    return dealRound();
  }
  const loser = seatById(room.reveal.loser);
  loser.count -= 1;
  if (loser.count <= 0){
    loser.out = true; loser.dice = [];
    logAdd(`<b>${esc(loser.name)}</b> is out.`);
  }
  const left = liveSeats();
  const pcs = left.filter(s => s.kind === "pc"), npcs = left.filter(s => s.kind === "npc");
  let end = null;
  if (room.opponent === "sinner" && !npcs.length) end = { kind:"flip", who:[loser] };   // he flips the table and forfeits
  else if (!pcs.length && npcs.length) end = { kind:"house", who:npcs };                 // nobody left to play the house
  else if (left.length <= 1) end = { kind:"last", who:left };
  if (end){
    room.phase = "over";
    room.winner = end.kind !== "flip" && end.who.length ? end.who[0].id : null;
    room.ending = { kind:end.kind, names:end.who.map(s => s.name) };
    room.reveal = null;
    logAdd(`<b>${endingText().title}.</b>`);
    return save();
  }
  room.opener = loser.out ? nextSeat(loser.id) : loser.id;
  room.reveal = null;
  dealRound();
}

/* how the game ended, in words (escaped, safe to drop into HTML) */
function endingText(){
  const e = room.ending || {};
  let names = (e.names || []).map(esc);
  if (!names.length && room.winner && seatById(room.winner)) names = [esc(seatById(room.winner).name)];
  if (e.kind === "flip") return {
    title:`${names[0] || "The house"} flips the table`,
    line:"He roars, sends the whole table over, and forfeits. The game is yours." };
  if (!names.length) return { title:"Nobody left standing", line:"" };
  const who = names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0];
  return {
    title:`${who} ${names.length > 1 ? "take" : "takes"} the table`,
    line:e.kind === "house" ? "The house does not lose." : "Last one holding dice." };
}

/* ---------------- traits ---------------- */

/* Poker Face answers a challenge, so it also works while the hands are showing;
   everything else only makes sense while the round is still being bid */
function traitOpen(id){
  return room.phase === "bidding" ||
    (id === "poker" && room.phase === "reveal" && !(room.reveal && room.reveal.kind === "spot"));
}

function useTrait(t){
  const s = mySeat && seatById(mySeat);
  if (armed === t.id){ armed = null; selDie = -1; return render(); }    // tap again to put it down
  if (!s || s.out || traitLeft(s, t.id) <= 0 || !traitOpen(t.id)) return;

  if (t.id === "fated"){
    s.dice = rollN(s.dice.length); spendTrait(s, t.id);
    logAdd(`<b>${esc(s.name)}</b> calls <span class="hi">Fated Luck</span>.`);
    return save();
  }
  if (t.id === "poker"){
    room.pokerFace = { by:s.id }; spendTrait(s, t.id);
    logAdd(`<b>${esc(s.name)}</b> plays <span class="hi">Poker Face</span>. The dealer resolves the check.`);
    return save();
  }
  armed = (armed === t.id) ? null : t.id;
  selDie = -1; daringSpent = false;
  if (armed === "hardread") toast("Tap the seat you want to read.");
  if (armed === "sly")      toast("Tap the seat you want to show.");
  if (armed === "deft")     toast("Tap one of your dice, then pick its new face.");
  if (armed === "daring")   toast("Tap any of your dice to change them, then Done.");
  render();
}

function trainTraitOn(targetId){
  const me = seatById(mySeat), target = seatById(targetId);
  if (!me || !target || target.id === me.id || target.out) return;
  room.reveals = room.reveals || [];
  if (armed === "hardread"){
    room.reveals.push({ to:me.id, from:target.id, dice:(target.dice||[]).slice(), round:room.round });
    logAdd(`<b>${esc(me.name)}</b> takes a <span class="hi">Hard Read</span> on ${esc(target.name)}.`);
  } else if (armed === "sly"){
    room.reveals.push({ to:target.id, from:me.id, dice:(me.dice||[]).slice(), round:room.round });
    logAdd(`<b>${esc(me.name)}</b> makes a <span class="hi">Sly Reveal</span> to ${esc(target.name)}.`);
  }
  spendTrait(me, armed); armed = null; save();
}

function setDie(i, val){
  const me = seatById(mySeat); if (!me) return;
  me.dice[i] = val;
  if (armed === "deft"){
    spendTrait(me, "deft"); armed = null;
    logAdd(`<b>${esc(me.name)}</b> uses <span class="hi">Deft Hands</span>.`);
  } else if (armed === "daring" && !daringSpent){
    // spent on the first die changed, so backing out afterwards is not a free cheat
    spendTrait(me, "daring"); daringSpent = true;
    logAdd(`<b>${esc(me.name)}</b> uses <span class="hi">Daring Dicer</span>.`);
  }
  selDie = -1; save();
}

/* ---------------- views ---------------- */

function show(view){
  ["landing","lobby","table"].forEach(v => {
    $("view-" + v).hidden = (v !== view);
  });
  if (view === "landing") setTheme("landing");
}

function setTheme(t){
  if (document.body.dataset.theme === t) return;
  document.body.dataset.theme = t;
  sfx.setTheme(t);
}

/* A press that starts on a button must end on the same button. If somebody else's tap
   redraws the page in between, the browser drops the click, so wait for the finger to lift. */
let pressing = false, waiting = false;
const lift = () => setTimeout(() => { pressing = false; if (waiting){ waiting = false; render(); } }, 0);
addEventListener("pointerdown", () => { pressing = true; clearTimeout(lift.t); lift.t = setTimeout(lift, 5000); }, true);
["pointerup", "pointercancel"].forEach(e => addEventListener(e, lift, true));

function render(){
  if (pressing){ waiting = true; return; }
  if (!room){ show("landing"); return; }
  setTheme(room.opponent);
  if (room.phase === "lobby"){ show("lobby"); renderLobby(); return; }
  show("table"); renderTable();
}

/* ---- lobby ---- */
function renderLobby(){
  $("lobbyCode").textContent = roomCode;
  $("lobbyDealerCard").hidden = !isDealer;

  const chairs = $("lobbyChairs");
  chairs.innerHTML = room.seats.map(s => {
    const mine = s.id === mySeat;
    const cls = ["chair", s.kind === "npc" ? "house" : "", s.claimed && !mine ? "taken" : "", mine ? "mine" : ""].join(" ");
    const status = s.kind === "npc" ? "the house" : (mine ? "that is you" : (s.claimed ? "taken" : "free"));
    return `<li><button class="${cls}" data-sit="${s.id}"
      ${(s.kind === "npc" || (s.claimed && !mine)) ? "disabled" : ""}>
      ${avatarHTML(s.name, s.kind === "npc" ? "npc" : "")}
      <span><span class="nm">${esc(s.name)}</span><span class="st">${status}</span></span>
    </button></li>`;
  }).join("");
  chairs.querySelectorAll("[data-sit]").forEach(b => {
    b.onclick = () => claimSeat(b.dataset.sit);
  });

  $("lobbyHint").textContent = mySeat
    ? "You are seated. The dealer starts when everyone is in."
    : isDealer ? "Players tap their own name. You stay standing: the dealer plays the house."
               : "Tap your name to sit down.";

  $("lobbyHow").hidden = !isCrew(room);
  if (isCrew(room)) $("lobbyHowBody").innerHTML = Crew.howto(room.opponent);

  if (isDealer){
    const names = room.seats.filter(s => s.kind === "pc").map(s => s.name).join("\n");
    if ($("lobbyNames") !== document.activeElement) $("lobbyNames").value = names;
    $("lobbyOpp").value = room.opponent;
    $("lobbyMode").value = isCrew(room) ? "crew" : "solo";
    $("lobbyLen").value = room.length === SHORT ? "3" : "5";
    $("lobbyLenField").hidden = !isCrew(room);
    $("btnResume").hidden = !room.back;
    $("btnDeal").textContent = room.back ? "Deal a fresh game" : "Deal the first round";
    updatePool();
  }
}
/* the dealer edits the seat list: keep whoever is already sat down, by name */
function syncSeatNames(){
  const names = $("lobbyNames").value.split("\n").map(s => s.trim()).filter(Boolean);
  const old = room.seats.filter(s => s.kind === "pc");
  if (!names.length || names.join("\n") === old.map(s => s.name).join("\n")) return;
  const pcs = names.map(n => old.find(s => s.name === n) ||
    { id:uid(), name:n, kind:"pc", dice:[], count:5, out:false, traits:traitsFor(n), claimed:false });
  room.seats = pcs.concat(npcSeatsFor(room.opponent, pcs.length));
  room.back = null; room.round = 0;
  save();
}
function updatePool(){
  const n = $("lobbyNames").value.split("\n").map(s => s.trim()).filter(Boolean).length;
  const opp = $("lobbyOpp").value;
  if ($("lobbyMode").value === "crew"){
    const len = +$("lobbyLen").value, h = houseStart(n, len);
    $("lobbyPool").textContent = `${len} dice each. ` + (opp === "king"
      ? `Vander and Lyla take ${len} each and lose one each whenever they are wrong.`
      : `${opp === "sinner" ? "Mister Crossroads" : "The House"} opens on ${h} dice and loses two whenever he is wrong.`)
      + (len === SHORT ? " About 10 to 15 minutes." : " About 20 to 30 minutes.");
    return;
  }
  $("lobbyPool").textContent = opp === "sinner"
    ? `Mister Crossroads opens on ${5 + n} dice: five, plus one for every character who sits down.`
    : opp === "test"
      ? "A plain table with one house seat on five dice. For trying things out."
      : "Vander and Lyla take five dice each, and they signal to each other under the table.";
}

/* ---- table ---- */
function renderTable(){
  const me = mySeat && seatById(mySeat);
  const solo = isDealer && !me;          // the dealer, standing: they play the house
  const crew = isCrew(room) && !!room.crew;
  ["stage", "traitCard"].forEach(id => { $(id).hidden = crew; });
  ["crewStage", "crewHow"].forEach(id => { $(id).hidden = !crew; });
  $("revExtra").innerHTML = ""; if (!crew) $("finStats").innerHTML = "";
  $("btnSeatSwap").hidden = !isDealer;
  $("btnMenu").hidden = !isDealer;
  $("btnCast").hidden = !(me || isDealer);
  $("hRound").textContent = room.round;
  $("hCode").textContent = roomCode;
  $("potN").textContent = potCount();

  if (crew){
    const card = $("dealerCard"), right = $("crewRight");
    if (card.parentNode !== right) right.insertBefore(card, solo ? right.firstChild : null);
    $("crewMe").hidden = solo;
    if (!$("crewHowBody").firstChild) $("crewHowBody").innerHTML = Crew.howto(room.opponent);
    Crew.selfPlay(room, act, { dealer:isDealer, lead:false });
    return Crew.render({ room, me:me ? mySeat : null, dealer:isDealer, cast:castMode, act, toast, sfx, claim:claimSeat, newTable, redraw:render });
  }

  // a standing dealer has no hand, so the dealer panel takes its place beside the felt
  const dc = $("dealerCard"), stage = $("stage");
  $("handPanel").hidden = solo;
  $("traitCard").hidden = !me;
  if (solo && dc.parentNode !== stage) stage.appendChild(dc);
  else if (!solo && dc.parentNode !== stage.parentNode) stage.parentNode.insertBefore(dc, $("logCard"));

  // turn line
  const turn = seatById(room.turn);
  let tl = "";
  if (room.phase === "over"){
    tl = `<span class="you">${endingText().title}</span>`;
  } else if (room.phase === "reveal"){
    tl = "Hands on the table";
  } else if (turn){
    tl = (turn.id === mySeat) ? `<span class="you">Your move</span>`
       : (solo && turn.kind === "npc") ? `<span class="you">${esc(turn.name)}'s move</span>`
       : `Waiting on ${esc(turn.name)}`;
  }
  $("hTurn").innerHTML = tl;

  // bid card
  if (room.bid){
    $("bidV").innerHTML = `${room.bid.count}<span class="x">&times;</span>${dieHTML(room.bid.face, "sm")}`;
    $("bidV").classList.remove("none");
    const b = seatById(room.bid.by);
    $("bidBy").textContent = b ? `bid by ${b.name}` : "";
  } else {
    $("bidV").textContent = "—"; $("bidV").classList.add("none");
    $("bidBy").textContent = room.phase === "over" ? "the game is over" : "nobody has opened";
  }

  renderSeats();
  renderHand(me);
  renderTraits(me);
  renderDealer();
  renderLog();
  maybeShowReveal();
  maybeShowFinale();
}

function renderSeats(){
  const openHands = room.phase === "over";
  const picking = armed === "hardread" || armed === "sly";
  $("seats").innerHTML = room.seats.map(s => {
    const mine = s.id === mySeat && !castMode;
    const target = picking && s.id !== mySeat && !s.out;
    const cls = ["seat", s.out ? "out" : "", (room.turn === s.id && room.phase === "bidding") ? "turn" : "",
                 mine ? "mine" : "", target ? "target" : ""].join(" ");
    const showReal = (mine || openHands || (isDealer && !castMode)) && (s.dice||[]).length;
    const dice = showReal ? handHTML(s.dice, "sm")
               : ((s.dice||[]).length ? hiddenHTML(s.dice.length) : "");
    const says = (room.bid && room.bid.by === s.id && room.phase !== "over")
      ? `<span class="says">${room.bid.count} &times; ${room.bid.face}</span>` : "";
    const left = traitsLeftTotal(s);
    const role = s.out ? "out of the game" : (s.kind === "npc" ? "the house" : (s.id === mySeat ? "you" : "player"));
    return `<li class="${cls}" data-seat="${s.id}">
      ${avatarHTML(s.name, s.kind === "npc" ? "npc" : "")}
      <span class="who"><span class="nm">${esc(s.name)}${says}</span>
        <span class="st">${role}${left ? ` · ${left} trait${left === 1 ? "" : "s"}` : ""}</span>
        ${dice ? `<span class="mini">${dice}</span>` : ""}</span>
      <span class="cnt">${s.count}<small>dice</small></span>
    </li>`;
  }).join("");

  $("seats").querySelectorAll(".seat.target").forEach(node => {
    node.onclick = () => trainTraitOn(node.dataset.seat);
  });
}

function renderHand(me){
  const dice = $("dice"), extra = $("handExtra"), ctl = $("controls");
  $("handPanel").classList.toggle("myturn", !!me && !me.out && room.phase === "bidding" && room.turn === me.id);

  if (!me){
    // a watcher; if a chair is still empty they can take it without the dealer resetting anything
    const free = room.seats.filter(s => s.kind === "pc" && !s.claimed && !s.out);
    $("handWho").textContent = "You are watching";
    $("handMeta").textContent = "";
    dice.innerHTML = hiddenHTML(5);
    extra.innerHTML = free.length
      ? `<p class="hint" style="margin-top:12px">You have no seat yet. If one of these is you, sit down:</p>
         <div class="actions" style="margin-top:10px">` +
          free.map(s => `<button class="btn sm" data-sit="${s.id}">${esc(s.name)}</button>`).join("") + `</div>`
      : `<p class="hint" style="margin-top:12px">Every chair is taken, so you are watching this one.</p>`;
    extra.querySelectorAll("[data-sit]").forEach(b => { b.onclick = () => claimSeat(b.dataset.sit); });
    ctl.innerHTML = "";
    return;
  }

  $("handWho").textContent = castMode ? "Hand hidden for casting" : me.name;
  $("handMeta").textContent = me.out ? "out of the game"
    : `${me.dice.length} ${me.dice.length === 1 ? "die" : "dice"} · ${traitsLeftTotal(me)} trait${traitsLeftTotal(me) === 1 ? "" : "s"} left`;

  if (castMode){ dice.innerHTML = hiddenHTML(me.dice.length || 5); }
  else if (me.out){ dice.innerHTML = ""; }
  else {
    const fresh = room.round !== lastRound;
    const clickable = (armed === "deft" || armed === "daring") ? "clickable" : "";
    dice.innerHTML = me.dice.map((d,i) =>
      dieHTML(d, `${clickable}${selDie === i ? " sel" : ""}${fresh ? " roll" : ""}`)
        .replace("<div class=", `<div data-i="${i}" tabindex="${clickable ? 0 : -1}" class=`)
    ).join("");
    if (fresh){
      [...dice.children].forEach((el,i) => el.style.animationDelay = (i * 70) + "ms");
      lastRound = room.round;
    }
    dice.querySelectorAll(".die.clickable").forEach(el => {
      el.onclick = () => { selDie = +el.dataset.i; render(); };
      el.onkeydown = e => { if (e.key === "Enter" || e.key === " "){ e.preventDefault(); el.click(); } };
    });
  }

  // face picker + private reveals
  let ex = "";
  if (selDie >= 0 && !castMode){
    ex += `<div class="note"><b>New face</b><div class="faces" style="margin-top:6px">` +
      [1,2,3,4,5,6].map(v => `<button data-new="${v}">${dieHTML(v,"sm")}</button>`).join("") +
      `</div></div>`;
  }
  if (armed === "daring") ex += `<div class="actions" style="margin-top:12px"><button class="btn primary" id="doneDaring">Done</button></div>`;

  (room.reveals || []).filter(r => r.to === me.id).forEach(r => {
    const from = seatById(r.from);
    ex += `<div class="note green"><b>${esc(from ? from.name : "?")}, shown to you alone</b>
      <span class="mini" style="margin-top:6px">${handHTML(r.dice,"sm")}</span></div>`;
  });
  extra.innerHTML = ex;

  extra.querySelectorAll("[data-new]").forEach(b => {
    b.onclick = () => setDie(selDie, +b.dataset.new);
  });
  const dd = $("doneDaring");
  if (dd) dd.onclick = () => { armed = null; selDie = -1; daringSpent = false; render(); };

  // controls
  ctl.innerHTML = buildControls(me);
  wireControls();
}

function buildControls(me){
  if (room.phase === "over"){
    return isDealer ? `<div class="actions"><button class="btn primary" id="cNew">New table</button></div>`
                    : `<p class="hint">That is the game.</p>`;
  }
  if (room.phase === "reveal"){
    return isDealer ? `<div class="actions"><button class="btn primary" id="cNext">Next round</button></div>`
                    : `<p class="hint">Waiting on the dealer.</p>`;
  }
  if (me.out) return `<p class="hint">You are out. Watch it play out.</p>`;
  if (room.turn !== me.id){
    const t = seatById(room.turn);
    return `<p class="hint">Waiting on <b style="color:var(--bone)">${esc(t ? t.name : "?")}</b>.</p>` + dealerStrip();
  }
  let h = `<div class="bidrow">
    <div class="field" style="margin:0">
      <label>How many</label>
      <div class="stepper">
        <button id="cMinus" aria-label="Fewer">−</button>
        <div class="n">${draft.count}</div>
        <button id="cPlus" aria-label="More">+</button>
      </div>
    </div>
    <div class="field" style="margin:0">
      <label>Showing</label>
      <div class="faces">` +
        [1,2,3,4,5,6].map(f => `<button class="${draft.face === f ? "on" : ""}" data-face="${f}">${dieHTML(f,"sm")}</button>`).join("") +
      `</div>
    </div>
  </div>
  <div class="actions">
    <button class="btn primary" id="cBid">Bid ${draft.count} × ${draft.face}</button>
    ${room.bid ? `<button class="btn danger" id="cChal">Challenge</button>
      <button class="btn spot" id="cSpot">Spot on</button>` : ""}
  </div>`;
  if (room.bid) h += `<p class="hint">Raise the count, the face, or both. Ones are wild.
    <b>Spot on</b> says the bid is exactly right: if it is, nobody loses a die; if not, you do.</p>`;
  return h + dealerStrip();
}
function dealerStrip(){
  if (!isDealer) return "";
  return `<div class="actions" style="border-top:1px solid var(--line-soft);padding-top:12px">
    <button class="btn ghost sm" id="cRedeal">Redeal round</button>
    <button class="btn ghost sm" id="cNewD">New table</button></div>`;
}

function wireControls(){
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  on("cMinus", () => { draft.count = Math.max(1, draft.count - 1); render(); });
  on("cPlus",  () => { draft.count = Math.min(potCount(), draft.count + 1); render(); });
  document.querySelectorAll("[data-face]").forEach(b => {
    b.onclick = () => { draft.face = +b.dataset.face; render(); };
  });
  on("cBid", () => { if (raises()) placeBid(draft.count, draft.face); });
  on("cChal", doChallenge);
  on("cSpot", doSpotOn);
  on("cNext", nextRound);
  on("cRedeal", redeal);
  on("cNew",  newTable);
  on("cNewD", newTable);
}
function redeal(){
  room.seats.forEach(s => { if (!s.out) s.dice = rollN(s.count); });
  room.reveals = [];
  logAdd("The dealer redeals the round."); lastRound = -1; save();
}
function newTable(){ act(r => { r.phase = "lobby"; r.round = 0; r.back = null; }); }
function raises(){
  if (!room.bid) return true;
  const ok = draft.count > room.bid.count || (draft.count === room.bid.count && draft.face > room.bid.face);
  if (!ok) toast("That does not raise it. Go higher on the count, the face, or both.");
  return ok;
}

function renderTraits(me){
  const left = traitsLeftTotal(me);
  $("traitsLeft").textContent = left === 1 ? "1 use" : left + " uses";
  const wrap = $("traits");
  if (!me || me.out){
    wrap.innerHTML = `<p class="hint">No traits without a seat.</p>`; return;
  }
  const granted = TRAITS.filter(t => traitCap(me, t.id) > 0);
  if (!granted.length){
    wrap.innerHTML = `<p class="hint">No trait proficiencies on this sheet.</p>`; return;
  }
  wrap.innerHTML = granted.map(t => {
    const remain = traitLeft(me, t.id), cap = traitCap(me, t.id);
    const spent = remain <= 0 || !traitOpen(t.id);
    const marks = Array.from({ length:cap }, (_, i) => `<i class="${i < remain ? "on" : ""}"></i>`).join("");
    return `<button class="trait ${armed === t.id ? "armed" : ""}" data-trait="${t.id}" ${spent && armed !== t.id ? "disabled" : ""}>
      <b>${t.name}<span class="marks" title="${remain} of ${cap} left">${marks}</span></b>
      <span>${t.skill} · ${t.desc}</span></button>`;
  }).join("");
  wrap.querySelectorAll("[data-trait]").forEach(b => {
    b.onclick = () => useTrait(TRAITS.find(t => t.id === b.dataset.trait));
  });
}

function renderDealer(){
  $("dealerCard").hidden = !isDealer;
  if (!isDealer) return;
  const turnSeat = seatById(room.turn);
  const housesTurn = room.phase === "bidding" && turnSeat && turnSeat.kind === "npc";
  let h = "";

  /* -- first, whatever is waiting on the dealer right now -- */
  if (housesTurn){
    h += `<div class="note mag housemove">
      <div class="hm-head">${avatarHTML(turnSeat.name, "npc")}
        <div><b>${esc(turnSeat.name)}'s move</b>
        <span class="mini">${castMode ? hiddenHTML((turnSeat.dice||[]).length) : handHTML(turnSeat.dice || [], "sm")}</span></div></div>
      <div class="bidrow" style="margin-top:10px">
        <div class="field" style="margin:0">
          <label>How many</label>
          <div class="stepper">
            <button id="hMinus" aria-label="Fewer">&minus;</button>
            <div class="n">${draft.count}</div>
            <button id="hPlus" aria-label="More">+</button>
          </div>
        </div>
        <div class="field" style="margin:0">
          <label>Showing</label>
          <div class="faces">` +
            [1,2,3,4,5,6].map(f => `<button class="${draft.face === f ? "on" : ""}" data-hface="${f}">${dieHTML(f,"sm")}</button>`).join("") +
          `</div>
        </div>
      </div>
      <div class="actions" style="margin-top:10px">
        <button class="btn primary" id="hBid">Bid ${draft.count} &times; ${draft.face}</button>
        ${room.bid ? `<button class="btn danger" id="hChal">Challenge</button>
          <button class="btn spot" id="hSpot">Spot on</button>` : ""}
      </div>
    </div>`;
  } else if (room.phase === "bidding" && turnSeat){
    h += `<p class="hint">Waiting on <b style="color:var(--bone)">${esc(turnSeat.name)}</b>. The house's controls appear here on its turn.</p>`;
  }

  if (room.pokerFace){
    const pf = seatById(room.pokerFace.by);
    h += `<div class="note mag"><b>Poker Face — ${esc(pf ? pf.name : "?")}</b>
      Charisma (Deception) against DC 15 or the challenger's Wisdom score, whichever is higher.
      On a success the challenge is withdrawn.
      <div class="actions" style="margin-top:9px">
        <button class="btn primary sm" id="pfWin">It worked</button>
        <button class="btn ghost sm" id="pfLose">It failed</button></div></div>`;
  }

  if (!mySeat){
    if (room.phase === "reveal"){
      h += `<div class="actions" style="margin-top:12px"><button class="btn primary" id="dNext">Next round</button>
        <button class="btn ghost" id="dShow">Show the hands again</button></div>`;
    } else if (room.phase === "over"){
      h += `<div class="actions" style="margin-top:12px"><button class="btn primary" id="dNew">New table</button></div>`;
    }
  }

  /* -- then the whole table at a glance -- */
  h += `<div class="scroll" style="margin-top:14px"><table class="tbl"><thead><tr>
    <th>Seat</th><th>Hand</th><th>Traits</th><th></th></tr></thead><tbody>` +
    room.seats.map(s => `<tr>
      <td>${esc(s.name)}${s.out ? " <span class='st'>out</span>" : (s.kind === "pc" && !s.claimed ? " <span class='st'>empty chair</span>" : "")}</td>
      <td><span class="mini">${(s.dice||[]).length ? (castMode ? hiddenHTML(s.dice.length) : handHTML(s.dice,"sm")) : "—"}</span></td>
      <td class="n">${traitsLeftTotal(s)}</td>
      <td class="acts">${(s.dice||[]).length && !s.out ? `<button class="btn ghost sm" data-wh="${s.id}" title="Copy this hand to paste into a private message">Copy</button>` : ""}
        ${s.kind === "pc" && s.claimed ? `<button class="btn ghost sm" data-free="${s.id}" title="Let another device take this chair">Free</button>` : ""}</td>
    </tr>`).join("") + `</tbody></table></div>`;

  if (room.phase !== "over"){
    h += `<div class="scroll" style="margin-top:12px"><table class="tbl"><thead><tr><th>Face</th>` +
      [1,2,3,4,5,6].map(f => `<th style="text-align:center">${f}</th>`).join("") +
      `</tr></thead><tbody><tr><td>On the table, ones wild</td>` +
      [1,2,3,4,5,6].map(f => `<td class="n">${castMode ? "·" : tallyFace(f)}</td>`).join("") +
      `</tr></tbody></table></div>`;
  }

  h += room.opponent === "sinner"
    ? `<div class="note mag"><b>Overweening Pride</b>Any creature can spend a Bonus Action to insult his record
        as a pirate captain. DC 15 Wisdom or he takes 10 Psychic and has Disadvantage against everyone but
        the speaker. The moment he is eliminated he roars, flips the table and forfeits.</div>`
    : room.opponent === "test"
      ? `<div class="note green"><b>Test table</b>One house seat. Bid and challenge for it from this panel on its turn.</div>`
      : `<div class="note green"><b>You know both their hands</b>Vander and Lyla signal each other under the table.
        Play them as a pair quietly working together, and let it show once or twice.</div>`;

  if (!mySeat && room.phase === "bidding"){
    h += `<div class="actions" style="margin-top:12px;border-top:1px solid var(--line-soft);padding-top:12px">
      <button class="btn ghost sm" id="dRedeal">Redeal round</button>
      <button class="btn ghost sm" id="dNewT">New table</button></div>`;
  }

  $("dealerBody").innerHTML = h;
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };

  const whisper = s => `${s.name} — your hand: ${s.dice.join("  ")}   (ones are wild). ` +
    `${traitsLeftTotal(s)} trait use${traitsLeftTotal(s) === 1 ? "" : "s"} left.`;
  $("dealerBody").querySelectorAll("[data-wh]").forEach(b => {
    b.onclick = async () => {
      const s = seatById(b.dataset.wh);
      try { await navigator.clipboard.writeText(whisper(s)); toast(`Copied ${s.name}'s hand.`); }
      catch { toast(whisper(s)); }
    };
  });
  $("dealerBody").querySelectorAll("[data-free]").forEach(b => {
    b.onclick = () => {
      const s = seatById(b.dataset.free); if (!s) return;
      s.claimed = false; save();
      toast(`${s.name}'s chair is free. They can sit back down from their own screen.`);
    };
  });

  on("hMinus", () => { draft.count = Math.max(1, draft.count - 1); render(); });
  on("hPlus",  () => { draft.count = Math.min(potCount(), draft.count + 1); render(); });
  $("dealerBody").querySelectorAll("[data-hface]").forEach(b => {
    b.onclick = () => { draft.face = +b.dataset.hface; render(); };
  });
  on("hBid", () => { if (raises()) placeBid(draft.count, draft.face); });
  on("hChal", doChallenge);
  on("hSpot", doSpotOn);

  on("dNext", nextRound);
  on("dShow", () => { seenReveal = null; maybeShowReveal(); });
  on("dNew", newTable);
  on("dRedeal", redeal);
  on("dNewT", newTable);

  on("pfWin", () => {
    room.pokerFace = null; room.reveal = null; room.phase = "bidding";
    logAdd(`The challenge is <span class="hi">withdrawn</span>.`); save();
  });
  on("pfLose", () => {
    room.pokerFace = null; logAdd(`Poker Face <span class="lo">fails</span>.`); save();
  });
}

function renderLog(){
  $("log").innerHTML = (room.log || []).map(l => `<li>${l}</li>`).join("");
}

/* ---- the reveal moment ---- */
let revTimer = null;
function maybeShowReveal(){
  const r = room.reveal;
  if (!r || room.phase !== "reveal"){ $("reveal").hidden = true; clearTimeout(revTimer); return; }
  if (seenReveal === r.id) return;
  seenReveal = r.id;

  $("revClose").onclick = () => { $("reveal").hidden = true; };
  $("revNext").onclick = () => { if (isDealer && room && room.phase === "reveal") nextRound(); };
  const bidder = seatById(r.bidder), challenger = seatById(r.challenger), loser = seatById(r.loser);
  const isSpot = r.kind === "spot";
  const cName = esc(challenger ? challenger.name : "?"), bName = esc(bidder ? bidder.name : "?");
  $("revEyebrow").textContent = isSpot ? "Spot on!" : "Challenge!";
  $("revH").innerHTML = isSpot
    ? `${cName} says ${bName} is dead right:
       <span class="call">${r.need} &times; ${dieHTML(r.face, "sm")}</span>`
    : `${cName} calls ${bName} a liar on
       <span class="call">${r.need} &times; ${dieHTML(r.face, "sm")}</span>`;
  $("reveal").querySelector(".reveal-box").classList.toggle("spotcall", isSpot);

  // the hands land one after another, then the matching dice light up as the count climbs
  const rows = r.hands.length, lead = 420 + rows * 130;
  let k = 0;
  $("revHands").innerHTML = r.hands.map((h, i) => `<div class="rev-row${h.id === r.loser ? " lost" : ""}" style="animation-delay:${i * 130}ms">
      ${avatarHTML(h.name, "sm" + (seatById(h.id) && seatById(h.id).kind === "npc" ? " npc" : ""))}
      <span class="nm">${esc(h.name)}</span>
      <span class="mini">${h.dice.map(d => {
        const m = d === r.face || (d === 1 && r.face !== 1);
        return dieHTML(d, "sm" + (m ? " match lit" : "")).replace("<div ", `<div ${m ? `style="animation-delay:${lead + (k++) * tickGap(r.got)}ms" ` : ""}`);
      }).join("")}</span>
    </div>`).join("");

  $("revLabel").innerHTML = `showing ${r.face}${r.face === 1 ? "" : "s, ones wild"}`;
  $("revVerdict").innerHTML = isSpot
    ? (r.spot
        ? `<span class="safe">Spot on!</span> Exactly ${r.need}. Nobody loses a die, and ${cName} opens the next round.`
        : `Not spot on: there ${r.got === 1 ? "was" : "were"} ${r.got}, not ${r.need}. <span class="lose">${cName}</span> loses a die.`)
    : r.overbid
      ? `The bid was too high. <span class="lose">${esc(loser.name)}</span> loses a die.`
      : `The bid was good. <span class="lose">${esc(loser.name)}</span> loses a die for calling it.`;
  $("revVerdict").classList.remove("on"); $("revHands").classList.remove("done");
  $("revNext").hidden = !isDealer;
  $("reveal").hidden = false;
  $("reveal").scrollTop = 0;

  // count up to the tally, one knock per die
  const el = $("revCount"); let n = 0; el.textContent = "0";
  const done = () => {
    $("revVerdict").classList.add("on"); $("revHands").classList.add("done");
    if (isSpot && r.spot) sfx.spotWin(); else sfx.verdict();
  };
  const step = () => {
    if (seenReveal !== r.id || $("reveal").hidden) return;
    if (n >= r.got) return done();
    n++; el.textContent = n; sfx.tick();
    el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump");
    revTimer = setTimeout(step, tickGap(r.got));
  };
  clearTimeout(revTimer);
  revTimer = setTimeout(step, lead);
}
const tickGap = got => Math.max(110, Math.min(260, 1500 / Math.max(1, got)));
/* ---- the end of the game ---- */
function maybeShowFinale(){
  if (room.phase !== "over"){ $("finale").hidden = true; return; }
  const key = roomCode + ":" + room.round + ":" + ((room.ending && room.ending.kind) || "");
  if (seenFinale === key) return;
  seenFinale = key;
  const e = room.ending || {}, t = endingText();
  const names = (e.names && e.names.length) ? e.names
    : (room.winner && seatById(room.winner) ? [seatById(room.winner).name] : []);
  $("finBox").classList.toggle("flip", e.kind === "flip");
  $("finFaces").innerHTML = names.map(n => {
    const s = room.seats.find(x => x.name === n);
    return avatarHTML(n, "xl" + (s && s.kind === "npc" ? " npc" : ""));
  }).join("");
  $("finH").innerHTML = t.title;
  $("finLine").textContent = t.line;
  $("finale").hidden = false;
}
$("finClose").onclick = () => { $("finale").hidden = true; };

/* ---------------- room lifecycle ---------------- */

function codeFromURL(){
  const p = new URLSearchParams(location.search).get("t");
  return p ? p.toUpperCase().replace(/[^A-Z]/g,"").slice(0,4) : null;
}
function newCode(){
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  return Array.from({length:4}, () => A[Math.floor(Math.random()*A.length)]).join("");
}
function attach(code){
  if (unsub){ unsub(); unsub = null; }     // never listen to two tables at once
  roomCode = code; lastSnap = null; room = null; Crew.reset();
  roomRef = ref(db, "rooms/" + code);
  try { localStorage.setItem(LS.room, code); isDealer = dealerOf(code); } catch {}
  const url = new URL(location.href);
  url.searchParams.set("t", code); url.searchParams.delete("dealer");
  history.replaceState(null, "", url);

  unsub = onValue(roomRef, snap => {
    const v = snap.val();
    if (!v){ room = null; show("landing"); toast("That table is not there any more."); return; }
    if (v.game === "poker"){ location.replace("poker.html?t=" + code); return; }
    if (lastSnap && (v.round !== lastSnap.round || v.phase !== lastSnap.phase)){ armed = null; selDie = -1; daringSpent = false; }
    room = v;
    if (mySeat && !seatById(mySeat)) mySeat = null;
    syncDraft(lastSnap, v);
    try { sfxDiff(lastSnap, v); } catch (e) { console.warn("sound", e); }
    lastSnap = JSON.parse(JSON.stringify(v));
    render();
  }, err => toast("Lost the table. Reload to reconnect."));
}
function detach(){
  if (unsub){ unsub(); unsub = null; }
  try { localStorage.removeItem(LS.room); localStorage.removeItem(LS.seat); } catch {}
  room = null; roomRef = null; roomCode = null; mySeat = null; isDealer = false; lastSnap = null;
  history.replaceState(null, "", location.pathname);
  show("landing");
}
/* sit down at a table that may or may not exist */
function join(code, quiet){
  return get(ref(db, "rooms/" + code)).then(snap => {
    if (snap.exists()) attach(code);
    else { show("landing"); if (!quiet) toast("No table with that code."); }
  }).catch(() => { show("landing"); toast("Could not reach the table. Check your connection."); });
}

/* Chairs are claimed in a transaction: when four phones tap at the same moment
   nobody's claim is lost, and two people cannot end up in one chair. */
async function claimSeat(seatId){
  const s = seatById(seatId), prev = mySeat;
  if (!s || s.kind !== "pc" || (s.claimed && s.id !== prev)) return;
  let res;
  try {
    res = await runTransaction(roomRef, cur => {
      if (!cur || !cur.seats) return cur;
      const t = cur.seats.find(x => x.id === seatId);
      if (!t || (t.claimed && seatId !== prev)) return;        // gone, or somebody beat us to it
      if (prev && prev !== seatId){ const o = cur.seats.find(x => x.id === prev); if (o) o.claimed = false; }
      t.claimed = true;
      return cur;
    });
  } catch (e){ return toast("Could not reach the table. Check your connection."); }
  if (!res.committed) return toast("Somebody else just took that chair.");
  mySeat = seatId;
  try { localStorage.setItem(LS.seat, mySeat); } catch {}
  if (isCrew(room) && room.phase === "lobby" && !isDealer && !seenLesson()) openLesson(null, "Back to the lobby");
  render();
  toast(`You are ${s.name}.`);
}

/* ---------------- wiring ---------------- */

$("btnCreatePoker").onclick = () => { location.href = "poker.html?new=1"; };
$("btnCreate").onclick = async () => {
  const code = newCode();
  isDealer = true; mySeat = null;
  try { markDealer(code); localStorage.removeItem(LS.seat); } catch {}
  attach(code);
  room = makeRoom("sinner", ["Sassafras","Sister Maple","Fizzwick","Ryn"]);
  room.mode = "crew"; room.length = FULL;
  await save();
};
$("btnJoin").onclick = () => {
  const code = $("joinCode").value.toUpperCase().replace(/[^A-Z]/g,"").slice(0,4);
  if (code.length !== 4) return toast("Four letters, as the dealer gave them to you.");
  join(code);
};
$("joinCode").addEventListener("keydown", e => { if (e.key === "Enter") $("btnJoin").click(); });

$("btnCopyLink").onclick = async () => {
  const url = new URL(location.href); url.search = "?t=" + roomCode;
  try { await navigator.clipboard.writeText(url.toString()); toast("Link copied. Send it to the table."); }
  catch { toast(url.toString()); }
};
$("btnLeaveLobby").onclick = () => {
  const s = mySeat && seatById(mySeat);
  if (s && s.claimed){ s.claimed = false; save(); }      // give the chair back on the way out
  detach();
};
$("btnSeatSwap").onclick = () => {
  if (!isDealer) return;
  act(r => { if (r.phase !== "lobby") r.back = r.phase; r.phase = "lobby"; });    // back: so the game can be picked up again
};
$("btnMenu").onclick = () => { location.href = location.pathname + "?menu=1"; };
$("btnResume").onclick = () => {
  if (!isDealer || !room.back) return;
  lastRound = room.round;
  act(r => { if (!r.back) return false; r.phase = r.back; r.back = null; });
};
const paintSound = () => { $("btnSound").textContent = sfx.label(); };
paintSound();
$("btnSound").onclick = () => { sfx.cycle(); paintSound(); sfx.unlock(); sfx.bid(); };
document.addEventListener("pointerdown", () => sfx.unlock(), { once: true });
$("btnCast").onclick = () => {
  castMode = !castMode;
  $("btnCast").textContent = castMode ? "Casting" : "Cast";
  $("btnCast").classList.toggle("on", castMode);
  toast(castMode ? "The dice are hidden. Safe to share the screen." : "The dice are back.");
  render();
};
$("lobbyOpp").onchange = () => {
  room.opponent = $("lobbyOpp").value;
  const pcs = room.seats.filter(s => s.kind === "pc");
  room.seats = pcs.concat(npcSeatsFor(room.opponent, pcs.length));
  room.back = null; room.round = 0;
  room.mode = room.opponent === "sinner" ? "crew" : "solo";     // he plays all of them at once; the others can go either way
  render(); save();
};
$("lobbyMode").onchange = () => { room.mode = $("lobbyMode").value; room.back = null; room.round = 0; render(); save(); };
$("lobbyLen").onchange = () => { room.length = +$("lobbyLen").value; room.back = null; updatePool(); save(); };
$("lobbyNames").oninput = updatePool;
$("lobbyNames").onchange = syncSeatNames;
$("btnDeal").onclick = () => {
  const names = [...new Set($("lobbyNames").value.split("\n").map(s => s.trim()).filter(Boolean))];
  if (!names.length) return toast("Put at least one name in.");
  // a chair keeps its id from the lobby, so whoever sat down is still sat down after the deal
  const keep = {};
  room.seats.forEach(s => { if (s.kind === "pc") keep[s.name] = s; });
  if ($("lobbyMode").value === "crew") return dealCrew(names);
  const next = makeRoom($("lobbyOpp").value, names);
  next.seats.forEach(s => {
    const k = s.kind === "pc" && keep[s.name];
    if (k){ s.id = k.id; s.claimed = !!k.claimed; }
  });
  // a fresh seating order every game, house seats mixed in, and whoever lands first opens
  for (let i = next.seats.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    [next.seats[i], next.seats[j]] = [next.seats[j], next.seats[i]];
  }
  next.turn = next.seats[0].id; next.opener = next.seats[0].id;
  next.log = room.log || [];
  room = next;
  logAdd(`<b>Seating, round the table:</b> ${next.seats.map(s => esc(s.name)).join(" &rarr; ")}.`);
  lastRound = -1; seenFinale = null;
  dealRound();
};

/* Dealt as a transaction, so somebody sitting down at the same moment keeps the chair. */
function dealCrew(names){
  const opponent = $("lobbyOpp").value, length = +$("lobbyLen").value;
  Crew.reset(); seenReveal = seenFinale = null;
  act(cur => {
    const next = makeRoom(opponent, names);
    next.seats.forEach(s => {
      const k = s.kind === "pc" && cur.seats.find(o => o.kind === "pc" && o.name === s.name);
      if (k){ s.id = k.id; s.claimed = !!k.claimed; }
    });
    Object.keys(cur).forEach(k => delete cur[k]);
    Object.assign(cur, next, { mode:"crew", length });
    startCrew(cur);
  });
}

/* ---------------- boot ---------------- */

try {
  db = getDatabase(initializeApp(firebaseConfig));
} catch (e){
  document.querySelector(".landing").innerHTML =
    `<h1 class="logo">Not connected</h1>
     <p class="tagline">Firebase has not been set up yet. Put your project's config into
     <code>firebase-config.js</code> and reload. The README has the five steps.</p>`;
}

if (db){
  try {
    mySeat  = localStorage.getItem(LS.seat) || null;
  } catch {}
  const fromURL = codeFromURL();
  const last = (() => { try { return localStorage.getItem(LS.room); } catch { return null; } })();
  const code = fromURL || last;
  if (new URLSearchParams(location.search).get("menu")){
    // the dealer came for the menu, to open the other game: their tables stay one tap away
    history.replaceState(null, "", location.pathname);
    const mine = dealerCodes().slice(-3).reverse();
    if (mine.length){
      $("landingNote").innerHTML = "Your tables: " + mine.map(c => `<button class="tablelink" data-code="${c}">${c}</button>`).join(" ");
      $("landingNote").querySelectorAll("[data-code]").forEach(b => { b.onclick = () => join(b.dataset.code); });
    }
    show("landing");
  } else if (code){
    // the way back in if the dealer's device forgets it was the dealer: open the link with &dealer=1
    if (fromURL && new URLSearchParams(location.search).get("dealer")){
      try { markDealer(code); } catch {}
    }
    join(code, !fromURL);       // only attach if the table actually exists
  } else {
    show("landing");
  }
}
