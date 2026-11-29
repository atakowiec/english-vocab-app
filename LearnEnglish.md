# English Vocab App

## App

### Learning mode

Intelligent learning mode that mixes up a few game modes intelligently so words are learned in a variety of ways
and are repeated unless they are learned enough well.

Users will learn new words in sessions of 20 words. There will be options to mark words as learned (or something like
bad, good, excellent, etc.)

### Available modes:

- `[1] Definition mode`: you get a definition, and you have to guess the Polish word. Possible lifebuoys: see the
  English
  word, see ABCD
- `[2] Input mode`: you get a Polish word, and you have to fill a blank in the English phrase. Possible lifebuoys: see
  the
  English definition, see ABCD
- `[3] Test mode`: you get a Polish word, and you have to guess the English word. Possible lifebuoys: see the
  definition, (works both ways)
- `[4] Pair mode`: you get four English words and four translations, and you have to pair them. You can also see the
  definition on long press.
- `[5] Speed test mode`: the same as the test mode, but you have a few seconds to pick the correct answer.
- `[6] Word building mode`: you get shuffled letters and a word (English or Polish), and you have to build a translation
  word. Possible lifebuoys: see the definition, see the next letter (possible multiple times)

Every moda has a "show answer" option.

### Learning flow

- A list of 10, 15 or 20 words to learn (some of them might be learned and need a quick review)
- Intro: every not learned word appears only once, with one of the following modes: `[4] Pair mode`, `[3] Test mode`,
  `[1] Definition mode`
- Practice: every word appears two times:
    - once with one of: `[3] Test mode`, `[1] Definition mode`
    - once with one of: `[1] Definition mode`, `[2] Input mode`, `[6] Word building mode` (a different mode than the
      first time)
- If the answer is wrong (or a lifebuoy / "show answer" was used), that appearance comes back later, in another mode
  from the same group if possible. After 12 tries the word is given up on for this session.
- At the end every word goes through the `[5] Speed test mode` unless the user gives correct answer.

### Review flow

- every learned word is reviewed three times, each time counted from the previous one:
    - first review after 3 to 7 days
    - second review after 14 to 21 days
    - third, final review after 60 days; after it the word is mastered and never shown again
- a word marked "I already know this" skips the first review (next one after 14 to 21 days)
- a failed review moves the word one review back (never before the first review) and it comes back the next day
- previously learned words are skipped in the intro phase (with modes `[4]`, `[3]`, `[1]`)
- in practice, review words get the same two appearances as new words
- modes inside each group are picked based on the number of previous appearances with this word (there is a field in
  the database for each learning mode with a number of correct answers)

### Other features

- `[5] Speed test mode` has different styles (e.g., background color or some animations) so user can feel the pressure.
- `[5] Speed test mode` can be played separately as a game with a score.
- `[6] Word building mode` can be played separately as a game with a score.
- at the end of a session, the user can see a quick recap screen with words learned, words struggled with and words
  scheduled for review
- words have a label that shows if it's a new meaning of the word, or it's a review