import type { SpaceFixture } from './types.ts';

export const SPACE_EN: SpaceFixture = {
  key: 'ashford',
  name: 'Ashford Watch',
  description:
    'A low-prep gaslamp heist and occult investigation game set along the wet stone docks of Ashford. Our crew is halfway through lifting a sealed customs ledger from Blackfriar House without tripping the harbor bell.\n\nPrivate table — invite link required.',
  ownerKey: 'samben',
  language: 'en',
  defaultDiceType: 'd6',
  isPublic: false,
  explorable: false,
  allowSpectator: false,
  createdDaysAgo: 32,
  members: [
    { userKey: 'samben', isAdmin: true, isGameMaster: true, joinedDaysAgo: 32 },
    { userKey: 'claire', isAdmin: true, isGameMaster: false, joinedDaysAgo: 31 },
    { userKey: 'devon', joinedDaysAgo: 31 },
    { userKey: 'priya', joinedDaysAgo: 30 },
    { userKey: 'qiao', joinedDaysAgo: 29 },
  ],
  spaceCounters: [
    {
      key: 'alarm_clock',
      aliases: ['alarm'],
      displayName: 'Blackfriar Alarm Clock',
      value: 3,
      min: 0,
      max: 6,
      tags: ['clock'],
    },
    { key: 'heat', displayName: 'Crew Heat', value: 3, min: 0, max: 9, tags: ['crew'] },
  ],
  characters: [
    {
      key: 'maren',
      name: 'Maren Vance',
      ident: 'maren',
      aliases: ['vance'],
      description:
        'Former harbor pilot turned second-story burglar. Keeps a waxed canvas coat and a set of brass picks stitched into the lining.',
      color: '#9b2226;#f56565',
      ownerKey: 'claire',
      accessPolicy: 'Public',
      tags: ['PC', 'Lurk'],
      createdDaysAgo: 31,
      counters: [
        { key: 'stress', displayName: 'Stress', value: 2, min: 0, max: 9, tags: ['core'] },
        { key: 'harm', displayName: 'Harm', value: 1, min: 0, max: 3, tags: ['core'] },
        { key: 'prowl', displayName: 'Prowl', value: 3, min: 0, max: 4, tags: ['action'] },
        { key: 'finesse', displayName: 'Finesse', value: 2, min: 0, max: 4, tags: ['action'] },
        { key: 'coin', displayName: 'Coin', value: 3, min: 0, max: 4, tags: ['gear'] },
      ],
    },
    {
      key: 'toby',
      name: 'Toby Finch',
      ident: 'toby',
      aliases: ['finch'],
      description:
        'Locksmith and amateur chemist who owes half the dockyard a favor and still insists his smoke pellets are reliable.',
      color: '#2b6cb0;#63b3ed',
      ownerKey: 'devon',
      accessPolicy: 'Public',
      tags: ['PC', 'Leech'],
      createdDaysAgo: 31,
      counters: [
        { key: 'stress', displayName: 'Stress', value: 2, min: 0, max: 9, tags: ['core'] },
        { key: 'tinker', displayName: 'Tinker', value: 3, min: 0, max: 4, tags: ['action'] },
        { key: 'study', displayName: 'Study', value: 2, min: 0, max: 4, tags: ['action'] },
        { key: 'load', displayName: 'Load', value: 4, min: 0, max: 5, tags: ['gear'] },
      ],
    },
    {
      key: 'nadia',
      name: 'Nadia Okafor',
      ident: 'nadia',
      aliases: ['okafor'],
      description:
        'Fast-talking shipping broker who knows which customs clerks take bribes and which ones take offense.',
      color: '#6b46c1;#d6bcfa',
      ownerKey: 'priya',
      accessPolicy: 'Public',
      tags: ['PC', 'Slide'],
      createdDaysAgo: 30,
      counters: [
        { key: 'stress', displayName: 'Stress', value: 3, min: 0, max: 9, tags: ['core'] },
        { key: 'sway', displayName: 'Sway', value: 3, min: 0, max: 4, tags: ['action'] },
        { key: 'consort', displayName: 'Consort', value: 2, min: 0, max: 4, tags: ['action'] },
      ],
    },
    {
      key: 'julian',
      name: 'Julian Mercer',
      ident: 'julian',
      aliases: ['mercer'],
      description:
        'Quiet lookout perched on the warehouse eaves with a folding spyglass and an old revolver.',
      color: 'palette:green',
      ownerKey: 'qiao',
      accessPolicy: 'Public',
      tags: ['PC', 'Hound'],
      createdDaysAgo: 29,
      counters: [
        { key: 'stress', displayName: 'Stress', value: 1, min: 0, max: 9, tags: ['core'] },
        { key: 'hunt', displayName: 'Hunt', value: 2, min: 0, max: 4, tags: ['action'] },
        { key: 'survey', displayName: 'Survey', value: 3, min: 0, max: 4, tags: ['action'] },
      ],
    },
    {
      key: 'halstead',
      name: 'Inspector Halstead',
      ident: 'halstead',
      description:
        'Methodical customs inspector who signs off the midnight shifts at Blackfriar House.',
      color: 'palette:grey',
      ownerKey: 'samben',
      accessPolicy: 'GameMaster',
      tags: ['NPC', 'Bluecoats'],
      createdDaysAgo: 31,
      counters: [{ key: 'suspicion', displayName: 'Suspicion', value: 2, min: 0, max: 6 }],
    },
  ],
  documents: [
    {
      key: 'ashford-factions',
      creatorKey: 'samben',
      keywords: ['ashford', 'blackfriar', 'factions'],
      tags: ['setting'],
      accessPolicy: 'Public',
      revisions: [
        {
          operatorKey: 'samben',
          title: 'Ashford Docks & Factions',
          text: '**Blackfriar Customs House** sits on Pier 4, flanked by coal barges and a single iron footbridge. The Harbor Wardens change shifts at *midnight sharp*.',
          createdMinutesAgo: 20000,
        },
      ],
    },
    {
      key: 'vault-plan',
      creatorKey: 'claire',
      keywords: ['score', 'blackfriar', 'ledger'],
      tags: ['job', 'plan'],
      accessPolicy: 'Collaborative',
      revisions: [
        {
          operatorKey: 'claire',
          title: 'Blackfriar Vault Job Plan',
          text: '- Entry: coal chute on the east wall (Toby handles the latch).\n- Distraction: Nadia stalls the night clerk at the front desk.\n- Extraction: Maren lifts the manifest; Julian watches the footbridge.',
          createdMinutesAgo: 1800,
        },
      ],
    },
    {
      key: 'gm-twists',
      creatorKey: 'samben',
      keywords: ['clocks', 'twists'],
      tags: ['gm-only'],
      accessPolicy: 'GameMaster',
      accessChannelKey: 'gm-clocks',
      revisions: [
        {
          operatorKey: 'samben',
          title: 'Faction Clocks & Twists',
          text: 'The ledger is already missing two pages—Inspector Halstead locked them in his desk drawer upstairs after spotting a forged seal.',
          createdMinutesAgo: 1500,
        },
      ],
    },
  ],
  channels: [
    {
      key: 'score',
      name: 'score-blackfriar',
      topic: 'Score #4: Pier 4 infiltration, the Blackfriar safe, and the harbor getaway',
      isPublic: true,
      defaultDiceType: 'd6',
      type: 'in_game',
      createdDaysAgo: 32,
      members: [
        { userKey: 'samben', isMaster: true, joinedDaysAgo: 32 },
        { userKey: 'claire', characterKey: 'maren', joinedDaysAgo: 31 },
        { userKey: 'devon', characterKey: 'toby', joinedDaysAgo: 31 },
        { userKey: 'priya', characterKey: 'nadia', joinedDaysAgo: 30 },
        { userKey: 'qiao', characterKey: 'julian', joinedDaysAgo: 29 },
      ],
      messages: [
        // ---- Beat 1: Pier 4 approach & coal-chute entry (250 ~ 192 min ago) ----
        {
          key: 'en-sc-01',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          pinned: true,
          minutesAgo: 250,
          source:
            '**Score Brief**: Lift the red-bound shipping manifest from Blackfriar House before the 00:30 harbor barge departs. Alarm Clock starts at `1/6`.',
        },
        {
          key: 'en-sc-p02',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          minutesAgo: 245,
          source:
            'Midnight fog hangs low over Pier 4, turning the gas lamps into pale amber halos. The tide slaps steadily against the hull of a coal barge moored below the east wall of **Blackfriar Customs House**.',
        },
        {
          key: 'en-sc-p03',
          senderKey: 'qiao',
          characterKey: 'julian',
          minutesAgo: 241,
          source:
            '.me settles onto the wet slate tiles of the opposite warehouse roof and snaps open his brass spyglass, sweeping the east footbridge.',
        },
        {
          key: 'en-sc-p04',
          senderKey: 'qiao',
          characterKey: 'julian',
          minutesAgo: 238,
          source: '.r w 6 Survey guard patrol intervals along Pier 4',
          rollMatcher: (results) => results[0]?.type === 'DicePool' && results[0].value >= 2,
        },
        {
          key: 'en-sc-p05',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          minutesAgo: 234,
          source:
            'Clean read. Two bluecoats just rotated off the footbridge for hot tea at the toll booth, leaving only the duty sergeant at the front grille—and a single dockhand dozing on the coal barge.',
        },
        {
          key: 'en-sc-p06',
          senderKey: 'claire',
          characterKey: 'maren',
          minutesAgo: 230,
          source:
            'Maren catches Julian’s double-flash from the roof and jerks her chin toward the iron grate above the coal chute. "Twelve minutes before the watchman finishes his mug. Tell me you oiled those bolt cutters, Finch."',
        },
        {
          key: 'en-sc-p07',
          senderKey: 'devon',
          characterKey: 'toby',
          minutesAgo: 226,
          source:
            '"Better—warmed-up alchemical grease and a prybar wrapped in felt." Toby grins, unbuckling his satchel under the eaves. "Won’t squeak louder than a wet boot."',
        },
        {
          key: 'en-sc-p08',
          senderKey: 'priya',
          characterKey: 'nadia',
          minutesAgo: 222,
          source:
            '"Give me a ninety-second head start to reach the front steps," Nadia says, smoothing the lapel of her wool coat and checking the forged customs stamps tucked inside her leather folio. "If the sergeant hears *any* clanking, I’ll blame the steam pipes."',
        },
        {
          key: 'en-sc-p09',
          senderKey: 'devon',
          inGame: false,
          minutesAgo: 219,
          source:
            '(Quick check: light load for Toby is 4/5 right now, right? Saving 1 slot for a smoke pellet just in case.)',
        },
        {
          key: 'en-sc-p10',
          senderKey: 'samben',
          inGame: false,
          minutesAgo: 217,
          source:
            'Yep, your counter has `load = 4/5`. Go ahead and roll Tinker for the chute latch—Risky / Standard.',
        },
        {
          key: 'en-sc-p11',
          senderKey: 'devon',
          characterKey: 'toby',
          minutesAgo: 213,
          source: '.r sr 5 Tinker the rusted iron latch on the east coal chute',
          rollMatcher: (results) => results[0]?.type === 'DicePool' && results[0].value >= 2,
        },
        {
          key: 'en-sc-p12',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          minutesAgo: 209,
          source:
            'The rusted pin yields with a dull *thud* instead of a shriek. Toby eases the iron flap open just enough for two slim bodies to slide down the coal dust into the darkened cellar beneath the clerks’ hall.',
        },
        {
          key: 'en-sc-p13',
          senderKey: 'claire',
          characterKey: 'maren',
          minutesAgo: 205,
          source:
            '.me drops silently onto a burlap sack of anthracite, brushing soot off her knees before easing the cellar door open a crack.',
        },
        {
          key: 'en-sc-p14',
          senderKey: 'devon',
          characterKey: 'toby',
          minutesAgo: 201,
          source:
            '"See? Told you the felt wrap works," Toby whispers, immediately sneezing softly into his sleeve from the coal dust.',
        },
        {
          key: 'en-sc-p15',
          senderKey: 'claire',
          characterKey: 'maren',
          minutesAgo: 197,
          source: '"Shh. Nadia’s up."',
        },

        // ---- Beat 2: Front desk bluff & cracking the safe (190 ~ 108 min ago) ----
        {
          key: 'en-sc-02',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          minutesAgo: 190,
          source:
            'Rain streaks the frosted glass above the customs hall. Inside the clerks’ room, a single gas lamp hisses over three mahogany desks—and the iron safe sits half-hidden behind a stack of crate manifests.',
        },
        {
          key: 'en-sc-03',
          senderKey: 'priya',
          characterKey: 'nadia',
          minutesAgo: 185,
          source:
            '"Evening, Sergeant. Terribly sorry about the hour, but the *SS Cormorant* can’t clear Pier 2 until someone countersigns these ballast slips." Nadia leans on the brass grille with an easy smile.',
        },
        {
          key: 'en-sc-04',
          senderKey: 'samben',
          speakerName: 'Watch Sergeant',
          inGame: true,
          minutesAgo: 180,
          source:
            '.as Watch Sergeant; "Cormorant isn’t due until Thursday, miss. Let me fetch the duty sheet—stay right by the railing."',
        },
        {
          key: 'en-sc-05',
          senderKey: 'priya',
          characterKey: 'nadia',
          minutesAgo: 175,
          source: '.r sr 6 Sway to keep the sergeant busy at the counter',
          rollMatcher: (results) => results[0]?.type === 'DicePool' && results[0].value >= 2,
        },
        {
          key: 'en-sc-06',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          minutesAgo: 170,
          source:
            'Two clean hits—he grumbles about clerical errors and turns his back to dig through the cabinet behind him. That buys Maren and Toby a solid minute in the back corridor.',
        },
        {
          key: 'en-sc-07',
          senderKey: 'devon',
          characterKey: 'toby',
          minutesAgo: 165,
          source:
            '.me crouches beside the iron safe, resting a wooden stethoscope against the brass dial.',
        },
        {
          key: 'en-sc-08',
          senderKey: 'devon',
          characterKey: 'toby',
          minutesAgo: 160,
          source: '.r srp 5 Tinker the tumbler lock (pushing for extra speed)',
          rollMatcher: (results) => results[0]?.type === 'DicePool' && results[0].value >= 2,
        },
        {
          key: 'en-sc-09',
          senderKey: 'claire',
          characterKey: 'maren',
          minutesAgo: 155,
          source:
            '"Easy, Finch—second pin’s sticky." Maren slips a thin tension wrench in beside his pick and pushes herself to steady the dial.',
        },
        {
          key: 'en-sc-10',
          senderKey: 'claire',
          characterKey: 'maren',
          minutesAgo: 150,
          source: '.st stress+2',
        },
        {
          key: 'en-sc-11',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          minutesAgo: 145,
          source:
            '.h(@claire) The door swings open an inch with a dull click. Inside sits the red ledger—and tucked beneath it, a waxed envelope stamped with **your brother’s old shipping mark**.',
        },
        {
          key: 'en-sc-12',
          senderKey: 'claire',
          characterKey: 'maren',
          minutesAgo: 140,
          source:
            'Maren freezes for half a heartbeat, then slides both the ledger and the envelope inside her coat without saying a word.',
        },
        {
          key: 'en-sc-13',
          senderKey: 'qiao',
          characterKey: 'julian',
          minutesAgo: 135,
          source: '.r w 7 Survey the footbridge from the warehouse roof',
          rollMatcher: (results) => results[0]?.type === 'DicePool' && results[0].value >= 2,
        },
        {
          key: 'en-sc-14',
          senderKey: 'qiao',
          characterKey: 'julian',
          minutesAgo: 130,
          source:
            'Two quick taps on the drainpipe—Julian’s signal for trouble. Through the rain, a lantern bobs onto the east bridge; Inspector Halstead is making an unscheduled round.',
        },
        {
          key: 'en-sc-14b',
          senderKey: 'samben',
          speakerName: 'Inspector Halstead',
          characterKey: 'halstead',
          minutesAgo: 125,
          source:
            'The front doors swing wide, letting in a gust of wet harbor air. Halstead shakes rain from his umbrella and narrows his eyes at the desk. "Sergeant, why is the coal-cellar vent rattling—and who is this?"',
        },
        {
          key: 'en-sc-14c',
          senderKey: 'priya',
          characterKey: 'nadia',
          minutesAgo: 120,
          source:
            '"Ah, Inspector Halstead—just the man I needed." Nadia doesn’t blink, stepping neatly between Halstead and the back hallway. "Someone misfiled Pier 2’s customs bond, and my captain is threatening to wake the Port Master."',
        },
        {
          key: 'en-sc-14d',
          senderKey: 'priya',
          characterKey: 'nadia',
          minutesAgo: 116,
          source: '.st stress+1',
        },
        {
          key: 'en-sc-14e',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          minutesAgo: 112,
          source:
            'Nadia resists Halstead’s suspicion long enough to hold him in the foyer, though the Alarm Clock ticks up to `3/6`. Meanwhile, Maren and Toby only have seconds to clear the back hall.',
        },

        // ---- Beat 3: Smoke pellet, barge getaway & waxed envelope (105 ~ 22 min ago) ----
        {
          key: 'en-sc-15',
          senderKey: 'claire',
          inGame: false,
          minutesAgo: 105,
          source:
            'Can I spend 1 coin in a flashback to have paid the barge hand to hold the gangplank for two extra minutes?',
        },
        {
          key: 'en-sc-16',
          senderKey: 'samben',
          inGame: false,
          minutesAgo: 102,
          source: '100% yes—1 coin, no stress. Mark it down and narrate the escape!',
        },
        {
          key: 'en-sc-17',
          senderKey: 'claire',
          characterKey: 'maren',
          minutesAgo: 98,
          source: '.st coin-1',
        },
        {
          key: 'en-sc-18',
          senderKey: 'claire',
          characterKey: 'maren',
          minutesAgo: 95,
          source: '.st show',
        },
        {
          key: 'en-sc-19',
          senderKey: 'claire',
          characterKey: 'maren',
          minutesAgo: 91,
          source:
            'Maren nudges the safe door shut so the latch clicks clean, then jerks her head toward the back loading window. "Earlier tonight I slipped the coal-barge pilot a silver crown to cast off late. If we drop onto his awning now, we’re out of the bay before the bell rings."',
        },
        {
          key: 'en-sc-20',
          senderKey: 'devon',
          characterKey: 'toby',
          minutesAgo: 86,
          source:
            'Boots thud down the corridor—one of the clerks spotted the open cellar door! Toby twists the brass cap off his last smoke pellet and rolls it neatly under the doorframe. "Now *this* part is definitely reliable."',
        },
        {
          key: 'en-sc-21',
          senderKey: 'devon',
          characterKey: 'toby',
          minutesAgo: 83,
          source: '.st load-1',
        },
        {
          key: 'en-sc-22',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          minutesAgo: 79,
          source:
            'Thick, clove-scented grey smoke boils into the back hallway, triggering a chorus of coughing and shouting behind you. Maren vaults the wet windowsill onto the canvas barge awning; Toby scrambles right behind her.',
        },
        {
          key: 'en-sc-23',
          senderKey: 'qiao',
          characterKey: 'julian',
          minutesAgo: 74,
          source:
            'From the warehouse roof, Julian spots Nadia stepping calmly out the front doors into the fog—just as Halstead realizes he’s been played. Julian kicks the rope brake on the cargo hoist to drop a ladder down toward the pier edge.',
        },
        {
          key: 'en-sc-24',
          senderKey: 'qiao',
          characterKey: 'julian',
          minutesAgo: 70,
          source: '.st stress+2',
        },
        {
          key: 'en-sc-25',
          senderKey: 'qiao',
          characterKey: 'julian',
          minutesAgo: 67,
          source: '.r sr 6 Hunt/Finesse to time the cargo hoist drop right beside Nadia',
          rollMatcher: (results) => results[0]?.type === 'DicePool' && results[0].value >= 2,
        },
        {
          key: 'en-sc-26',
          senderKey: 'priya',
          characterKey: 'nadia',
          minutesAgo: 62,
          source:
            'Nadia doesn’t break stride—she catches the iron rung with one gloved hand, swings clear over the mooring bollards, and lands lightly on the barge’s stern deck as the steam whistle blows.',
        },
        {
          key: 'en-sc-27',
          senderKey: 'samben',
          speakerName: 'Inspector Halstead',
          characterKey: 'halstead',
          minutesAgo: 56,
          source:
            'Halstead bursts onto the stone quay waving his lantern through the smoke, his voice sharp over the churning paddlewheel: "Harbor Watch! Drop the chain on Pier 4—stop that coal barge!"',
        },
        {
          key: 'en-sc-28',
          senderKey: 'devon',
          characterKey: 'toby',
          minutesAgo: 51,
          source:
            'Toby leans over the rail, grins through a smear of coal soot, and gives the Inspector a polite two-finger salute as the barge slips past the timber pilings into the thick river fog.',
        },
        {
          key: 'en-sc-29',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          minutesAgo: 45,
          source:
            'Ten minutes later, the harbor bell fades behind a wall of rain. Under the tarpaulin amidships, the four of you huddle around a shuttered bullseye lantern with the red customs ledger—dry, intact, and noticeably thinner than it should be.',
        },
        {
          key: 'en-sc-30',
          senderKey: 'priya',
          characterKey: 'nadia',
          minutesAgo: 40,
          source:
            '"Hold on—pages forty-two and forty-three have been sliced out with a razor," Nadia says, tilting the binding toward the lamp. Then she looks up at Maren. "And you’ve been clutching your coat pocket since we left the hall. What else was in that safe?"',
        },
        {
          key: 'en-sc-31',
          senderKey: 'claire',
          characterKey: 'maren',
          minutesAgo: 34,
          source:
            'Maren hesitates for a beat, then sets the waxed envelope on top of the red ledger. Even damp from the rain, the green wax crest—a compass rose pierced by an anchor—is unmistakable. "It’s my brother’s mark. He’s been missing since the *Hesperus* went down three winters ago."',
        },
        {
          key: 'en-sc-32',
          senderKey: 'qiao',
          characterKey: 'julian',
          minutesAgo: 29,
          source:
            'Julian lowers his spyglass, quiet for a second before glancing back toward the glow of Blackfriar House. "Then Halstead wasn’t guarding ordinary customs manifests tonight."',
        },
        {
          key: 'en-sc-33',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          minutesAgo: 24,
          source:
            'And that is our curtain call for Score #4! Next session starts in **Downtime**—payoff, heat, entanglements, and cracking open that waxed envelope.',
        },
        {
          key: 'en-sc-34',
          senderKey: 'devon',
          inGame: false,
          minutesAgo: 21,
          source:
            'What an ending!! That cargo hoist swing + smoke pellet getaway felt straight out of a movie.',
        },
      ],
    },
    {
      key: 'downtime',
      name: 'downtime-table',
      topic: 'OOC table talk, XP triggers, and scheduling',
      isPublic: true,
      defaultDiceType: 'd6',
      type: 'out_of_game',
      createdDaysAgo: 32,
      members: [
        { userKey: 'samben', isMaster: true, joinedDaysAgo: 32 },
        { userKey: 'claire', joinedDaysAgo: 31 },
        { userKey: 'devon', joinedDaysAgo: 31 },
        { userKey: 'priya', joinedDaysAgo: 30 },
        { userKey: 'qiao', joinedDaysAgo: 29 },
      ],
      messages: [
        {
          key: 'en-ooc-01',
          senderKey: 'samben',
          inGame: false,
          minutesAgo: 240,
          source:
            'Awesome session everyone. Next week we wrap the Blackfriar getaway and move straight into downtime.',
        },
        {
          key: 'en-ooc-02',
          senderKey: 'devon',
          inGame: false,
          minutesAgo: 230,
          source: 'Toby definitely earned an XP mark for improvising with the wooden stethoscope.',
        },
        {
          key: 'en-ooc-03',
          senderKey: 'claire',
          inGame: false,
          minutesAgo: 222,
          source:
            'I am *very* suspicious about what Sam just whispered to Maren. Cannot wait for next Thursday.',
        },
      ],
    },
    {
      key: 'fate-oneshot',
      name: 'oneshot-fate',
      topic: 'Side one-shot using Fate dice (default FATE)',
      isPublic: true,
      defaultDiceType: 'FATE',
      type: 'in_game',
      createdDaysAgo: 10,
      members: [
        { userKey: 'samben', isMaster: true, joinedDaysAgo: 10 },
        { userKey: 'claire', characterKey: 'maren', joinedDaysAgo: 10 },
        { userKey: 'devon', characterKey: 'toby', joinedDaysAgo: 10 },
      ],
      messages: [
        {
          key: 'en-fate-01',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          minutesAgo: 62,
          source:
            'Side-story interlude: the steam ferry stalls mid-river in thick fog while the boiler pressure gauge climbs past the red line. Roll **Craft (+3)** against Great (+4) opposition.',
        },
        {
          key: 'en-fate-02',
          senderKey: 'devon',
          characterKey: 'toby',
          minutesAgo: 58,
          source: '.r dF+3 Bleed the auxiliary steam valve before it blows',
          rollMatcher: (results) => results[0]?.value != null && results[0].value >= 4,
        },
        {
          key: 'en-fate-03',
          senderKey: 'claire',
          characterKey: 'maren',
          minutesAgo: 54,
          source:
            'Maren braces the rudder wheel against the current: {fate+2} to hold the ferry off the pilings.',
          rollMatcher: (results) => results[0]?.value != null && results[0].value >= 2,
        },
        {
          key: 'en-fate-04',
          senderKey: 'samben',
          speakerName: 'GM',
          inGame: true,
          minutesAgo: 50,
          source:
            'Steam erupts harmlessly over the stern and the ferry glides clear of the timber pilings—leaving you with the scene aspect ***Quietly Drifting in the Fog***.',
        },
      ],
    },
    {
      key: 'gm-clocks',
      name: 'gm-clocks',
      topic: 'GM-only faction clocks and score prep (document)',
      isPublic: false,
      defaultDiceType: 'd6',
      isDocument: true,
      type: 'document',
      createdDaysAgo: 32,
      members: [{ userKey: 'samben', isMaster: true, joinedDaysAgo: 32 }],
      messages: [
        {
          key: 'en-gm-01',
          senderKey: 'samben',
          inGame: false,
          minutesAgo: 310,
          source:
            '**Active Clocks**\n- `Blackfriar Alarm`: 3 / 6\n- `Halstead Traces the Forged Seal`: 3 / 6\n- `Dockworkers’ Strike`: 1 / 4',
        },
      ],
    },
  ],
};
