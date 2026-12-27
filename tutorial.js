/* ===========================================================
   The lesson: one scripted turn that teaches the crew game.
   Nothing here touches a real table, so it can be opened at any
   time, by anyone. Any element with data-tutorial opens it.
   It names nobody from the campaign, because the practice table
   uses it too.
   =========================================================== */

const KEY = "dmh.lesson";
const WORDS = { 1:"ones", 2:"twos", 3:"threes", 4:"fours", 5:"fives", 6:"sixes" };
const PIPS = { 1:[3], 2:[1,5], 3:[1,3,5], 4:[1,2,4,5], 5:[1,2,3,4,5], 6:[1,2,6,7,4,5] };
const die = (v, cls = "sm") => `<div class="die ${cls}${v === 1 ? " wild" : ""}" role="img" aria-label="${v}">${PIPS[v].map(p => `<i class="pip p${p}"></i>`).join("")}</div>`;
const lie = `<span class="ls-lie">lying</span>`;

/* seventeen dice, seven of them fives once the ones are counted */
const MINE = [5, 5, 1], HOUSE = [5, 1, 6, 2, 4];
const MATES = [["Ash", [5, 2, 6]], ["Juniper", [3, 4, 4]], ["Flint", [1, 3, 2]]];

/* text: what is said. ask: buttons, each [label, right?, reply]. A step with no ask has one Next button.
   bid, by, caller, signs, caught, open: how the little table looks. */
const STEPS = [
  { h:"You are one crew", caller:"",
    text:`The four of you play together against the house. These three dice are yours, and only you can see them. Everybody else's are hidden, <b>17 dice in all</b>.` },
  { h:"Ones are wild", caller:"",
    text:`A one counts as whatever number is being talked about. So how many <b>fives</b> do you have?`,
    ask:[["Two", 0, "You have two fives, and the one counts as a five as well. Try again."], ["Three", 1, "Yes. Two fives, and the one makes three."]] },
  { h:"What a bid says", bid:[4, 5], by:"The house bids", caller:"",
    text:`The house bids <b>four fives</b>. What is it claiming?`,
    ask:[["The house is holding four fives", 0, "Not quite. A bid is never only about the bidder's own dice. Try the other one."],
         ["At least four fives on the whole table", 1, "Yes. All 17 dice count, yours too, and the ones. It might be true, or it might be a bluff."]] },
  { h:"Send a sign", bid:[4, 5], by:"The house bids", caller:"Ash", signs:{ Juniper:4, Flint:3 },
    text:`Each turn one of you makes the call. This time it is <b>Ash</b>. You can't talk about your dice, because the house would hear. Instead, the rest of you each send one sign: <b>this is the number I have most of</b>. Send yours.`,
    faces:true, right:5, good:"Good sign. Ash can now count on your fives.",
    wrong:f => f === 1 ? "Ones help every number, so signing them tells Ash very little. Which number do you have most of?" : `You only have ${MINE.filter(d => d === f || d === 1).length} of those, counting the one. Which number do you have most of?` },
  { h:"The house is watching", bid:[4, 5], by:"The house bids", caller:"Ash", signs:{ You:5, Juniper:4, Flint:3 }, caught:"Flint",
    text:`Your crew sees every sign. Each time the crew bids, the house also catches <b>one</b> of them, picked at random. With three signs sent, yours is seen about <b>one time in three</b>. This time it saw Flint sign threes. You can also sign something false on purpose, to fool it.` },
  { h:"Bids only go up", bid:[6, 5], by:"Ash bids for the crew", caller:"Ash", signs:{ You:5, Juniper:4, Flint:3 },
    text:`Ash trusts your sign and bids <b>six fives</b>. Every bid has to beat the last one, with more dice, or the same number of dice and a higher face. Then it is the house's turn.` },
  { h:"Your call", bid:[9, 5], by:"The house bids", caller:"You", signs:{ Ash:5, Juniper:"liar", Flint:"liar" },
    text:`The house says <b>nine fives</b>, and now you make the call. Two of your crew signed that it is lying. With 17 dice, about six fives is normal. What do you do?`,
    ask:[["Raise it to ten fives", 0, "That would claim even more than nine, and nine is already a lot. Try the other one."],
         ["The house is lying", 1, "Good call. Every cup comes up."]], danger:1 },
  { h:"Count the fives", bid:[9, 5], by:"The house bid", caller:"You", open:true,
    text:`There are only <b>seven</b>, counting the ones. The house was lying, so <b>it loses two dice</b>. If you had been wrong, all four of you would have lost one. You win and lose together, and the first side out of dice loses the game.` },
  { h:"Your cheats", caller:"", cheats:true,
    text:`Your cheats are listed under your dice, and each works only a set number of times a game. Use one on anybody's turn.` },
];

let box = null, at = 0, done = null, back = null, solved = false, endLabel = "";
const $ = q => box.querySelector(q);

export function seenLesson(){ try { return !!localStorage.getItem(KEY); } catch { return true; } }
const markSeen = () => { try { localStorage.setItem(KEY, "1"); } catch {} };

/* opens the lesson. then() runs when it is finished or skipped */
export function openLesson(then, label){
  if (box) return;
  done = then || null; endLabel = label || "Back to the table"; back = document.activeElement; at = 0;
  box = document.createElement("div");
  box.className = "overlay lesson"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "lsH");
  document.body.append(box);
  box.addEventListener("keydown", e => {
    if (e.key === "Escape") return close();
    if (e.key !== "Tab") return;                                  // keep the keyboard inside the lesson
    const b = [...box.querySelectorAll("button:not([disabled])")], a = b[0], z = b[b.length - 1];
    if (e.shiftKey && (document.activeElement === a || document.activeElement === $("#lsH"))){ e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z){ e.preventDefault(); a.focus(); }
  });
  draw();
}
function close(){
  markSeen(); box.remove(); box = null;
  const f = done; done = null;
  if (back && back.isConnected) back.focus({ preventScroll:true });
  if (f) f();
}

const sign = v => v === "liar" ? lie : v ? die(v, "xs") : "";
function table(s, signs){
  const hit = d => s.open && (d === 5 || d === 1) ? " hit" : "";
  const dice = (d, show) => `<span class="ls-dice">${d.map(v => show ? die(v, "xs" + hit(v)) : `<div class="die xs hidden"></div>`).join("")}</span>`;
  const who = (name, d, mine) => `<li class="${s.caller === name ? "calling" : ""}${mine ? " mine" : ""}${s.caught === name ? " caught" : ""}">
      <b>${name}</b>${mine && !s.open ? "" : dice(d, s.open)}<span class="ls-sign">${s.caller === name ? "calls it" : sign(signs[name])}</span></li>`;
  return `<div class="ls-top"><div><b class="ls-house">The house</b>${dice(HOUSE, s.open)}</div>
      ${s.bid ? `<div class="ls-bid"><small>${s.by}</small><span>${s.bid[0]} &times; ${die(s.bid[1])}</span></div>` : ""}</div>
    <ul class="ls-crew">${who("You", MINE, true)}${MATES.map(([n, d]) => who(n, d)).join("")}</ul>
    ${s.open || s.cheats ? "" : `<div class="ls-mine"><span>Your dice</span>${MINE.map(v => die(v)).join("")}</div>`}`;
}

const CHEATS = `<ul class="ls-cheats"><li><b>Hard Read</b> shows you the house's dice, and nobody else. Save it for a big bid you can't judge. Then sign what you learned, or call it yourself.</li>
  <li><b>Deft Hands</b> changes one of your dice to any number.</li><li><b>Poker Face</b> gives you a chance to talk your way out when the crew is caught bluffing.</li></ul>
  <p>One more thing you can call is <b>spot on</b>, which means the bid is exactly right. It wins each of you a die back, but costs you all one if it's wrong.</p>`;

function draw(){
  const s = STEPS[at], signs = { ...(s.signs || {}) }, end = at === STEPS.length - 1;
  solved = !s.ask && !s.faces;
  box.innerHTML = `<div class="reveal-box ls">
    <div class="ls-bar"><span class="ls-dots" role="img" aria-label="Step ${at + 1} of ${STEPS.length}">${STEPS.map((_, i) => `<i class="${i <= at ? "on" : ""}"></i>`).join("")}</span>
      <button class="btn ghost sm" id="lsSkip">${end ? "Close" : "Skip the lesson"}</button></div>
    <div class="ls-table" id="lsTable">${table(s, signs)}</div>
    <h2 id="lsH" tabindex="-1">${s.h}</h2>
    <p class="ls-text">${s.text}</p>${s.cheats ? CHEATS : ""}
    ${s.faces ? `<div class="signs">${[1,2,3,4,5,6].map(f => `<button class="sign" data-f="${f}" aria-label="Sign ${WORDS[f]}">${die(f)}</button>`).join("")}</div>` : ""}
    ${s.ask ? `<div class="ls-ask">${s.ask.map(([l], i) => `<button class="btn${s.danger === i ? " danger" : ""}" data-a="${i}">${l}</button>`).join("")}</div>` : ""}
    <p class="ls-reply" id="lsReply" role="status"></p>
    <div class="ls-nav">${at ? `<button class="btn" id="lsBack">Back</button>` : "<span></span>"}
      <button class="btn primary" id="lsNext" ${solved ? "" : "hidden"}>${end ? endLabel : "Next"}</button></div></div>`;
  box.scrollTop = 0; $(".ls").scrollTop = 0;
  $("#lsH").focus({ preventScroll:true });
  $("#lsSkip").onclick = close;
  $("#lsNext").onclick = () => { if (end) return close(); at++; draw(); };
  if (at) $("#lsBack").onclick = () => { at--; draw(); };
  const answer = (btn, right, text, all) => {
    if (solved) return;
    $("#lsReply").textContent = text; $("#lsReply").className = "ls-reply " + (right ? "yes" : "no");
    btn.classList.add(right ? "right" : "wrong");
    if (!right){ btn.disabled = true; return; }
    solved = true; all.forEach(b => { b.disabled = b !== btn; });
    $("#lsNext").hidden = false; $("#lsNext").focus({ preventScroll:true });
    $("#lsNext").scrollIntoView({ block:"nearest" });
  };
  const asks = [...box.querySelectorAll("[data-a]")], faces = [...box.querySelectorAll("[data-f]")];
  asks.forEach(b => { b.onclick = () => { const [, right, text] = s.ask[+b.dataset.a]; answer(b, right, text, asks); }; });
  faces.forEach(b => { b.onclick = () => {
    const f = +b.dataset.f, right = f === s.right;
    if (right && !solved) $("#lsTable").innerHTML = table(s, { ...signs, You:f });
    answer(b, right, right ? s.good : s.wrong(f), faces);
  }; });
}

document.addEventListener("click", e => { if (e.target.closest && e.target.closest("[data-tutorial]")) openLesson(); });
