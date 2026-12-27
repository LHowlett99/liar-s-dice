/* ===========================================================
   The crew table: the page for the players-against-the-house game.
   The rules live in crew-rules.js. This file only draws the room
   and turns taps into actions.
   =========================================================== */

import * as C from "./crew-rules.js?v=8";
import { avatarHTML } from "./cast.js?v=8";

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
const PIPS = {1:[3],2:[1,5],3:[1,3,5],4:[1,2,4,5],5:[1,2,3,4,5],6:[1,2,6,7,4,5]};
const die = (v, cls = "") => `<div class="die ${cls}${v === 1 ? " wild" : ""}" role="img" aria-label="${v}">${PIPS[v].map(p => `<i class="pip p${p}"></i>`).join("")}</div>`;
const hand = (d, cls = "sm") => (d || []).map(v => die(v, cls)).join("");
const hidden = n => Array.from({ length:n }, () => `<div class="die sm hidden"></div>`).join("");
const first = n => /^(the|mr|mrs|ms|miss|mx|dr|sir|dame|lord|lady|captain|capt|professor|prof|king|queen|old|big|little)\.? /i.test(n) ? String(n) : String(n).replace(/^Sister /, "").split(" ")[0];
const WORD = { 1:"ones", 2:"twos", 3:"threes", 4:"fours", 5:"fives", 6:"sixes" };
const word = (f, n) => n === 1 ? (f === 6 ? "six" : WORD[f].slice(0, -1)) : WORD[f];

/* One-line prompts, each shown for the first turn it matters and never again on this device */
let seenTips = null;
function coach(r, me, key, text){
  if (!seenTips) try { seenTips = JSON.parse(localStorage.getItem("dmh.tips")) || {}; } catch { seenTips = {}; }
  const turn = r.seats[0].id + ":" + r.round + ":" + r.crew.turnNo;
  if (seenTips[key] && seenTips[key] !== turn) return "";
  if (!seenTips[key]){ seenTips[key] = turn; try { localStorage.setItem("dmh.tips", JSON.stringify(seenTips)); } catch {} }
  return `<p class="coach" data-tip="${key}"><b class="ct">First time</b>${text}</p>`;
}
const claim = r => `${r.bid.count} ${word(r.bid.face, r.bid.count)}`;
/* what the standing bid means, in plain words */
const meaning = (r, me) => `<p class="hint">The bid says there are at least <b>${claim(r)}</b> among all ${C.pot(r)} dice, counting ones. You hold ${C.counts(me.dice, r.bid.face)}.</p>`;

/* the crocodile is "he"; a house of two, or a nameless one, is "the house" */
const He = r => r.opponent === "sinner" ? "He" : "The house", he = r => r.opponent === "sinner" ? "he" : "the house";
const him = r => r.opponent === "sinner" ? "him" : "the house";

const CHEATS = [
  { id:"hardread", name:"Hard Read",    skill:"Insight",         desc:"See all of a house player's dice. Only you see them, so sign it to the others." },
  { id:"deft",     name:"Deft Hands",   skill:"Sleight of Hand", desc:"Change one of your dice to any number." },
  { id:"sly",      name:"Sly Reveal",   skill:"Stealth",         desc:"Show your dice to the whole crew, and nobody else." },
  { id:"poker",    name:"Poker Face",   skill:"Deception",       desc:"When the crew is caught bluffing, talk your way out with a check instead of losing dice." },
  { id:"daring",   name:"Daring Dicer", skill:"Dice set",        desc:"Change any number of your dice." },
  { id:"fated",    name:"Fated Luck",   skill:"Any",             desc:"Reroll every die you have." }
];

/* things the house can say, for the dealer to read or ignore */
const LINES = {
  sinner: {
    open: ["Ladies first. Gentlemen first. Lunch first. I ain't particular.", "Go on, I'll start us off. It's my table.", "Fresh bones. Listen to 'em rattle.", "Sit up straight now. This one's for money."],
    bid:  ["That's what I got, and I'm a truthful fella.", "Raise it. My belly says so, and it ain't been wrong since Tuesday.", "Look at my face. Is that the face of a liar?", "Four of you countin' on your fingers. I only got the three.", "I'll go up. I got all night, and you got till sunup.", "Mm. I can smell them dice from here."],
    call: ["Naw. Turn 'em over.", "That's a lie, and it ain't even a pretty one.", "I seen better bluffin' off a drowned man.", "Show me. All of you. Slow."],
    caught: n => [`I seen that, ${n}. I got eyes on the sides of my head, darlin'.`, `${n}, you got a twitch in them fingers?`, `Wavin' at somebody, ${n}?`],
    lost: ["Heh. Heh heh. Take 'em. They was my bad ones.", "You're countin' cards. Ain't no cards. You're countin' somethin'.", "Do that again. I dare you to do that again."],
    won:  ["That's one off each of you. Pass 'em down here.", "All four of you wrong at once. That takes teamwork.", "Clink, clink, clink, clink. Prettiest sound on the river."]
  },
  king: {
    open: ["Lyla, sweetheart, start us off gentle.", "House opens. House always opens smilin'."],
    bid:  ["We'll go up.", "Lyla likes it, so I like it.", "Up again. Try and keep pace."],
    call: ["No. I don't believe you do.", "Turn them over, friends."],
    caught: n => [`Was that for me, ${n}?`, `Careful with those hands, ${n}. We know that game.`],
    lost: ["Well played. Lyla, stop laughing.", "That one stung."],
    won:  ["A die each, thank you kindly.", "Every one of you. How generous."]
  },
  practice: {
    open: ["My table, so I will start.", "Cups up. Here we go."],
    bid:  ["I will go one better.", "Up it goes.", "Still feeling lucky?", "I like my chances."],
    call: ["No. Show me.", "I think you made that up."],
    caught: n => [`I saw that, ${n}.`, `Busy hands, ${n}.`], lost: ["Well spotted.", "That one hurt."], won: ["One each, please.", "Thank you kindly."]
  },
  test: { open:["I open."], bid:["I raise."], call:["I do not believe you."], caught:n => [`I saw that, ${n}.`], lost:["Fair."], won:["A die each."] }
};

/* what this device is in the middle of; the room itself is never changed here */
let X = null;                                      // { room, me, dealer, cast, act, toast, sfx, claim, newTable, over }
let draft = { key:"", count:1, face:2 };
let armed = null, picked = null, sel = -1, tab = false, manual = false, table = false, seenReveal = null, revTimer = null, seenOver = null, lastRound = null, busy = false;

export function reset(){ armed = picked = null; sel = -1; seenReveal = seenOver = lastRound = null; clearTimeout(revTimer); manual = table = false; }

/* start on a sensible bid: an opening worth making, or the smallest raise */
function syncDraft(r, me){
  const key = r.round + ":" + r.crew.turnNo;
  if (draft.key === key) return;
  armed = armed && ["deft", "daring"].includes(armed) ? armed : null;
  const mine = me && me.kind === "pc" ? me.dice || [] : C.houseOf(r).flatMap(s => s.dice || []);
  const best = [2,3,4,5,6].map(f => [C.counts(mine, f), f]).sort((a, b) => b[0] - a[0])[0][1];
  const p = C.pot(r), b = r.bid;
  draft = !b ? { key, count:Math.max(1, Math.round(p / 4)), face:best }
    : b.count < p ? { key, count:b.count + 1, face:b.face } : { key, count:b.count, face:Math.min(6, b.face + 1) };
}

async function go(fn, late = "Too late, the table has moved on."){
  if (busy) return; busy = true;
  try { const ok = await X.act(fn); if (ok === false) X.toast(late); return ok; }
  finally { busy = false; if (X && X.room) X.redraw(); }
}

/* ---------------- drawing ---------------- */

/* leave a part of the page alone when nothing in it changed, so buttons keep still */
const drawn = {};
function put(id, html){ if (drawn[id] !== html || !$(id).firstChild){ $(id).innerHTML = html; drawn[id] = html; } }

export function render(ctx){
  X = ctx;
  const r = X.room, c = r.crew, me = X.me ? C.seatOf(r, X.me) : null;
  const focus = document.activeElement && document.activeElement.id;
  syncDraft(r, me);
  if (picked && (!me || r.phase !== "bidding" || picked.length !== (me.dice || []).length)){ picked = null; armed = null; sel = -1; }
  $("hTurn").innerHTML = headline(r, me);
  put("crewScene", scene(r));
  put("crewMates", mates(r, me));
  put("crewMe", mine(r, me));
  $("crewMe").classList.toggle("calling", !!me && r.phase === "bidding" && c.side === "crew" && c.caller === me.id);
  $("crewCheats").hidden = !me || r.phase === "over";
  put("crewCheatsBody", me ? cheats(r, me) : "");
  $("dealerCard").hidden = !X.dealer;
  if (X.dealer) put("dealerBody", dealer(r));
  $("log").innerHTML = (r.log || []).map(l => `<li>${l}</li>`).join("");
  wire(r, me);
  if (focus && $(focus) && document.activeElement !== $(focus)) $(focus).focus({ preventScroll:true });
  lastRound = r.round;
  reveal(r, me);
  finale(r);
}

function headline(r, me){
  const c = r.crew;
  if (r.phase === "over") return `<span class="you">${r.ending && r.ending.kind === "crewwin" ? "The crew wins" : "The house wins"}</span>`;
  if (r.phase === "reveal") return "Dice on the table";
  if (c.side === "house") return X.dealer && !me ? `<span class="you">${esc(C.seatOf(r, r.turn).name)} to move</span>` : `${r.opponent === "sinner" ? "He" : esc(C.seatOf(r, r.turn).name)} is deciding`;
  if (me && c.caller === me.id) return `<span class="you">You call it for the crew</span>`;
  const n = esc(first(C.seatOf(r, c.caller).name));
  return me ? `<span class="you">Sign to ${n}</span>` : `${n} is calling for the crew`;
}

/* a dice cup, for a table with nobody famous at it */
const CUP = `<svg class="cs-cup" viewBox="0 0 220 200" aria-hidden="true"><g fill="none" stroke="#000" stroke-opacity=".35" stroke-width="3">
  <g transform="rotate(-24 120 90)"><path d="M66 34 L82 150 Q120 166 158 150 L174 34 Z" fill="#6B3F24"/><path d="M70 62 Q120 78 170 62 L168 78 Q120 94 72 78 Z" fill="#8F5A33"/>
  <ellipse cx="120" cy="34" rx="54" ry="15" fill="#2A160B"/></g>
  <g transform="translate(22 142) rotate(-12)"><rect width="42" height="42" rx="9" fill="#F4EEDC"/><g fill="#1A1C22" stroke="none"><circle cx="11" cy="11" r="4"/><circle cx="31" cy="11" r="4"/><circle cx="21" cy="21" r="4"/><circle cx="11" cy="31" r="4"/><circle cx="31" cy="31" r="4"/></g></g>
  <g transform="translate(78 152) rotate(9)"><rect width="38" height="38" rx="8" fill="#BFEBD3"/><circle cx="19" cy="19" r="5" fill="#1A1C22" stroke="none"/></g></g></svg>`;

/* the house, his dice, and the standing bid */
function scene(r){
  const h = C.houseOf(r), lone = h.length === 1, croc = r.opponent === "sinner", b = r.bid;
  const show = s => (X.dealer && !X.cast) || r.phase === "over";
  const by = b && C.seatOf(r, b.by);
  const guests = croc ? ["bartender", "musician", "roller", "ghast", "ghoul"].map(g => `<img src="img/guest-${g}.webp" alt="">`).join("") : "";
  return `${croc ? `<div class="cs-floor"></div><div class="cs-guests" aria-hidden="true">${guests}</div><img class="cs-croc${r.phase === "bidding" && r.crew.side === "house" ? " on" : ""}" src="img/croc-bust.webp" alt="">` : ""}
    ${r.opponent === "practice" ? CUP : ""}
    <div class="cs-in">
      <div class="cs-house">${h.map(s => `<div class="cs-seat${r.turn === s.id && r.phase === "bidding" ? " turn" : ""}">
        ${croc ? "" : avatarHTML(s.name, "npc")}
        <div><b>${esc(s.name)}</b><span class="cs-n">${s.count} ${s.count === 1 ? "die" : "dice"}</span>
        <span class="mini">${show(s) ? hand(s.dice) : hidden((s.dice || []).length)}</span></div></div>`).join("")}</div>
      <div class="cs-bid${b ? (b.side === "crew" ? " ours" : " his") : ""}">
        <span class="eyebrow">${b ? (b.side === "crew" ? `${esc(first(by.name))} bid for the crew` : `${esc(first(by.name) === "Mister" ? "He" : first(by.name))} says there are at least`) : r.phase === "over" ? "The game is over" : "No bid yet"}</span>
        <span class="cs-v">${b ? `${b.count}<i>&times;</i>${die(b.face)}` : "&mdash;"}</span>
        <span class="cs-pot">${C.pot(r)} dice on the table, ones are wild</span>
      </div>
      ${r.auto && !X.dealer && r.phase === "bidding" && b && b.side === "house" ? `<p class="say cs-say">&ldquo;${esc(line(r, "bid"))}&rdquo;</p>` : ""}
    </div>`;
}

const signHTML = (v, cls = "") => v === "liar" ? `<span class="sg liar ${cls}">liar</span>` : v ? `<span class="sg ${cls}">${die(+v, "xs")}</span>` : "";

/* the four of them, side by side */
function mates(r, me){
  const c = r.crew, crewTurn = r.phase === "bidding" && c.side === "crew", see = (me || r.phase === "over") && !X.cast;
  const lives = C.crewLives(r), start = C.startDice(r), next = C.nextCaller(r);
  return `<div class="cm-head"><b>${X.hot ? "Tap a face to switch" : X.dealer && !me ? "The crew" : "Your crew"}</b>
      <span class="cm-lives" title="Dice each">${Array.from({ length:start }, (_, i) => `<i class="${i < lives ? "on" : ""}"></i>`).join("")}</span>
      <span class="cm-each">${lives} ${lives === 1 ? "die" : "dice"} each</span></div>
    <ul class="cm-row" style="--n:${Math.min(4, C.crewOf(r).length)}">${C.crewOf(r).map(s => {
      const calling = crewTurn && c.caller === s.id, v = (c.signs || {})[s.id], past = ((c.past || {})[s.id] || []).slice(-3);
      const bubble = calling ? `<span class="cm-tag call">${r.opponent === "sinner" ? `<img src="img/chip.webp" alt="">` : "&#9670; "}calls</span>`
        : crewTurn ? (v ? (see ? `<span class="cm-tag sent">${signHTML(v)}</span>` : `<span class="cm-tag sent">signed</span>`) : `<span class="cm-tag wait">${s.bot ? "thinking" : s.claimed ? "no sign yet" : "empty chair"}</span>`)
        : next === s.id && r.phase === "bidding" ? `<span class="cm-tag next">calls next</span>` : `<span class="cm-tag none">&nbsp;</span>`;
      const seen = c.caught && c.caught.seat === s.id;
      return `<li ${X.hot ? `data-chair="${s.id}" role="button" tabindex="0"` : ""} class="cm${X.hot ? " hot" : ""}${calling ? " calling" : ""}${me && s.id === me.id ? " mine" : ""}${v && crewTurn ? " signed" : ""}">
        ${avatarHTML(s.name, "cmav")}<b>${me && s.id === me.id && !X.hot ? "You" : esc(first(s.name))}</b>${bubble}
        <span class="cm-past"${see && Object.keys(c.past || {}).length ? "" : " hidden"}>${see ? past.map((p, i) => signHTML(p, seen && i === past.length - 1 ? "seen" : "old")).join("") : ""}</span></li>`;
    }).join("")}</ul>
    ${c.caught && r.phase === "bidding" ? `<p class="cm-caught">${He(r)} caught <b>${esc(first(C.seatOf(r, c.caught.seat).name))}</b> signing ${c.caught.val === "liar" ? `that ${he(r)} was lying` : WORD[c.caught.val]}.</p>` : ""}`;
}

/* about how many of a face there are, going by the dice you can see */
function typical(r, me, f){
  const from = [...new Set(shown(r, me).map(v => v.from))], seen = me.dice.concat(...from.map(id => shown(r, me).filter(v => v.from === id).pop().dice));
  const dice = seen, other = C.pot(r) - dice.length;
  return Math.round(C.counts(dice, f) + other * (f === 1 ? 1/6 : 1/3));
}

const shown = (r, me) => (r.reveals || []).filter(v => v.to === me.id || (v.to === "crew" && v.from !== me.id));

function mine(r, me){
  if (!me){
    if (X.dealer) return "";
    const free = C.crewOf(r).filter(s => !s.claimed);
    return `<p class="eyebrow">You are watching</p>` + (free.length
      ? `<p class="hint" style="margin-top:8px">If one of these is you, sit down:</p><div class="actions" style="margin-top:10px">${free.map(s => `<button class="btn" data-sit="${s.id}">${esc(s.name)}</button>`).join("")}</div>`
      : `<p class="hint" style="margin-top:8px">Every chair is taken.</p>`);
  }
  const c = r.crew, dice = picked || me.dice || [], editing = armed === "deft" || armed === "daring";
  let h = `<div class="hand-head"><p class="eyebrow">${X.cast ? "Hand hidden" : esc(me.name) + ", your dice"}</p>
      <p class="hand-meta">${editing ? "tap a die to change it" : "only you can see these"}</p></div>
    <div class="dice">${X.cast ? hidden(dice.length) : dice.map((d, i) => editing
      ? `<button class="diebtn${sel === i ? " sel" : ""}" data-die="${i}">${die(d)}</button>` : die(d, r.round !== lastRound ? "roll" : "")).join("")}</div>`;
  if (editing && sel >= 0) h += `<div class="note"><b>New face</b><div class="faces">${[1,2,3,4,5,6].map(v => `<button data-new="${v}">${die(v, "sm")}</button>`).join("")}</div></div>`;
  if (editing) h += `<div class="actions" style="margin-top:12px"><button class="btn primary" id="xDone" ${picked && picked.some((d, i) => d !== me.dice[i]) ? "" : "disabled"}>Swap them</button><button class="btn ghost" id="xCancel">Leave them alone</button></div>`;
  if (!X.cast) shown(r, me).forEach(v => {
    const from = C.seatOf(r, v.from);
    h += `<div class="note green"><b>${v.to === "crew" ? `${esc(first(from.name))} shows the crew` : `${esc(from.name)}, seen by you alone`}</b><span class="mini">${hand(v.dice)}</span></div>`;
  });
  if (editing) return h;
  return h + `<div class="controls">${controls(r, me)}</div>`;
}

function controls(r, me){
  const c = r.crew;
  if (r.phase === "over") return `<p class="hint">That is the game.</p>`;
  if (r.phase === "reveal") return `<div class="actions">${r.auto && !r.pokerFace ? `<button class="btn primary" id="xNext">Next round</button>` : ""}<button class="btn" id="xShow">Show the dice again</button></div>`;
  if (c.side === "house") return (c.caught && !X.cast ? coach(r, me, "caught", `Each time the crew bids, one sign is caught, picked at random. ${He(r)} knows what ${c.caught.seat === me.id ? "you" : esc(first(C.seatOf(r, c.caught.seat).name))} signed.`) : "") + `<p class="hint big">${C.nextCaller(r) === me.id ? "<b>You call it next.</b>" : `<b>${esc(first((C.seatOf(r, C.nextCaller(r)) || {}).name || "Somebody"))}</b> calls it next.`}</p>`;
  const caller = C.seatOf(r, c.caller);
  if (c.caller !== me.id){
    const v = (c.signs || {})[me.id];
    const tip = X.cast ? "" : r.bid
      ? coach(r, me, "signbid", `Sign the number you have most of, and ones count as every number. If you don't believe the bid, sign that ${he(r)} is lying.`) + meaning(r, me)
      : coach(r, me, "sign", `Sign the number you have most of. Ones count as every number. ${esc(first(caller.name))} uses your signs to choose a bid.`);
    return `${tip}<p class="ask"><b>What should ${esc(first(caller.name))} do?</b> ${v ? "Sent. Tap another to change it." : "Send one sign."}</p>
      <div class="signs">${[1,2,3,4,5,6].map(f => `<button class="sign${v === f ? " on" : ""}" data-sign="${f}" aria-pressed="${v === f}">${die(f, "sm")}<small>${X.cast ? "" : "have " + C.counts(me.dice, f)}</small></button>`).join("")}</div>
      ${r.bid ? `<button class="btn danger wide${v === "liar" ? " on" : ""}" data-sign="liar" aria-pressed="${v === "liar"}">${He(r)} is lying, call it</button>` : ""}
      <p class="hint">Your crew sees every sign. ${He(r)} catches one of them each turn${r.auto ? "." : ", and hears anything you say out loud."}</p>`;
  }
  const others = C.crewOf(r).filter(s => s.id !== me.id && (s.claimed || s.bot)), got = others.filter(s => (c.signs || {})[s.id]).length;
  const ok = C.beats(r.bid, draft.count, draft.face), typ = typical(r, me, draft.face);
  const tip = X.cast ? "" : r.bid
    ? (coach(r, me, "call", `You decide for the whole crew. Raise the bid if you think it could be true, or say ${he(r)} is lying if it sounds too high.`)
      || (usable(r, me, "hardread") ? coach(r, me, "hardread", `Can't tell if it's true? <b>Hard Read</b>, under Your cheats, shows you the house's dice.`) : "")) + meaning(r, me)
    : coach(r, me, "open", `You make the first bid for the crew. Say how many of one number you think are on the whole table. Your crew's signs tell you what they hold.`);
  return `${tip}${others.length ? `<p class="ask"><b>Your call.</b> ${got === others.length ? "All the signs are in." : `${got} of ${others.length} signs in.`}</p>` : ""}
    ${r.bid ? `<div class="actions two"><button class="btn danger" id="xLiar">${He(r)} is lying</button><button class="btn spot" id="xSpot">Spot on</button></div><p class="or"><span>or raise it</span></p>` : ""}
    <div class="bidrow">${stepper("x")}${facesHTML("face")}</div>
    <button class="btn primary wide" id="xBid" ${ok ? "" : "disabled"}>${ok ? `Bid ${draft.count} &times; ${WORD[draft.face]}` : "Too low, go higher"}</button>
    ${X.cast ? "" : `<p class="hint">You have ${C.counts(me.dice, draft.face)}. ${shown(r, me).length ? "Counting the dice you have seen," : "With average luck"} there are about <b>${typ}</b> ${word(draft.face, typ)} on the table.</p>`}
    ${r.bid ? `<p class="hint"><b>Spot on</b> means exactly ${r.bid.count}. Right wins the crew a die back each${C.crewLives(r) >= C.startDice(r) ? " (you are full)" : ""}, wrong costs you all one.</p>` : ""}
    ${others.length && !(c.handed || {})[me.id] ? `<details class="pass"><summary>Hand the call to someone else (once a game)</summary><div class="actions">${others.map(s => `<button class="btn sm" data-hand="${s.id}">${esc(first(s.name))}</button>`).join("")}</div></details>` : ""}`;
}
const stepper = p => `<div class="stepper"><button id="${p}Minus" aria-label="Fewer">&minus;</button><div class="n">${draft.count}</div><button id="${p}Plus" aria-label="More">+</button></div>`;
const facesHTML = a => `<div class="faces">${[1,2,3,4,5,6].map(f => `<button class="${draft.face === f ? "on" : ""}" data-${a}="${f}" aria-label="${WORD[f]}">${die(f, "sm")}</button>`).join("")}</div>`;

const left = (s, id) => { const t = (s.traits || {})[id]; return t ? t.cap - t.used : 0; };
function usable(r, me, id){ return left(me, id) > 0 && (id === "poker" ? C.pokerOpen(r) : r.phase === "bidding" && (me.dice || []).length > 0); }
function cheats(r, me){
  const own = CHEATS.filter(t => ((me.traits || {})[t.id] || {}).cap > 0);
  if (!own.length) return `<p class="hint">No cheats on this character sheet.</p>`;
  return `<p class="hint" style="margin-bottom:10px">Use one at any time, on anybody's turn.</p><div class="traits">${own.map(t => {
    const n = left(me, t.id), cap = me.traits[t.id].cap;
    return `<button class="trait${armed === t.id ? " armed" : ""}" data-cheat="${t.id}" ${usable(r, me, t.id) ? "" : "disabled"}>
      <b>${t.name}<span class="marks" title="${n} of ${cap} left">${Array.from({ length:cap }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</span></b>
      <span>${t.skill} &middot; ${t.desc}</span></button>`; }).join("")}</div>
    ${armed === "hardread" && C.houseOf(r).length > 1 ? `<div class="note"><b>Read whom?</b><div class="actions">${C.houseOf(r).filter(s => s.count).map(s => `<button class="btn sm" data-read="${s.id}">${esc(s.name)}</button>`).join("")}</div></div>` : ""}`;
}

/* ---------------- the dealer ---------------- */

const line = (r, kind, n) => {
  const set = (LINES[r.opponent] || LINES.test)[kind], a = typeof set === "function" ? set(n) : set;
  return a[(r.round * 3 + r.crew.turnNo) % a.length];
};
const say = t => `<p class="say">&ldquo;${esc(t)}&rdquo;</p>`;

function dealer(r){
  const c = r.crew, seat = C.seatOf(r, r.turn);
  let h = "";
  if (r.pokerFace){
    const s = C.seatOf(r, r.pokerFace.by), ch = C.seatOf(r, r.reveal.challenger);
    h += `<div class="note mag"><b>Poker Face, ${esc(s.name)}</b>${r.opponent === "practice" ? "They have to talk you out of it. Let the app decide, or judge the story yourself." : `Charisma (Deception) against DC 15 or ${esc(ch.name)}'s Wisdom score, whichever is higher.`} If it works nobody loses a die and you deal again.
      <div class="actions" style="margin-top:10px"><button class="btn primary" id="dPfWin">It worked</button><button class="btn" id="dPfLose">It failed</button>${r.opponent === "practice" ? `<button class="btn" id="dPfRoll">Let the app decide</button>` : ""}</div></div>`;
  } else if (r.phase === "reveal"){
    const lost = r.reveal.loser === "house";
    h += `${say(line(r, lost ? "lost" : "won"))}<div class="actions" style="margin-top:12px"><button class="btn primary" id="dNext">Next round</button><button class="btn ghost" id="xShow">Show the dice again</button></div>`;
  } else if (r.phase === "over"){
    h += `<div class="actions"><button class="btn primary" id="dNew">New table</button></div>`;
  } else if (c.side === "house"){
    const a = C.advise(r), b = r.bid, pc = Math.round(a.truth * 100), opt = o => `${o.count} &times; ${WORD[o.face]}`;
    const odds = p => p > .8 ? "very likely true" : p > .55 ? "probably true" : p > .35 ? "a coin toss" : p > .15 ? "a bluff" : "a wild bluff";
    const btn = (o, id, main, tag) => o ? `<button class="btn${main ? " primary" : ""} dopt" id="${id}">Bid ${opt(o)}<small>${tag}, ${odds(o.p)}</small></button>` : "";
    const callBtn = b ? `<button class="btn ${a.callIt ? "danger" : ""} dopt" id="dLiar">Call them liars<small>their bid is ${odds(a.truth)}</small></button>` : "";
    if (c.caught) h += `<div class="note"><b>${He(r)} caught a sign</b>${esc(C.seatOf(r, c.caught.seat).name)} signed ${c.caught.val === "liar" ? `that ${he(r)} was lying` : WORD[c.caught.val]}.${say(line(r, "caught", first(C.seatOf(r, c.caught.seat).name)))}</div>`;
    h += `<div class="housemove"><div class="hm-head">${avatarHTML(seat.name, "npc")}<div><b>${esc(seat.name)} to move</b><span class="mini">${X.cast ? hidden((seat.dice || []).length) : hand(seat.dice)}</span></div></div>
      ${r.auto ? `<p class="hint big">The house is playing itself. One moment.</p>` : `<button class="btn primary wide" id="dPlay">Play the house's move for me</button>`}
      ${say(line(r, a.callIt ? "call" : b ? "bid" : "open"))}
      <p class="eyebrow" style="margin:12px 0 6px">${a.callIt ? "Or choose: I would call it" : "Or choose a bid"}</p>
      <div class="dopts">${a.callIt ? callBtn + btn(a.safe, "dSafe", false, "keep going") : btn(a.safe, "dSafe", false, "steady") + btn(a.bold, "dBold", false, "pushy") + callBtn}</div>
      <p class="hint">This uses only the house's own dice, the bids, and the sign caught.${b ? ` The house holds ${a.own} of the ${WORD[b.face]}.` : ""}</p>
      <details id="dManual" ${manual ? "open" : ""}><summary>Pick the bid yourself</summary><div class="bidrow">${stepper("h")}${facesHTML("hface")}</div>
        <button class="btn" id="dBid" ${C.beats(b, draft.count, draft.face) ? "" : "disabled"}>${C.beats(b, draft.count, draft.face) ? `Bid ${draft.count} &times; ${WORD[draft.face]}` : "Too low, go higher"}</button></details></div>`;
  } else {
    const wait = C.crewOf(r).filter(s => s.id !== c.caller && s.claimed && !(c.signs || {})[s.id]).map(s => first(s.name));
    if (r.bid && r.bid.side === "house") h += say(line(r, "bid"));
    h += `<p class="hint big"><b>${esc(seat.name)}</b> is calling for the crew. ${wait.length ? `No sign yet from ${esc(C.names(wait))}. Signs are optional.` : "All the signs are in."}</p>
      <details><summary>${esc(first(seat.name))} is away? Give the call to someone else</summary><div class="actions">${C.crewOf(r).filter(s => s.id !== c.caller).map(s => `<button class="btn sm" data-setcaller="${s.id}">${esc(s.name)}</button>`).join("")}</div></details>`;
  }
  h += `<label class="autock"><input type="checkbox" id="dAuto" ${r.auto ? "checked" : ""}> <span><b>The house plays itself.</b> You only do the talking.</span></label>`;
  h += `<details id="dTable" ${table ? "open" : ""}><summary>Chairs, redeal and new table</summary><div class="scroll"><table class="tbl"><tbody>${r.seats.map(s => `<tr><td>${esc(s.name)}${s.kind === "pc" && !s.claimed ? " <span class='st'>empty chair</span>" : ""}</td>
      <td>${s.kind === "npc" ? "the house" : `${s.count} ${s.count === 1 ? "die" : "dice"}`}</td>
      <td>${s.kind === "pc" && s.claimed && r.opponent !== "practice" ? `<button class="btn ghost sm" data-free="${s.id}">Free chair</button>` : ""}</td></tr>`).join("")}</tbody></table></div>
      <div class="actions" style="margin-top:10px">${r.phase === "bidding" ? `<button class="btn ghost sm" id="dRedeal">Redeal this round</button>` : ""}<button class="btn ghost sm" id="dNewT">New table</button></div></details>`;
  if (r.opponent === "sinner") h += `<details><summary>Insulting his record as a pirate captain</summary><p class="hint">Bonus Action, DC 15 Wisdom save or he takes 10 psychic damage and has Disadvantage against everyone but the speaker. When his last die goes he roars, flips the table and forfeits.</p></details>`;
  return h;
}

/* ---------------- taps ---------------- */

function wire(r, me){
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  const all = (q, fn) => document.querySelectorAll("#crewStage " + q + ", #dealerCard " + q).forEach(b => { b.onclick = () => fn(b); });
  const t = r.crew.turnNo, redraw = X.redraw, max = C.pot(r);
  const step = d => { draft.count = Math.min(max, Math.max(1, draft.count + d)); redraw(); };
  ["x", "h"].forEach(p => { on(p + "Minus", () => step(-1)); on(p + "Plus", () => step(1)); });
  all("[data-face]", b => { draft.face = +b.dataset.face; redraw(); });
  all("[data-hface]", b => { draft.face = +b.dataset.hface; manual = true; redraw(); });
  all("[data-chair]", b => X.hot(b.dataset.chair));
  all("[data-sit]", b => X.claim(b.dataset.sit));
  all("[data-sign]", b => { const v = b.dataset.sign === "liar" ? "liar" : +b.dataset.sign; go(R => C.sign(R, t, me.id, v)); });
  const mineNow = R => R.crew && R.crew.side === "crew" && R.crew.caller === X.me;
  const { count, face } = draft;
  on("xBid",  () => go(R => mineNow(R) && C.bid(R, t, count, face)));
  on("xLiar", () => go(R => mineNow(R) && C.call(R, t, "challenge")));
  on("xSpot", () => go(R => mineNow(R) && C.call(R, t, "spot")));
  all("[data-hand]", b => go(R => mineNow(R) && C.handOver(R, t, b.dataset.hand)));
  on("xShow", () => { seenReveal = null; reveal(r, me); });

  all("[data-cheat]", b => {
    const id = b.dataset.cheat;
    if (armed === id){ armed = picked = null; sel = -1; return redraw(); }
    if (id === "fated" || id === "sly" || id === "poker") return go(R => C.cheat(R, me.id, id));
    const h = C.houseOf(r).filter(s => s.count);
    if (id === "hardread" && h.length === 1) return go(R => C.cheat(R, me.id, id, h[0].id));
    armed = id; sel = -1; picked = id === "hardread" ? null : me.dice.slice(); redraw();
    if (picked) $("crewMe").scrollIntoView({ block:"nearest" });
  });
  all("[data-read]", b => { armed = null; go(R => C.cheat(R, me.id, "hardread", b.dataset.read)); });
  all("[data-die]", b => { sel = +b.dataset.die; redraw(); });
  all("[data-new]", b => {
    if (armed === "deft") picked = me.dice.slice();       // only one die may change
    picked[sel] = +b.dataset.new; sel = -1; redraw();
  });
  on("xNext", () => go(R => R.reveal && C.next(R, r.reveal.id)));
  on("xDone", () => { const id = armed, want = picked; armed = picked = null; sel = -1; go(R => C.cheat(R, me.id, id, want)); });
  on("xCancel", () => { armed = picked = null; sel = -1; redraw(); });

  if (!X.dealer) return;
  const housesTurn = R => R.crew && R.crew.side === "house", a = r.phase === "bidding" && r.crew.side === "house" ? C.advise(r) : null;
  on("dSafe", () => go(R => housesTurn(R) && C.bid(R, t, a.safe.count, a.safe.face)));
  on("dBold", () => go(R => housesTurn(R) && C.bid(R, t, a.bold.count, a.bold.face)));
  on("dBid",  () => { manual = false; go(R => housesTurn(R) && C.bid(R, t, count, face)); });
  on("dPlay", () => go(R => housesTurn(R) && C.playHouse(R, t)));
  const au = $("dAuto"); if (au) au.onchange = () => { const v = au.checked; go(R => { R.auto = v; }); };
  on("dLiar", () => go(R => housesTurn(R) && C.call(R, t, "challenge")));
  on("dNext", () => go(R => C.next(R, r.reveal.id)));
  on("dPfWin",  () => go(R => C.pokerResult(R, true)));
  on("dPfRoll", () => go(R => C.pokerResult(R, Math.random() < .55)));
  on("dPfLose", () => go(R => C.pokerResult(R, false)));
  on("dRedeal", () => go(R => C.redeal(R)));
  on("dNew", X.newTable); on("dNewT", X.newTable);
  all("[data-setcaller]", b => go(R => C.setCaller(R, t, b.dataset.setcaller)));
  all("[data-free]", b => go(R => { const s = C.seatOf(R, b.dataset.free); if (!s) return false; s.claimed = false; }));
  const keep = (id, fn) => { const d = $(id); if (d) d.ontoggle = () => { if (fn(d.open)) redraw(); }; };
  keep("dManual", o => { manual = o; });
  keep("dTable", o => { const was = table; table = o; return was !== o; });
}

/* ---------------- the dice come up ---------------- */

function reveal(r, me){
  const v = r.reveal, box = $("reveal");
  if (!v || r.phase !== "reveal"){ box.hidden = true; clearTimeout(revTimer); return; }
  $("revNext").hidden = !(X.dealer || r.auto && me) || !!r.pokerFace;
  $("revNext").onclick = () => go(R => C.next(R, v.id));
  $("revClose").onclick = () => { box.hidden = true; };
  // Poker Face can be offered while the overlay is up, so this part is redrawn every time
  const pf = me && usable(r, me, "poker"), who = r.pokerFace && C.seatOf(r, r.pokerFace.by);
  $("revExtra").innerHTML = who ? `<p class="hint big"><b>${esc(who.name)}</b> keeps a straight face. ${r.auto ? "" : "Roll Deception."}</p>${X.dealer ? `<div class="actions center"><button class="btn primary" id="rvPfWin">Believed: deal again</button><button class="btn" id="rvPfLose">It failed</button>${r.opponent === "practice" ? `<button class="btn" id="rvPfRoll">Let the app decide</button>` : ""}</div>` : ""}`
    : pf ? `<button class="btn spot" id="revPoker">Poker Face: talk ${him(r)} out of it</button>` : "";
  [["rvPfWin", () => true], ["rvPfLose", () => false], ["rvPfRoll", () => Math.random() < .55]].forEach(([id, f]) => { if ($(id)) $(id).onclick = () => go(R => C.pokerResult(R, f())); });
  if (pf) $("revPoker").onclick = () => go(R => C.cheat(R, me.id, "poker"));
  if (seenReveal === v.id) return;
  seenReveal = v.id;
  const isHouse = id => (C.seatOf(r, id) || {}).kind === "npc", ch = C.seatOf(r, v.challenger), bd = C.seatOf(r, v.bidder), spot = v.kind === "spot";
  const call = `<span class="call">${v.need} &times; ${die(v.face, "sm")}</span>`;
  $("revEyebrow").textContent = spot ? "Spot on!" : "Liar!";
  $("revH").innerHTML = spot ? `${esc(ch.name)} says there are exactly ${call}` : `${esc(ch.name)} calls ${isHouse(bd.id) ? esc(bd.name) : "the crew"} a liar on ${call}`;
  box.querySelector(".reveal-box").classList.toggle("spotcall", spot);
  const hands = v.hands.slice().sort((a, b) => isHouse(a.id) - isHouse(b.id)), lead = 400 + hands.length * 120, gap = Math.max(90, Math.min(240, 1500 / Math.max(1, v.got)));
  let k = 0;
  $("revHands").innerHTML = hands.map((h, i) => `<div class="rev-row${(isHouse(h.id) ? "house" : "crew") === v.loser ? " lost" : ""}" style="animation-delay:${i * 120}ms">${avatarHTML(h.name, "sm" + (isHouse(h.id) ? " npc" : ""))}
    <span class="nm">${esc(h.name)}</span><span class="mini">${h.dice.map(d => { const m = d === v.face || (d === 1 && v.face !== 1); return die(d, "sm" + (m ? " match lit" : "")).replace("<div ", `<div ${m ? `style="animation-delay:${lead + k++ * gap}ms" ` : ""}`); }).join("")}</span></div>`).join("");
  $("revLabel").textContent = `${word(v.face, v.got)}${v.face === 1 ? "" : ", counting wild ones"}`;
  const crewSize = C.crewOf(r).length, hit = C.houseHit(r), dice = n => n === 1 ? "1 die" : n + " dice";
  const heal = v.spot && C.crewLives(r) < C.startDice(r) ? " and you each win one back" : "";
  $("revVerdict").innerHTML = v.loser === "house"
    ? `<span class="safe">${spot ? "Exactly right." : isHouse(bd.id) ? `${He(r)} was lying.` : "The crew was telling the truth."}</span> The house loses ${dice(hit)}${heal}.`
    : `<span class="lose">${spot ? `There were ${v.got}, not ${v.need}.` : isHouse(bd.id) ? `${He(r)} was telling the truth.` : "The crew was caught bluffing."}</span> ${crewSize > 1 ? "Every one of you loses a die." : "You lose a die."}`;
  $("revVerdict").classList.remove("on"); $("revHands").classList.remove("done");
  box.hidden = false; box.scrollTop = 0;
  const el = $("revCount"); let n = 0; el.textContent = "0";
  const done = () => { $("revVerdict").classList.add("on"); $("revHands").classList.add("done"); v.spot ? X.sfx.spotWin() : X.sfx.verdict(); };
  const tick = () => {
    if (seenReveal !== v.id || box.hidden) return;
    if (n >= v.got) return done();
    el.textContent = ++n; X.sfx.tick(); el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump");
    revTimer = setTimeout(tick, gap);
  };
  clearTimeout(revTimer); revTimer = setTimeout(tick, lead);
}

/* ---------------- the end ---------------- */

function finale(r){
  const box = $("finale");
  if (r.phase !== "over"){ box.hidden = true; return; }
  const key = r.round + ":" + (r.ending || {}).kind;
  if (seenOver === key) return;
  seenOver = key;
  const won = r.ending.kind === "crewwin", croc = r.opponent === "sinner", st = r.crew.stats || {};
  $("finBox").classList.toggle("flip", won);
  $("finFaces").innerHTML = croc ? `<img class="fin-art" src="img/${won ? "croc" : "blunderbuss"}.webp" alt="">` : C.houseOf(r).map(s => avatarHTML(s.name, "xl npc")).join("");
  $("finH").textContent = won ? (croc ? "He flips the table" : "The crew takes the table") : (croc ? "He reaches for the gun" : "The house takes the table");
  $("finLine").textContent = won ? (croc ? "His last die is gone. The table goes over, the dice go into the water, and he forfeits. You beat him together."
                                         : "The house has no dice left. You beat them together.")
                                 : "The crew has no dice left.";
  const times = n => n === 1 ? "once" : n === 2 ? "twice" : n + " times";
  $("finStats").innerHTML = C.crewOf(r).map(s => {
    const a = st[s.id] || {}, bits = [];
    if (a.caught) bits.push(`caught the house lying ${times(a.caught)}`);
    if (a.spots) bits.push(`spot on ${times(a.spots)}`);
    if (a.faced) bits.push(`bluffed it out ${times(a.faced)}`);
    if (a.sniffed) bits.push(`smelled a lie ${times(a.sniffed)}`);
    if (a.cheats) bits.push(`cheated ${times(a.cheats)}`);
    if (!bits.length || bits.length < 2) bits.push(`sent ${a.signs || 0} ${a.signs === 1 ? "sign" : "signs"}, made ${a.calls || 0} ${a.calls === 1 ? "call" : "calls"}`);
    return `<li>${avatarHTML(s.name, "sm")}<b>${esc(first(s.name))}</b><span>${bits.slice(0, 3).join(", ")}</span></li>`;
  }).join("");
  box.hidden = false;
}

export const howto = (opponent, H = opponent === "sinner" ? "He" : "The house") => `<button class="btn primary wide lessonbtn" type="button" data-tutorial>Play the two-minute lesson</button><ul class="howto">
  <li><b>You are one crew.</b> When the crew is wrong you all lose a die. When the house is wrong, it loses dice. Nobody gets knocked out alone.</li>
  <li><b>One of you calls.</b> Each crew turn the table picks a player at random to raise the bid, call it a lie, or say spot on.</li>
  <li><b>Everyone else signs.</b> Tap the number you have plenty of, or tell them the bid is a lie. All of you, every turn.</li>
  <li><b>Sign, don't tell.</b> ${H} hears anything you say about your dice. ${H} also catches one sign each time you bid, picked at random, so with three signs yours is seen about one time in three. A false sign can fool ${opponent === "sinner" ? "him" : "the house"}.</li>
  <li><b>Ones are wild.</b> A bid counts every die on the table, theirs as well as yours.</li></ul>`;

/* ---------------- playing by itself ---------------- */

/* Moves nobody has to make: the house when it plays itself, and computer crewmates.
   Any open device may do it. The turn number stops two of them doing it twice, and
   first says whether this device should go ahead of the others. */
let timer = null, timerKey = "";
export function selfPlay(r, act, first){
  if (!r || !r.crew || r.phase === "lobby"){ clearTimeout(timer); timerKey = ""; return; }
  const c = r.crew, t = c.turnNo, bots = C.crewOf(r).some(s => s.bot), caller = C.seatOf(r, c.caller) || {};
  let job = null, wait = 0, key = "";
  if (r.phase === "bidding" && c.side === "house" && r.auto){ job = R => C.playHouse(R, t); wait = 2600 + Math.random() * 1400; key = "h" + t; }
  else if (r.phase === "bidding" && c.side === "crew" && bots){
    const mute = C.crewOf(r).some(s => s.bot && s.id !== c.caller && !(c.signs || {})[s.id]);
    const wanted = C.unsigned(r).length;
    if (mute){ job = R => C.botSigns(R, t); wait = 900 + Math.random() * 900; key = "s" + t; }
    else if (caller.bot){ job = R => C.playBot(R, t); wait = wanted ? 25000 : 2200; key = "b" + t + (wanted ? "w" : ""); }
  }
  else if (r.phase === "reveal" && r.pokerFace && r.auto && !first.dealer){ job = R => C.pokerResult(R, Math.random() < .55); wait = 2200; key = "p" + r.reveal.id; }
  if (key === timerKey) return;
  clearTimeout(timer); timerKey = key;
  if (job) timer = setTimeout(() => { act(job); timer = null; setTimeout(() => { if (timerKey === key) timerKey = ""; }, 1500); }, wait + (first.dealer || first.lead ? 0 : 1800));
}
