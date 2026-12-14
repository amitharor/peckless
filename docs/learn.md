# Learn: how Peckless teaches touch typing

Status: **implemented**: the engine in `packages/core/src/touch.ts`, the
screen in `apps/web/src/practice/LearnView.tsx`. It replaced the lesson
map, the stars and the falling keys game. This page is the reasoning
first, then the rules.

## What the evidence says

| Finding                                                                                                                                                                                                                            | What it means for Learn                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fast typists, trained or not, share three habits: each letter always goes to the same finger, the next keys are prepared while typing, and the hands barely travel (Feit, Weir and Oulasvirta, _How We Type_, CHI 2016).           | Teach one fixed finger for every key, and keep the hands parked on the home row. Speed is judged on transitions, not single keys.                    |
| People who already type well by looking lose about 90% of their speed when they stop looking, then drift back to looking because it pays off right away (Yechiam, Erev, Yehene and Gopher, _Human Factors_ 2003).                  | Compare a learner with their own touch typing yesterday, never with their old speed. Keep practice going until touch typing on real text catches up. |
| One hour a day learned faster per hour and was kept better than two two hour sessions a day (Baddeley and Longman, _Ergonomics_ 1978).                                                                                             | A daily goal measured in minutes, short sessions, and a nudge to stop while ahead.                                                                   |
| Skilled typing is planned a word at a time; letters are typed fastest inside practiced words, slower in new words made of practiced letters, slowest in isolation (Logan and Crump; the transfer work behind keybr and Keystrike). | No `jjj kkk` drills. Every new key is practiced inside real words from the first minute.                                                             |
| Touch typists can't say where most keys are; the layout lives in the fingers, not in a picture (Snyder, Ashitaka, Shimada, Ulrich and Logan 2014).                                                                                 | The on screen keyboard is a crutch to fade, not a lesson. It appears when you hesitate, and less as each key is learned.                             |

## What the tutors get right and wrong

**keybr** (read from its source, `aradzie/keybr.com`). It starts with six
of the most frequent letters, makes every word include the slowest one, and
adds a letter only when every letter already in play has reached the target
speed. Speed per key is an exponential moving average over lessons
(α = 0.1), and confidence is target time over smoothed time. Words come
from a dictionary filtered to the letters in play, with pronounceable
nonsense from a letter level Markov chain when fewer than 15 real words
fit.

- Keep: a small alphabet that grows, one focus key in every word, real
  words, adapting to the person.
- Fix: accuracy plays no part in unlocking, so it can be beaten by fast
  sloppy typing. Rare letters like `j` and `q` can hold a learner for
  hours. Nonsense like `rejointron`. It starts on letters off the home row,
  and it never says why a word was chosen.

**TypingClub, typing.com, Ratatype.** A fixed path of keys from the home
row outwards, each new key shown with its finger, a minimum score to pass,
then review lessons.

- Keep: home row first, finger shown when a key is new, an accuracy bar.
- Drop: the same path for everyone, isolated letter drills, stars, badges,
  videos and games made for classrooms.

**Monkeytype.** No teaching, just tests. Keep the clean screen and the
honest numbers; that's Flow.

**ngram drills** (ngram-type, Amphetype). Repeat a few top bigrams until
they pass a speed and accuracy bar. Keep the idea for the weakest pairs,
woven into words rather than typed bare.

## The method

1. **Hands first, once.** One screen: fingers on the home row, bumps on F
   and J, a picture of which finger owns which keys. Then typing.
2. **Start on the home row.** `a s d f j k l` and `e`, the most common
   letter, one reach up from `d`. That's 59 real words, so there are no
   nonsense words from the first lesson. A key with fewer than 6 real
   words among the keys in play, like `j` at first, waits without holding
   anything up until later letters give it words (`join`, `joke`, `jet`).
3. **One key at a time, in order of value.** After that, letters by how
   often they're used, weighted by how easy the reach is from home:
   `i r n t o c u g m p h y v b w x q z`. Each new key gets a moment with
   its finger and direction, then it's in every word until it's learned.
4. **Learned means fast and clean.** A key counts as learned when its
   smoothed time is at the target and its first try accuracy is at least
   96% over its recent tries. Speed alone can't unlock anything.
5. **Grow when everything in play is learned, not stuck forever.** A new
   key arrives when every key in play is learned. If the focus key has had
   15 lessons and its last 10 brought it no closer, the next key arrives
   anyway and the weak one stays in review, so one hard letter never holds
   up the whole alphabet.
6. **Every line says why.** The focus key and its numbers sit above the
   text: what it is, how fast, how clean, how far from learned.
7. **Real words, chosen on purpose.** Words come from the SCOWL common
   word lists, filtered to the keys in play, with the focus key in every
   word, the weakest letter pairs favoured, and learned keys mixed back in
   as they come due for review.
8. **Short lessons, a daily goal.** About 20 seconds of text per lesson, so
   feedback comes often; a goal of 15 minutes a day, and a note to stop
   after 30.
9. **Fade the keyboard.** The keyboard shows the next key only after a
   pause of over a second, and never for a learned key.
10. **Prove it on real text.** Once the 26 letters are learned, Learn moves
    on to capitals and punctuation with the same engine, and Flow tracks
    touch speed against the speed you had before you started.

## What changes

| Before                                 | After                                                 |
| -------------------------------------- | ----------------------------------------------------- |
| A map of 24 fixed lessons              | One adaptive stream; the next lesson is always ready  |
| Find the key screens, `jjj kkk` drills | Real words from the first lesson                      |
| Stars, XP, badges, a falling keys game | Per key speed and accuracy, and keys learned          |
| Keyboard always on in lessons          | Keyboard after a hesitation, never for learned keys   |
| Progress mixed with Flow typing        | Learn keeps its own per key record: touch typing only |

## The numbers behind the rules

| Rule                 | Value                                                                  |
| -------------------- | ---------------------------------------------------------------------- |
| Target speed per key | 35 wpm by default (343 ms into the key), keybr's default too           |
| Learned              | at the target, 96% first try accuracy, 25 tries or more                |
| Speed of a key       | median clean time per lesson, smoothed (at least 20% new each lesson)  |
| Accuracy of a key    | smoothed per lesson, weighted by tries; older lessons fade by 10% each |
| Pauses               | a gap over 2 s counts as 2 s: a hunt, not a stroll                     |
| Words                | SCOWL size 10 (weight 3) and 20 (weight 1), short words favoured       |
| Rare focus key       | its real words take half the weight, other real words the rest         |
| Lesson               | about 120 characters                                                   |

Simulated learners check each rule in `packages/core/test/touch.test.ts`:
fast and clean unlocks keys in order, fast and sloppy (90%) unlocks
nothing, one key that never gets fast lets the next one through and stays
in review, and the first eight keys never produce a made up word.
