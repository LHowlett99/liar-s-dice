/* ===========================================================
   The Hexed Deck: every word, stake, job and DC in one place.
   Change anything between quotes here and the game follows.
   Keep the short keys (one, two, true, song, read...) as they are.
   To add a stake or take one away, add or delete a line in "two".
   =========================================================== */

export const TEXT = {
  opening: "One empty chair, and a deck tied in black thread.",

  /* what each hand is played for */
  stakes: {
    one: "ten gold",
    three: "the deck",
    ask: "The dealer pushes your coins back. It wants something else on the table.",
    // button: what Sassafras's player taps. bet: how it reads on the table.
    // after, win, lose: your prompt once she has bet it, won it or lost it.
    two: {
      true: { button:"Something I have never told them", bet:"something true",
        after:"She says what it is about, and no more than that.",
        win:"She keeps it. They still heard what it was about.",
        lose:"She turns round and tells them." },
      song: { button:"One of my songs", bet:"a song",
        after:"She names the song.",
        win:"She keeps the song.",
        lose:"She does not sing it again until the chapter is over." }
    },
    // the one bet the dealer will not take
    refused: { button:"My soul", line:"That is not yours to put down." }
  },

  /* one each for the other three. dc is what they have to roll. */
  jobs: {
    read:  { name:"Read the dealer", check:"Insight", dc:13, gives:"See one of its cards.",
      done:"watches the dealer.", fail:"The dealer has no face to read.",
      pass:"The dealer keeps going back to one card. It is the {card}." },
    crowd: { name:"Work the crowd", check:"Performance, Deception or Sleight of Hand", dc:13, gives:"She gets one more throw.",
      done:"makes a scene. The dealer looks up, and Sassafras has one more throw.",
      fail:"makes a scene. The dealer does not look up." },
    watch: { name:"Watch the table", check:"Perception", dc:13, gives:"Notice what nobody else has.",
      done:"watches the table.", fail:"Her cards, her hands, the lantern light. Nothing you would swear to.",
      pass:"Her hand stopped. The shadow of it took a moment longer.",
      passLast:"The shadow of her left hand is already under the deck. Her hand is not." }
  },

  /* the last hand */
  shadow: {
    hers:"Your cards have changed. You did not do that.",
    keep:"Play them", back:"Throw them back",
    theirs:"Her hands have not moved. The shadow of the left one has.",
    log:"The shadow of her left hand slides under the deck and comes back.",
    backLog:"Sassafras throws all five back and picks up her own.",
    extra:"Her shadow turns over one more card for her. The ace of spades. The dealer folds."
  },
  won: "The deck is yours.",

  /* your prompt beside the button. Quotation marks are for lines the dealer says. */
  you: {
    sit:"Say nothing. Point at the chair, the deck, and three fingers. The first hand is for {one}.",
    skip:"Skipping ahead. One table is still set, and one dealer has stayed behind for her.",
    ask:"Push her coins back. This hand is for one true thing she has never told them. She only says what it is about.",
    draw:"The other three can each do one thing for her before the cards go over.",
    turn:"Last chance for the other three on this hand.",
    move:"Both her hands are flat on the table. The shadow of the left one keeps going.",
    wait:"The table saw the shadow. Only she knows about the cards. Let them talk.",
    afterOne:"\u201cWarm now.\u201d",
    afterThree:"\u201cYou've got a luck that deals itself.\u201d",
    end:"\u201cFind the Wild Joker. Without it, fortune sleeps.\u201d Then stop, until somebody asks about the shadow."
  }
};
