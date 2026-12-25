// LLM-written offline calls keyed by the exact outcome and shot, with
// placeholders for batter or bowler. No form, odds, or unrecorded statistics.
const calls = {
  'pushes into the covers': [
    '@ eases it into the covers and takes a single.',
    'A push into the covers is enough for @ to pick up one.',
  ],
  'drives past mid-off': [
    'Four! @ drives it past mid-off and away to the rope.',
    'Past mid-off and all the way. A boundary for @.',
  ],
  'blocks on the front foot': [
    '@ steps forward and blocks. No run.',
    'Front foot out, bat down. @ keeps it out for a dot.',
  ],
  'plays and misses': [
    '@ plays at it but misses. A dot for #.',
    'No contact from @. # keeps the score still.',
  ],
  'drives into the gap at cover': [
    '@ finds the gap at cover and comes back for two.',
    'Through the gap at cover. A pair of runs for @.',
  ],
  'defends back to the bowler': [
    '@ defends it straight back to #. No run.',
    'Straight back to the bowler. A dot for #.',
  ],
  'taps it to mid-on': [
    '@ taps it towards mid-on and sets off for one.',
    'A single from a tap to mid-on by @.',
  ],
  'works it behind point': [
    '@ turns it behind point for a single.',
    'One for @, worked neatly behind point.',
  ],
  'goes too far outside off': [
    'Too far outside off from #. Wide.',
    'Wide outside off. # has to bowl it again.',
  ],
  'nudges it to square leg': [
    '@ nudges towards square leg and takes one.',
    'A single for @ with a nudge to square leg.',
  ],
  'cuts through backward point': [
    'A cut from @ races through backward point for four!',
    'Four through backward point. @ gets the cut away.',
  ],
  'is beaten by a straight yorker and bowled': [
    'Bowled! A straight yorker from # beats @.',
    'The yorker goes straight through @. # strikes!',
  ],
  'finds the fielder at cover': [
    '@ picks out the fielder at cover. No run.',
    'Stopped at cover. A dot ball for #.',
  ],
  'lofts it over long-on': [
    'Six! @ sends it sailing over long-on.',
    'Over long-on and beyond the rope. Six for @.',
  ],
  'pierces the covers': ['@ splits the covers and collects four.', 'Four! Through the covers from @.'],
  'loses the off stump': ['Off stump goes! # bowls @.', 'Bowled! # takes out the off stump of @.'],
  'clips it through midwicket': [
    '@ clips through midwicket for a couple.',
    'Two more for @ with a clip through midwicket.',
  ],
  'cuts behind point': [
    '@ cuts behind point and comes back for two.',
    'A couple for @, cut away behind point.',
  ],
  'launches over the sight screen': [
    'Straight over the sight screen! Six for @.',
    '@ launches it over the sight screen for six.',
  ],
  'is bowled through the gate': [
    'Through the gate! # bowls @.',
    '@ is bowled as # finds the gap between bat and pad.',
  ],
  'oversteps the crease': [
    'No-ball. # steps over the line.',
    'An extra as # oversteps. That delivery will be bowled again.',
  ],
  'sweeps to the square-leg rope': [
    '@ sweeps to the square-leg boundary for four.',
    'Four for @! The sweep reaches the rope at square leg.',
  ],
  'goes down the leg side': ['# strays down leg. Called wide.', 'A wide down the leg side from #.'],
  'pulls over deep midwicket': [
    '@ pulls over deep midwicket for six!',
    'Six over deep midwicket. @ gets the pull away.',
  ],
}
export function cachedCall(b, seq) {
  const alternatives = calls[b.shot]
  if (!alternatives) return b.commentary
  const style = (seq + b.over + b.ball) % 2
  return alternatives[style].replaceAll('@', b.batter).replaceAll('#', b.bowler)
}
