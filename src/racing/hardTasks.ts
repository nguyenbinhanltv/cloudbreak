/**
 * The third task of each day from `FROM` on, by the key of `taskKey`. The snow of one day has twice as much to give as that of another, so the
 * number that a good driver just reaches is found by driving that day: npx tsx tools/snow-hunt.ts hard 2027-01-02 180 48
 * Has to be made anew when `RULES` of duel.ts go up: then the snow of these days is another one.
 */
export const HARD_RULES = 5;
export const FROM = '2027-01-02';
export const HARD_TASKS = `
chain5 treasures6 points10000 chain5 chain4 points13000 treasures5 trails5 chain5 points15000 treasures6 trails7 things10 points13000
dodge16 chain5 treasures3 trails7 treasures7 chain5 points14000 dodge14 points9000 chain5 points14000 dodge15 points13000 points12000
chain5 treasures5 points8000 chain5 points15000 points14000 points10000 dodge14 trails7 saola1 points10000 dodge16 trails7 points9000
treasures7 points12000 dodge15 treasures7 points12000 trails7 chain5 treasures6 points14000 things11 chain4 points15000 treasures4 points15000
chain4 dodge16 treasures5 things11 chain4 dodge13 things10 chain4 saola1 points15000 things11 chain5 points10000 saola1
dodge16 things10 chain5 points13000 points8000 points12000 dodge15 trails7 treasures4 chain4 treasures7 dodge16 points14000 chain5
points15000 points10000 points9000 chain5 points11000 points14000 dodge13 saola1 trails5 points11000 points10000 dodge13 points8000 trails5
treasures6 chain4 treasures5 things11 points14000 chain5 points14000 points12000 chain5 points15000 points10000 saola1 trails4 chain5
saola1 points15000 treasures8 points9000 points10000 points13000 points14000 dodge14 treasures4 points12000 dodge16 chain5 trails6 points10000
treasures8 chain5 chain4 points10000 points11000 chain4 points15000 trails7 chain5 chain4 chain5 dodge15 points12000 trails7
chain5 treasures7 trails8 chain5 treasures6 treasures5 saola1 dodge15 chain4 saola1 points9000 treasures6 saola1 treasures4
treasures3 chain4 treasures7 dodge16 points12000 chain4 points9000 trails5 points11000 chain5 points14000 saola1 points14000 chain5
trails7 dodge14 points12000 chain5 dodge16 trails5 treasures7 points10000 chain4 points12000 treasures3 chain5
`.trim().split(/\s+/);
