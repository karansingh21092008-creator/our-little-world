// The list of game levels. Each finished level lives in its own folder (level1/, level2/ ...).
// Level 1 holds the whole first story: picking the moonflowers, the kidnapping, the journey,
// the island rescue and the flight back home.
export const LEVELS = [
  {
    id: 1,
    folder: 'level1',
    icon: '🌙',
    title: 'Level 1: The Moonflower Night',
    text: 'From picking moonflowers in the garden, to rescuing Ishu and Jay Lakshmi, to flying back home.',
    ready: true,
  },
  {
    id: 2,
    folder: 'level2',
    icon: '🔒',
    title: 'Level 2',
    text: 'Coming soon…',
    ready: false,
  },
];
export const levelById = (id) => LEVELS.find((l) => l.id === id) || LEVELS[0];
