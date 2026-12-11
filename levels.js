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
    icon: '🏘️',
    title: 'Level 2: Our Town',
    text: 'Ride bikes on the race track, visit the houses, play games and swim on the roof of the Big House. (More tasks coming soon.)',
    ready: true,
  },
];
export const levelById = (id) => LEVELS.find((l) => l.id === id) || LEVELS[0];
