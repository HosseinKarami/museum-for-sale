// The rooms, oldest first. Add or move an exhibit here.
// Facts about a piece come from its seller. General history is ours and should stay easy to check.

export interface Exhibit {
  key: string;
  name: string;
  /** Read out on the label, like "95 million years old". */
  age: string;
  /** For the big counter, counted back from today. */
  years: number;
  text: string;
  wall: string;
  /** Shopify variant IDs, best first. The first one still for sale is shown. */
  picks: string[];
  /** Longest side in the room, in metres. Most real pieces are far smaller. */
  size: number;
  /** How far it bulges, as a share of its longest side. */
  depth: number;
  /** Stones swell in the middle. Slabs are flat with rounded edges. */
  shape: 'stone' | 'slab';
  /** Held up by a brass pin, or standing on the plinth. */
  mount: 'pin' | 'stand';
  /** How strongly the photo's own light and dark becomes texture under the lamp. */
  relief: number;
  /** Lets light through, like amber. */
  glow?: number;
}

const THIS_YEAR = new Date().getFullYear();

export const EXHIBITS: Exhibit[] = [
  {
    key: 'meteorite', name: 'Iron meteorite', age: 'About 4.5 billion years old', years: 4_500_000_000,
    text: 'Older than any rock on Earth. It fell on Argentina between 4,000 and 5,000 years ago.',
    wall: '#8a2a20', picks: ['47602203230503', '67757161349210'], size: 0.74, depth: 0.2, shape: 'stone', mount: 'pin', relief: 1.4,
  },
  {
    key: 'moon', name: 'A slice of the Moon', age: 'Crust from about 4.4 billion years ago', years: 4_400_000_000,
    text: 'An impact knocked this rock off the Moon, and it came down in Northwest Africa.',
    wall: '#27408f', picks: ['53973533229237', '54238916509877'], size: 0.76, depth: 0.05, shape: 'slab', mount: 'pin', relief: 0.8,
  },
  {
    key: 'acasta', name: 'Acasta gneiss', age: 'About 4 billion years old', years: 4_020_000_000,
    text: 'One of the oldest known rocks on Earth, from a riverbank in northern Canada.',
    wall: '#d06a2c', picks: ['42175600558214', '42175628476550'], size: 0.76, depth: 0.08, shape: 'slab', mount: 'pin', relief: 0.8,
  },
  {
    key: 'trilobite', name: 'Trilobite', age: 'About 450 million years old', years: 450_000_000,
    text: 'Trilobites crawled the sea floor for almost 300 million years. This one comes from Morocco.',
    wall: '#157a72', picks: ['21580424839228', '57272783372661'], size: 0.8, depth: 0.18, shape: 'stone', mount: 'pin', relief: 1.4,
  },
  {
    key: 'spinosaurus', name: 'Spinosaurus tooth', age: 'About 95 million years old', years: 95_000_000,
    text: 'Spinosaurus was longer than T. rex and ate fish. It shed its worn teeth, so people still find them.',
    wall: '#5f7a34', picks: ['43787898683625', '50203174240449'], size: 0.82, depth: 0.16, shape: 'stone', mount: 'pin', relief: 0.9,
  },
  {
    key: 'amber', name: 'Insect in amber', age: '34 to 40 million years old', years: 36_000_000,
    text: 'Tree resin ran over an insect and hardened. That forest is now under the Baltic Sea.',
    wall: '#56275e', picks: ['67559670579370', '63959140794717'], size: 0.74, depth: 0.17, shape: 'stone', mount: 'pin', relief: 0.25, glow: 0.3,
  },
  {
    key: 'megalodon', name: 'Megalodon tooth', age: '4 to 7 million years old', years: 5_000_000,
    text: 'From a shark as long as a bus. Divers find these by touch in the muddy rivers of South Carolina.',
    wall: '#1c6c94', picks: ['53474894840103', '53475527622951'], size: 0.78, depth: 0.12, shape: 'stone', mount: 'pin', relief: 0.9,
  },
  {
    key: 'arrowhead', name: 'Flint arrowhead', age: 'Made around 3000 BC', years: 5_000,
    text: 'Chipped by hand in North Africa while the Sahara was turning into a desert. It is as long as a paperclip.',
    wall: '#dba32f', picks: ['51678275961147', '47253519663419'], size: 0.76, depth: 0.1, shape: 'stone', mount: 'pin', relief: 1,
  },
  {
    key: 'glass', name: 'Roman glass', age: 'More than 1,700 years old', years: 1_700,
    text: 'Broken glass from the Roman Empire. Centuries underground gave it these colours.',
    wall: '#a93622', picks: ['55545138545012', '40700141142114'], size: 0.74, depth: 0.06, shape: 'slab', mount: 'pin', relief: 0.8, glow: 0.12,
  },
  {
    key: 'bowl', name: 'Ming bowl', age: 'About 400 years old', years: 400,
    text: 'Blue and white porcelain from China. The seller believes it went down with a ship.',
    wall: '#8fb39a', picks: ['44906799005912', '46695699906776'], size: 0.84, depth: 0.3, shape: 'stone', mount: 'stand', relief: 0,
  },
  {
    key: 'titanic', name: 'Titanic postcard', age: 'Posted in 1912', years: THIS_YEAR - 1912,
    text: 'Printed in France just after the ship sank. The caption says 1,800 died. The real number was about 1,500.',
    wall: '#23395c', picks: ['53882828914869'], size: 0.94, depth: 0.012, shape: 'slab', mount: 'pin', relief: 0,
  },
  {
    key: 'typewriter', name: 'Olivetti typewriter', age: 'Made in Spain in the 1950s', years: THIS_YEAR - 1955,
    text: 'The Pluma 22 was small enough to travel with. This one is restored and still types.',
    wall: '#78bfae', picks: ['47401086681421', '47401599271245'], size: 0.9, depth: 0.16, shape: 'slab', mount: 'stand', relief: 0.3,
  },
  {
    key: 'apollo', name: 'Apollo 11 foil', age: 'Flew in July 1969', years: THIS_YEAR - 1969,
    text: 'The gold scrap in the corner went to the Moon and back on the command module.',
    wall: '#c4c8cc', picks: ['44045218775257'], size: 0.86, depth: 0.02, shape: 'slab', mount: 'pin', relief: 0,
  },
  {
    key: 'gameboy', name: 'Nintendo Game Boy', age: 'First sold in 1989', years: THIS_YEAR - 1989,
    text: 'Four AA batteries, a green screen and Tetris. The Game Boy family went on to sell over 118 million.',
    wall: '#7763b5', picks: ['50957320355905', '49670648692958'], size: 0.84, depth: 0.13, shape: 'slab', mount: 'stand', relief: 0.2,
  },
];

export const HALL_WALL = '#352c29';
export const LAST_WALL = '#f3c22f';
