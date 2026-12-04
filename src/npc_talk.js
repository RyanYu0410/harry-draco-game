// Little conversations the background people have with each other, about what's around them. crowd.js plays them
// between a chatting pair (positional audio, quiet, only when you're near) with talking / listening gestures.
// Voiced by tools/voice/gen_npc_voices.py into web/voice/npc/ (manifest_npc.json): each speaker has a base Kokoro
// voice and a pitch so the few installed voices stretch to many people.
//   VOICE[kind] = [kokoro voice, speed, pitch]  (pitch = Web Audio playbackRate on top)
export const VOICE = {
  npc_student_a: ['bm_fable', 1.05, 1.12], npc_student_c: ['bm_george', 1.04, 1.1],
  npc_student_b: ['bf_emma', 1.04, 1.12], npc_student_d: ['bf_emma', 1.0, 1.06],
  npc_villager_a: ['bm_george', 0.92, 0.9], npc_villager_c: ['bm_fable', 0.98, 0.95],
  npc_villager_b: ['bf_emma', 0.97, 0.96], npc_villager_d: ['bf_emma', 0.9, 0.88],
};
// TALK[level] = list of conversations; each line is [0 or 1 (which of the pair), text]. A pair picks the ones that
// fit (topic tags match props near them, or none).
export const TALK = {
  school: [
    { lines: [[0, "Did you hear Potter set a desk on fire in Charms?"], [1, "The whole desk?"], [0, "Just the legs. Then the rest."], [1, "Honestly, that tracks."]] },
    { lines: [[1, "The fountain's running again."], [0, "Someone fixed it after the toad incident."], [1, "I'm not asking about the toad incident."], [0, "Good. Nobody is."]] },
    { lines: [[0, "Look at that sky. It's nearly orange."], [1, "Sunset over the towers. It never gets old."], [0, "You say that every evening."], [1, "And it's true every evening."]] },
    { lines: [[1, "Library after dinner?"], [0, "If you're helping me with the essay."], [1, "I'm helping you start the essay."], [0, "Fair."]] },
  ],
  library: [
    { lines: [[0, "This one's got a whole chapter on moon charts."], [1, "Read me the good bits."], [0, "There aren't any good bits."], [1, "Then why are you still reading it?"]] },
    { lines: [[1, "The moonlight through those windows is lovely."], [0, "It's also the only light I can read by."], [1, "Romantic and practical."], [0, "Shh. The librarian."]] },
    { lines: [[0, "Have you seen the top shelf? Who even reaches that?"], [1, "There's a gallery, you know. With stairs."], [0, "Stairs are for people with time."], [1, "We're in a library at midnight."]] },
    { lines: [[1, "Malfoy's teaching Potter? Here?"], [0, "Don't stare. Just... read."], [1, "I'm reading. Very hard."], [0, "Your book's upside down."]] },
  ],
  cottage: [
    { lines: [[0, "Morning. Lovely and still, isn't it?"], [1, "Mist on the fields again. It'll burn off by ten."], [0, "Bells at nine, mind. Vicar's new rope."], [1, "Heaven help us all."]] },
    { lines: [[1, "Have you met the two at the cottage?"], [0, "Only to wave to. They keep that garden beautiful."], [1, "She does the roses. He does the tea."], [0, "Sounds about right."]] },
    { lines: [[0, "That gate wants oiling."], [1, "It's been squeaking since spring."], [0, "I'll bring the can round Sunday."], [1, "You said that last Sunday."]] },
    { lines: [[1, "Tea at mine after church?"], [0, "Only if it's the good biscuits."], [1, "It's always the good biscuits."], [0, "Then I'll be there."]] },
    { lines: [[0, "The lavender's out by the wall."], [1, "Smells like summer already."], [0, "Bees think so too."], [1, "Leave them be. They're working."]] },
  ],
};
