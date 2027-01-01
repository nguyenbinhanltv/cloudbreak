/**
 * The third task of each day from `FROM` on, by the key of `taskKey`. The snow of one day has twice as much to give as that of another, so the
 * number that a good driver just reaches is found by driving that day: npx tsx tools/snow-hunt.ts hard 2027-01-02 180 48
 * Has to be made anew when `RULES` of duel.ts go up: then the snow of these days is another one.
 */
export const HARD_RULES = 6;
export const FROM = '2027-01-02';
export const HARD_TASKS = `
chain5 treasures6 points10000 chain5 chain4 points14000 treasures6 trails5 chain5 treasures5 treasures6 trails6 things10 points13000
dodge15 points9000 treasures4 trails6 treasures7 chain5 points15000 dodge14 treasures3 points14000 points12000 dodge14 points12000 points13000
chain5 treasures5 points9000 chain4 chain5 points15000 points10000 dodge14 trails7 points15000 points11000 dodge15 trails5 points9000
points15000 points12000 dodge15 treasures7 points13000 trails7 chain4 chain5 points14000 chain5 treasures4 points15000 chain5 points13000
treasures8 treasures3 points15000 chain4 points10000 saola1 things10 chain4 treasures6 points15000 treasures4 chain4 points10000 points12000
dodge16 things10 chain5 saola1 points7000 points12000 dodge15 points10000 treasures4 chain4 treasures7 saola1 points13000 chain5
points15000 points9000 points10000 chain5 saola1 treasures8 dodge14 saola1 trails4 points12000 points11000 dodge13 points9000 trails4
treasures7 points11000 treasures5 things11 points12000 chain5 points15000 chain4 points15000 chain5 chain4 points12000 trails5 saola1
treasures3 points15000 points13000 chain4 points12000 points13000 points14000 things10 chain5 points12000 dodge16 points12000 trails6 points11000
treasures8 points8000 points13000 points11000 points12000 dodge15 points15000 chain5 things10 points13000 chain4 dodge14 points12000 trails6
chain5 treasures7 points13000 chain5 saola1 treasures5 saola1 dodge15 chain4 saola1 points10000 saola1 points12000 treasures4
treasures3 trails5 treasures8 dodge15 points13000 chain4 points10000 points13000 points11000 saola1 chain5 saola1 points13000 saola1
points12000 dodge14 points12000 chain5 dodge16 trails5 treasures7 chain4 points11000 points14000 treasures3 chain5
`.trim().split(/\s+/);
