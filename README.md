# Liar's Dice at the Dead Man's Hand

Two games for chapter 15 of The Crooked Moon, picked from a menu on the home
screen: **Liar's Dice** for the whole table, and **Five-Card Draw**, a private game
of poker where one player plays and everyone else watches. One link, any device.
Each player sees only their own cards or dice; the dealer sees everything.

**Live at <https://lhowlett99.github.io/liar-s-dice>** (repo: `liar-s-dice`).
The rest of this file is the setup walkthrough, kept for reference or for
standing it back up if the Firebase project ever goes away.

- **Two ways to play.** *Together*: one crew against the house (the crocodile's table starts this
  way). *Everyone for themselves*: the original game, last one standing. Pick it in the lobby
- Ones are wild
- On your turn you can raise, **Challenge**, or call **Spot on** (see below)
- The seating order is shuffled every new game, house seats mixed in, and the log lists it
- Bids, permanent dice loss and elimination are tracked
- All six special traits, **once each per game** (twice with expertise), and only for
  the character who has the proficiency. The grants come off the party's real sheets
  and live in the `PROFICIENCIES` list at the top of `app.js`
- Hard Read and Sly Reveal do real private reveals
- The Sinner's pool grows by one die per character who sits down
- A **Cast** button hides the dice so you can share your screen
- Three tables, each with its own look and sound: a plain test, Murkwater Bend and the crocodile
- Every character and the house wears their portrait (`img/`, matched by name in `cast.js`)
- The game ends itself: last seat standing, the house when no player is left, and at the
  crocodile's table the moment he is eliminated

---

## What you need

A Google account (for Firebase) and a GitHub account (for hosting). Both free,
and this stays inside the free tier at this scale by a wide margin.

---

## 1. Make the Firebase project

1. Go to <https://console.firebase.google.com> and click **Create a project**
2. Name it something like `liars-dice`. Turn **Google Analytics off**, you do not need it
3. Wait for it to finish, then **Continue**

## 2. Add a web app

1. On the project overview, click the **`</>`** (web) icon
2. Nickname it `table`. **Do not** tick Firebase Hosting
3. Click **Register app**
4. It shows you a `firebaseConfig` block. **Copy the whole thing**
5. Paste the values into `firebase-config.js` in this folder

## 3. Create the Realtime Database

This is the step people miss. It is **Realtime Database**, not Firestore.

1. Left sidebar, **Build** → **Realtime Database**
2. **Create Database**
3. Pick a location near you (`europe-west1` for the UK)
4. Start in **locked mode**, you will paste proper rules in a moment
5. Once created, go to the **Rules** tab, replace everything with the contents
   of `database.rules.json` from this folder, and **Publish**

Now go back to **Project settings → General → your web app → Config** and check
the config block has a `databaseURL` line in it. Copy that into
`firebase-config.js` too if it was not there the first time.

### What those rules do

Anyone who knows a four-letter table code can read and write that table, and
nothing else. There is no login. A table is only as private as its code, which
is the right trade for a twenty-minute minigame among friends. Nobody can list
the tables, delete the database, or reach anything outside `rooms/`.

## 4. Put it on GitHub Pages

```bash
cd liars-dice
git init
git add .
git commit -m "Liar's Dice table"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/liars-dice.git
git push -u origin main
```

Then on GitHub: **Settings → Pages → Source: Deploy from a branch → `main` / `root` → Save**.

A minute later it is live at `https://YOUR-USERNAME.github.io/liars-dice/`.

## 5. Test it before session

1. Open the link, hit **Deal a new table**
2. Set the seats, choose the opponent, **Deal the first round**
3. Open the same link in a private window, put in the four-letter code, and take a seat
4. Check that the private window only shows that one player's dice

---

## Running it at the table

**You** open the link and hit **Deal a new table**. You get a four-letter code.
**Copy the link** and send it to the group; it already has the code in it.

Each player opens it on their phone and taps their name to sit down. You do not sit:
the dealer plays the house. Your screen shows the felt with every hand face up, and
beside it the **Dealer** panel. When it is the house's turn its dice and the bid and
challenge buttons appear at the top of that panel.

Then: **Deal the first round** → they bid in turn on their own phones → someone
challenges → the reveal lays the hands down one by one, lights the matching dice as
it counts them, and names who lost a die. **Next round** is on the reveal itself (for
you only) and in the Dealer panel.

The Dealer panel also lists every seat with its hand, and two small buttons per seat:

- **Copy** puts `Sassafras — your hand: 3 5 5 1 2 (ones are wild)` on your clipboard,
  with the cheats they have not spent yet, to paste into a DM for a player with no phone.
- **Free** lets go of a taken chair so another device can sit in it (a dead phone, a
  swapped tablet). The player then taps their name on the new device.

**Menu** in the top bar (dealer only) opens the home screen so you can start the other
game without touching this one. Your tables are listed under the code box there, so you
can hop between the dice table and the poker table, and you stay the dealer of both.

Anyone who opens the link after the deal can still sit: an empty chair shows up as a
button at the top of their screen. **Seats** in the top bar sends everyone back to
the lobby to re-pick; **Back to the game in progress** picks the same game up again.

### Playing together: one crew against the house

The players share one side of the table and one fate.

- Turns go crew, house, crew, house. Nobody can ever challenge or cost a teammate.
- Each crew turn the table picks **who calls**, at random, and everybody gets a go before
  anybody gets a second. The caller raises, says the house is lying, or says spot on.
- At the same time **everyone else sends one sign**: a number, or "he is lying". The whole
  crew sees the signs. Signs are optional, so nobody can hold up the game.
- **The house catches one sign each turn**, at random. The dealer is told which one, and so
  is the crew afterwards. The house also hears whatever is said out loud, so bluffing helps.
- Crew wrong: **every** player loses a die. House wrong: it loses **two** dice (one each if
  there are two of them). Spot on right: the house pays as above and each player wins a die
  back, up to what they started with. Out of dice, that side loses.
- The caller can hand the call to a mate once per game. If a player is away, the dealer can
  move the call from the Dealer panel. Empty chairs are never picked to call.
- Cheats work on anybody's turn. A Hard Read is seen by that player alone, so they have to
  sign it. A Sly Reveal goes to the whole crew. Poker Face answers a challenge the crew lost:
  if the check works nobody loses a die and the round is dealt again.

On the house's turn the Dealer panel suggests a steady bid, a pushier one, or a challenge,
with a line to say. The advice uses only the house's own dice, the bids and the caught sign.
Every hand is under **Everyone's dice, chairs and redeal** if you want to look.

In simulation, four players who sign and cheat sensibly beat the crocodile about 6 or 7 games
in 10, in about 7 rounds. Bidding steady makes him harder, pushy makes him easier. The **short
game** (three dice each) takes about 4 rounds at similar odds.

### Spot on (everyone for themselves)

Instead of raising or challenging, the player whose turn it is can say the standing
bid is **exactly** right. The hands come up as for a challenge. If the count is spot
on, nobody loses a die and the caller opens the next round. If it is off in either
direction, the caller loses a die. The house can call it too, from the Dealer panel.
Poker Face does not work against a spot on call, since nobody is being called a liar.

### Cheats

Each trait is once per game per proficiency (twice with expertise), not three uses
from a shared pool. A player only sees the cheats their character has. Uses left
are the lit dots on each button. Traits work while a round is being bid; Poker Face
also works once the hands are showing, since it answers a challenge.

| | Hard Read | Deft Hands | Sly Reveal | Poker Face | Daring Dicer | Fated Luck |
|---|---|---|---|---|---|---|
| Sassafras | 1 | 2 | 1 | 2 | 1 | 1 |
| Ryn | 1 | | | 1 | | |
| Fizzwick | | 1 | | 1 | | |
| Sister Maple | 1 | | | | | |

The grants are set by character name in the `PROFICIENCIES` list at the top of
`app.js`. A seat with a name that is not on that list gets no cheats.

### The three tables

Pick one in the lobby under **Who are they playing against?** before you deal. The
whole app changes dress to match, for everyone at the table, the moment you pick.

- **A plain test table.** One house seat, "The House", on five dice. No theme, no
  texture. For trying things out.
- **Murkwater Bend.** Vander Boone and Lyla Webb, five dice each. You play both,
  and they signal each other under the table, so let that show once or twice.
  Lantern-lit gambling den: weathered timber, baize felt, brass studs, aged ivory dice.
- **Roll the Bones.** Mister Crossroads, the crocodile, opening on five dice plus one
  for every character who sits down. He bids his most common face plus one,
  aggressively. The moment he is eliminated he flips the table and forfeits.
  Swamp scales, a jaw of teeth along the felt, bone dice with blood-red pips.

You bid and challenge for the house from the **Dealer** panel on its turn.

### Sound

Everything is made from filtered noise in the browser, so there are no audio files and
nothing pings: dice clattering on timber, knuckles on the rail, cloth, creaking boards
and water. It is quiet on purpose, to sit under your music, except for a challenge:
a fist slammed down twice and every die jumping, so nobody misses it. Spot on is three
slow knocks on the rail, and a right call spills coins. The **Sound** button in
the top bar cycles three ways, remembered per device:

- **all**: the table sounds plus the odd noise from the room (creaks, drips and
  rustles at Murkwater Bend; splashes, bubbles and a low growl in the swamp)
- **table**: just the table sounds
- **off**

The plain test table has no atmosphere noises. Phones only allow sound after a first tap,
so a player's very first sound can be skipped.

---

## Five-Card Draw (Sassafras's game)

One hand of draw poker, one player against the house, everyone else spectating. It
is built for the scene where Sassafras has to win, and she has a secret way to.

**Running it.** On the home screen pick **Five-Card Draw**. You get a four-letter
code like any table. Send the link to everyone; **only the player** should tap the
seat (the first device to take it holds it, and **Free the seat** gives it back if
the wrong person grabs it). Everyone else just waits and watches. In the lobby you
can rename the player and the house, and write what is on the table ("Passage across
the Drowned Crossroads"), which shows above the cards. Then **Deal the first hand**.

**The hand.** Five cards each. The player taps up to three cards to throw back and
draws once, or stands pat. The house draws for itself when you call it. You press
**Call it** to go to the showdown, so you control the pace. Watchers see card backs
the whole time, and only the player and you ever see her cards. The house's cards
are only on your screen until the showdown flips everything. There is an option in
the lobby to let watchers see her cards too.

**The shadow cheat.** Under her cards there is a dim button, **Cheat with your
shadow**, with a line saying it swaps her whole hand for the Dead Man's Hand. She taps
it once to arm it ("Tap again to do it"), then again within a few seconds to do it. Her five cards become the **Dead Man's Hand**:
black aces and eights (A♠ A♣ 8♠ 8♣ and J♦), which outranks every real hand, royal
flush included. Watchers get no tell: if she had not drawn yet the table just reads
"Sassafras stands pat", and the word "shadow" appears nowhere on their screens. The
first anyone else sees is the showdown, where the cards go over one at a time, the
last of them glows red, and the house folds. You can also trigger it for her with
**Slip her the Dead Man's Hand** in your panel if she forgets or you want to time it.
Only you see the note that it happened.

Type a name from the cast into **Who are they playing against?** (Mister Crossroads,
Vander Boone, Lyla Webb) and that portrait sits across the table from her.

Fair hands are scored properly (pair up to straight flush), so it can also be played
straight. **Next hand** deals again; the shadow is available again each hand.

---

## Files

| File | What it is |
|---|---|
| `index.html` | Home screen, and the Liar's Dice table |
| `poker.html`, `poker.js` | Five-Card Draw |
| `sfx.js` | The sounds, shared by both games |
| `cast.js`, `img/` | The portraits, matched to seats by name |
| `styles.css` | The whole look, all the themes |
| `app.js` | Firebase sync, the lobby, and the everyone-for-themselves game |
| `crew-rules.js` | The crew game's rules and the house's advice. No page code, so it can be tested alone |
| `crew.js` | The crew game's screens |
| `practice.html`, `practice.js` | The practice table: the crew game with no campaign names or art. One person can play one chair or all four, the computer fills the rest, and the house plays itself or is run by somebody |
| `tutorial.js` | The players' lesson, one scripted turn. Opens by itself the first time, and from any button marked `data-tutorial` |
| `firebase-config.js` | **The only file you edit** |
| `database.rules.json` | Paste into the Firebase Rules tab |

## If something breaks

**"Not connected" on the landing page.** `firebase-config.js` still has
`PASTE_ME` in it, or the file has a syntax error.

**Nothing syncs between devices.** Almost always the rules were never published,
or you made a Firestore instead of a Realtime Database. Check step 3.

**"No table with that code".** Codes are per-database. If you re-created the
Firebase project, old links die with it. Deal a new table.

**Player sees somebody else's dice.** They claimed the wrong chair. Only the dealer
has the **Seats** button in the top bar: hit it to send everyone back to the lobby to
re-pick, then **Back to the game in progress**.

**A player's phone died or they switched device.** Press **Free** next to their name
in the Dealer panel, and they tap their name on the new device.

**Your own device forgot it was the dealer** (a different browser, a private window).
Open the table link with `&dealer=1` on the end, for example
`…/liar-s-dice/?t=ABCD&dealer=1`, and that device is the dealer again.

**A change to the site is not showing.** GitHub Pages caches for ten minutes. Reload
once more, or wait a few minutes.
