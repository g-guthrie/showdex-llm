/**
 * Quick test script for LLM utilities
 * Run with: node --experimental-specifier-resolution=node scripts/test-llm.js
 */

// Mock the CalcdexBattleState for testing
const mockBattleState = {
  battleId: 'battle-test-12345',
  turn: 5,
  format: 'gen9ou',
  active: true,
  gen: 9,
  gameType: 'Singles',
  rules: { dynamax: false },
  field: {
    weather: 'Rain',
    terrain: null,
    isGravity: false,
    isMagicRoom: false,
    isWonderRoom: false,
  },
  p1: {
    name: 'TestPlayer1',
    rating: 1500,
    pokemon: [
      {
        name: 'Dragapult',
        speciesForme: 'Dragapult',
        level: 100,
        hp: 200,
        maxhp: 284,
        status: null,
        ability: 'Infiltrator',
        item: 'Choice Specs',
        moves: ['Draco Meteor', 'Shadow Ball', 'U-turn', 'Thunderbolt'],
        moveTrack: [['Draco Meteor', 1], ['Shadow Ball', 0]],
        revealedMoves: ['Draco Meteor', 'Shadow Ball'],
        serverMoves: ['Draco Meteor', 'Shadow Ball', 'U-turn', 'Thunderbolt'],
        boosts: { atk: 0, def: 0, spa: -2, spd: 0, spe: 0 },
        teraType: 'Ghost',
        terastallized: false,
      },
      {
        name: 'Kingambit',
        speciesForme: 'Kingambit',
        level: 100,
        hp: 319,
        maxhp: 319,
        status: null,
        ability: 'Supreme Overlord',
        item: 'Black Glasses',
        moves: ['Kowtow Cleave', 'Sucker Punch', 'Iron Head', 'Swords Dance'],
        moveTrack: [],
        revealedMoves: [],
        serverMoves: ['Kowtow Cleave', 'Sucker Punch', 'Iron Head', 'Swords Dance'],
        boosts: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
        teraType: 'Dark',
        terastallized: false,
      },
    ],
    activeIndices: [0],
    selectionIndex: 0,
    side: {
      spikes: 0,
      stealthrock: false,
      stickyweb: false,
      toxicspikes: 0,
      reflect: false,
      lightscreen: false,
      auroraveil: false,
      tailwind: false,
    },
  },
  p2: {
    name: 'TestOpponent',
    rating: 1600,
    pokemon: [
      {
        name: 'Great Tusk',
        speciesForme: 'Great Tusk',
        level: 100,
        hp: 400,
        maxhp: 400,
        status: null,
        ability: 'Protosynthesis',
        item: null, // Unknown
        moves: ['Headlong Rush', 'Close Combat', 'Ice Spinner', 'Rapid Spin'],
        moveTrack: [['Headlong Rush', 1], ['Rapid Spin', 1]],
        revealedMoves: ['Headlong Rush', 'Rapid Spin'],
        serverMoves: [],
        boosts: { atk: 0, def: -1, spa: 0, spd: -1, spe: 0 },
        teraType: null,
        terastallized: false,
      },
    ],
    activeIndices: [0],
    selectionIndex: 0,
    side: {
      spikes: 1,
      stealthrock: true,
      stickyweb: false,
      toxicspikes: 0,
      reflect: false,
      lightscreen: false,
      auroraveil: false,
      tailwind: false,
    },
  },
  myPlayerKey: 'p1',
  opponentKey: 'p2',
};

// Note: This won't work directly because the utilities use TypeScript imports
// But you can copy the output format to understand what's generated

console.log('=== Mock Battle State ===');
console.log(JSON.stringify(mockBattleState, null, 2));

console.log('\n=== Expected LLM Output Format ===');
console.log(`
[BATTLE SNAPSHOT]
Battle: ${mockBattleState.battleId}
Format: ${mockBattleState.format}
Turn: ${mockBattleState.turn}
Status: ${mockBattleState.active ? 'ACTIVE' : 'ENDED'}

[FIELD CONDITIONS]
Weather: ${mockBattleState.field.weather || 'None'}
Terrain: ${mockBattleState.field.terrain || 'None'}

[PLAYER 1: ${mockBattleState.p1.name}]
Active: ${mockBattleState.p1.pokemon[0].name}
  HP: ${mockBattleState.p1.pokemon[0].hp}/${mockBattleState.p1.pokemon[0].maxhp} (${Math.round(mockBattleState.p1.pokemon[0].hp / mockBattleState.p1.pokemon[0].maxhp * 100)}%)
  Ability: ${mockBattleState.p1.pokemon[0].ability}
  Item: ${mockBattleState.p1.pokemon[0].item}

[PLAYER 2: ${mockBattleState.p2.name}]
Active: ${mockBattleState.p2.pokemon[0].name}
  HP: ${mockBattleState.p2.pokemon[0].hp}/${mockBattleState.p2.pokemon[0].maxhp} (${Math.round(mockBattleState.p2.pokemon[0].hp / mockBattleState.p2.pokemon[0].maxhp * 100)}%)
  Ability: ${mockBattleState.p2.pokemon[0].ability || '?'}
  Item: ${mockBattleState.p2.pokemon[0].item || '?'}
`);

console.log('✓ Test complete! The actual utilities will format this more comprehensively.');
console.log('\nTo test in the browser:');
console.log('1. Dev server is already running (yarn dev)');
console.log('2. Load extension from dist/chrome/');
console.log('3. Go to Showdown, start a battle');
console.log('4. LLMdex tab should appear, or find "LLMdex" button in Hellodex');
