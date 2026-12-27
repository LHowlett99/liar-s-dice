/* ===========================================================
   The practice table: the crew game with nobody famous in it.
   No dealer is needed. The house plays itself, and any chair
   without a person in it is played by the computer.
   =========================================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, onValue, get, runTransaction }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";
import { sfx } from "./sfx.js?v=8";
import * as Crew from "./crew.js?v=8";
import * as C from "./crew-rules.js?v=8";
import { openLesson, seenLesson } from "./tutorial.js?v=8";

const $ = id => document.getElementById(id);
const uid = () => "s" + Math.random().toString(36).slice(2, 9);
const LS = { seat:"dmh.practice.seat", name:"dmh.practice.name" };
const load = k => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const store = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const MATES = ["Ash", "Juniper", "Flint", "Wren"];
const CHEATS = { hardread:1, deft:1, poker:1 };
const HOT = [{ hardread:1, deft:1 }, { poker:1 }, { deft:1, sly:1 }, { hardread:1, poker:1 }];     // one person in every chair: spread them out

const db = getDatabase(initializeApp(firebaseConfig));
let room = null, last = null, roomRef = null, code = null, seat = null, unsub = null;
let house = false, hot = false, hop = "";          // running the house, or sitting in all four chairs

function toast(msg){
  const t = $("toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2800);
}
const traits = give => Object.fromEntries(["hardread","deft","sly","poker","daring","fated"].map(id => [id, { cap:give[id] || 0, used:0 }]));
const bot = name => ({ id:uid(), name, kind:"pc", bot:true, claimed:false, dice:[], count:5, out:false, traits:traits({}) });
const fresh = r => { C.crewOf(r).forEach((s, i) => { s.traits = traits(s.bot ? {} : r.hot ? HOT[i] : CHEATS); }); C.start(r); };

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

/* ---------------- drawing ---------------- */

/* a press that starts on a button must end on the same button, so hold redraws until it lifts */
let pressing = false, waiting = false;
const lift = () => setTimeout(() => { pressing = false; if (waiting){ waiting = false; render(); } }, 0);
addEventListener("pointerdown", () => { pressing = true; clearTimeout(lift.t); lift.t = setTimeout(lift, 5000); sfx.unlock(); }, true);
["pointerup", "pointercancel"].forEach(e => addEventListener(e, lift, true));

function render(){
  if (pressing){ waiting = true; return; }
  const me = room && seat && C.seatOf(room, seat);
  const at = !!me || (room && house), lobby = at && room.phase === "lobby";
  $("view-door").hidden = at; $("view-table").hidden = !at;
  if (!at) return door();
  $("pWait").hidden = !lobby; $("crewStage").hidden = lobby; $("crewMe").hidden = house;
  if (lobby){ $("hTurn").textContent = "Waiting for a crew"; return; }
  if (hot && hopping()) return;
  $("hRound").textContent = room.round;
  const lead = C.crewOf(room).find(s => !s.bot);
  Crew.selfPlay(room, act, { dealer:house, lead:!!lead && lead.id === seat });
  Crew.render({ room, me:house ? null : seat, dealer:house, cast:false, hot:hot ? id => { seat = id; render(); } : null, act, toast, sfx, claim(){}, newTable:again, redraw:render });
}
/* One person in all four chairs: start each turn on somebody who has to sign, move along as
   each sign goes in, and finish on the caller. Tapping a face still goes anywhere. */
function hopping(){
  const c = room.crew; if (room.phase !== "bidding" || c.side !== "crew") return false;
  const left = C.crewOf(room).filter(s => s.id !== c.caller && !(c.signs || {})[s.id]), key = c.turnNo + ":" + left.length;
  if (hop === key) return false;
  const newTurn = !hop.startsWith(c.turnNo + ":"), fewer = +hop.split(":")[1] > left.length; hop = key;
  if (!newTurn && !fewer) return false;
  const to = left.length ? left[0].id : c.caller;
  if (newTurn || to === seat){ seat = to; return false; }
  setTimeout(() => { if (hop === key){ seat = to; render(); } }, 450);           // long enough to see the sign land
  return false;
}
function sounds(a, b){
  if (!a || !b || !a.crew || !b.crew) return;
  if (b.phase === "over" && a.phase !== "over") return sfx.over();
  if (b.reveal && (!a.reveal || a.reveal.id !== b.reveal.id)) return b.reveal.kind === "spot" ? sfx.spot() : sfx.challenge();
  if (b.phase === "bidding" && b.round !== a.round) return sfx.deal();
  if (b.phase !== "bidding") return;
  if (a.crew.turnNo !== b.crew.turnNo) return b.crew.side === "crew" ? sfx.turn() : sfx.bid();
  if (JSON.stringify(a.crew.signs || {}) !== JSON.stringify(b.crew.signs || {})) sfx.tick();
}

/* ---------------- sitting down ---------------- */

function attach(c){
  if (unsub) unsub();
  code = c; roomRef = ref(db, "rooms/" + c); last = null; Crew.reset();
  const u = new URL(location.href); u.search = "?t=" + c; history.replaceState(null, "", u);
  unsub = onValue(roomRef, snap => {
    const v = snap.val();
    if (!v || v.opponent !== "practice") return;
    if (last && v.round === 1 && last.phase === "over") Crew.reset();
    room = v; try { sounds(last, v); } catch {} last = JSON.parse(JSON.stringify(v)); render();
  }, () => toast("Lost the table. Reload to reconnect."));
}
const myName = () => $("pName").value.trim().slice(0, 14);

/* what the first screen offers depends on who is already at the table */
function door(){
  if (!code) return;
  const free = room ? C.crewOf(room).filter(s => s.bot).length : 4;
  $("pGo").textContent = "Join the crew"; $("pGo").hidden = !free; $("pLenField").hidden = true;
  $("pWhoField").hidden = free < 4; if (free < 4) $("pWho").value = "one";
  $("pHouse").hidden = !room || !!room.housed;
  $("pHint").textContent = !free && room && room.housed ? "This table is full." : free === 4 ? "Somebody is running the house. The first round is dealt when you sit down."
    : free ? "Take over one of the computer's chairs, or run the house." : "Every chair in the crew is taken, but nobody is running the house.";
}
function seatAll(r, name){                                    // one person, four chairs
  r.hot = true;
  C.crewOf(r).forEach((s, i) => { s.bot = false; s.claimed = true; if (!i) s.name = name; });
}
const remember = () => store(LS.seat, code + ":" + (house ? "house" : hot ? "all" : seat));

async function create(asHouse){
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ", name = myName(), all = !asHouse && $("pWho").value === "all";
  const mates = MATES.filter(n => n.toLowerCase() !== name.toLowerCase()).slice(0, asHouse ? 4 : 3).map(bot);
  const seats = asHouse ? mates : [{ ...bot(name), bot:false, claimed:true }, ...mates];
  const r = { v:2, mode:"crew", opponent:"practice", auto:!asHouse, housed:!!asHouse, length:+$("pLen").value, phase:"lobby", round:0,
    seats:[...seats, { id:uid(), name:"The House", kind:"npc", claimed:true, dice:[], count:5, out:false, traits:traits({}) }] };
  if (all) seatAll(r, name);
  if (!asHouse) fresh(r);
  for (let tries = 0; tries < 6; tries++){                      // never sit down on top of somebody else's table
    const c = Array.from({ length:4 }, () => A[Math.floor(Math.random() * A.length)]).join("");
    const res = await runTransaction(ref(db, "rooms/" + c), cur => cur ? undefined : JSON.parse(JSON.stringify(r)), { applyLocally:false });
    if (res.committed){ house = !!asHouse; hot = all; seat = asHouse ? null : r.seats[0].id; attach(c); return remember(); }
  }
  toast("Could not find a free table. Try again.");
}
/* a friend takes over one of the computer's chairs, dice and all, even in the middle of a round */
async function sit(){
  const name = myName(), all = $("pWho").value === "all"; let got = null, full = false;
  await act(r => {
    got = null; full = false;
    const bots = C.crewOf(r).filter(x => x.bot), s = bots[0];
    if (!s || (all && bots.length < 4)){ full = true; return false; }
    if (C.crewOf(r).some(x => x !== s && x.name.toLowerCase() === name.toLowerCase())){
      if (!all && C.crewOf(r).some(x => !x.bot && x.name.toLowerCase() === name.toLowerCase())){ got = "dup"; return false; }
      C.crewOf(r).find(x => x !== s && x.name.toLowerCase() === name.toLowerCase()).name = s.name;      // swap with the computer's name
    }
    s.name = name;
    if (all) seatAll(r, name); else { s.bot = false; s.claimed = true; if (r.crew) s.traits = traits(CHEATS); }
    if (r.phase === "lobby") fresh(r);
    got = s.id;
  });
  if (got === "dup") return toast("Somebody at this table already has that name.");
  if (!got) return toast(full ? "Those chairs have just been taken." : "Could not sit down. Try again.");
  seat = got; hot = all; remember(); render();
}
async function runHouse(){
  if (!code) return create(true);
  const ok = await act(r => { if (r.housed) return false; r.housed = true; r.auto = false; });
  if (!ok) return toast("Somebody is already running the house.");
  house = true; remember(); render();
}
function again(){ $("finale").hidden = true; act(r => { if (r.phase !== "over") return false; fresh(r); }); }

let going = false;
$("pGo").onclick = async () => {
  if (!myName()){ $("pName").focus(); return toast("Put a name in first."); }
  if (going) return;
  if (!seenLesson()) return openLesson(() => $("pGo").click(), "Start playing");      // first time here: learn it, then sit down
  going = true; store(LS.name, myName());
  try { await (code ? sit() : create()); } catch (e){ console.warn(e); toast("Could not reach the table. Check your connection."); }
  going = false;
};
$("pHouse").onclick = async () => {
  if (going) return; going = true;
  try { await runHouse(); } catch (e){ console.warn(e); toast("Could not reach the table. Check your connection."); }
  going = false;
};
$("pName").onkeydown = e => { if (e.key === "Enter") $("pGo").click(); };
$("pInvite").onclick = $("pInvite2").onclick = async () => {
  try { await navigator.clipboard.writeText(location.href); toast("Link copied. Send it to whoever is playing."); }
  catch { toast(location.href); }
};
$("pAgain").onclick = again;
$("finClose").onclick = () => { $("finale").hidden = true; };
$("fbCopy").onclick = async () => {
  const q = [1, 2, 3].map(i => document.querySelector(`label[for=fb${i}]`).textContent + "\n" + ($("fb" + i).value.trim() || "(no answer)"));
  const won = room && room.ending && room.ending.kind === "crewwin";
  const text = `Liar's Dice, ${won ? "we won" : "we lost"} in ${room.round} rounds.\n\n` + q.join("\n\n");
  try { await navigator.clipboard.writeText(text); toast("Copied. Paste it into a message."); } catch { toast("Could not copy. Select the text instead."); }
};
const paint = () => { $("btnSound").textContent = sfx.label(); };
paint(); $("btnSound").onclick = () => { sfx.cycle(); paint(); sfx.unlock(); sfx.bid(); };

/* ---------------- boot ---------------- */

$("pHow").innerHTML = $("pHow2").innerHTML = Crew.howto("practice");
$("pName").value = load(LS.name);
const t = (new URLSearchParams(location.search).get("t") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
if (t.length === 4) get(ref(db, "rooms/" + t)).then(snap => {
  const v = snap.val();
  if (!v || v.opponent !== "practice"){ history.replaceState(null, "", location.pathname); return toast("That table has gone. Start a new one."); }
  const [c, id] = load(LS.seat).split(":");
  if (c === t){
    if (id === "house" && v.housed) house = true;
    else if (id === "all" && v.hot){ hot = true; seat = C.crewOf(v)[0].id; }
    else if (C.seatOf(v, id) && !C.seatOf(v, id).bot) seat = id;
  }
  attach(t);
}).catch(() => toast("Could not reach the table. Check your connection."));
