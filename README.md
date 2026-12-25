# Legion

A browser city builder where your city plan is your defence. You lay roads, zone land and keep the power on, while a hive mind sends growing hordes that follow your roads and learn from how you fight.

This is the first playable prototype. It is built with [three.js](https://threejs.org) and TypeScript.

## Run it

```sh
npm install
npm run dev           # play while editing, also reachable from a phone on the same network
npm test              # rules and a scripted playthrough
npm run build         # normal build in dist/
npm run build:single  # the whole game as one HTML file in dist-single/
```

## Playing

| | Touch | Mouse and keyboard |
|---|---|---|
| Move | Drag | Drag, or WASD |
| Zoom | Pinch | Wheel |
| Turn | Twist two fingers | Middle drag, or Q and E |
| Build | Pick a tool, then drag or tap | Same |
| Pause | Speed buttons | Space |

- **Power runs along roads.** Each connected stretch of road is one grid. Towers are served first, then sawmills and quarries, then buildings.
- **The horde follows roads** because they are the quickest ground. The red line shows its likely route.
- **Traffic is real.** People travel to work and shops, and goods and ammunition share the same roads. Jams cost income and starve towers. Avenues carry over three times as much, but the horde is quicker on them.
- **Guns and mortars need ammo**, sent by road from the hall, outposts and depots. The arc tower runs on power alone.
- **Timber and stone** make walls and better towers. Sawmills work the woods around them and quarries the rock, and the map lights up the ground a new one would work. What they bring in travels by road to the city hall or a warehouse, and is sold when the stores are full. Towers and sites are rebuilt for half of what they cost, and stores over half full pay for up to half of that. Roads, zones and new towers only ever need money.
- **The hive answers whatever hurt it most.** Walls breed climbers, guns breed armoured shellbacks and mortars breed fast runners. Arcs breed grounded creatures that ignore most of the current. Spread the work and it learns nothing. Huge breakers join from the seventh siege.
- **Four more kinds join later**, whatever you do. Winged ones (siege 11) fly over walls, mortars cannot touch them and ordinary guns mostly miss. Spitters (14) stop short and spit acid at towers. Carriers (17) burst into six more creatures. Menders (20) heal the ones around them.
- **Watchtowers, batteries and barracks** back the towers up. A watchtower lets towers nearby see further and counts the next horde. A battery stores spare power and keeps towers firing in a blackout. A barracks sends soldiers to plug a breach.
- **Refit a tower at level 3** in one of two ways: flak gun or long gun, storm coil or stun coil, fire mortar or great mortar. Flak guns are the answer to winged ones, and long guns go for spitters, carriers and menders first.
- **Goals** under the siege bar lead you from the first power plant to killing the hive, and each pays a reward. They live in `src/sim/goals.ts`, one entry each.
- **Tap the horde during a siege** to mark a spot. Towers in reach fire much faster at it for six seconds.
- **Some sieges are special**, such as a stampede or an attack from two sides. The siege bar warns you one siege ahead.
- **The map has 25 sectors**, with your town in the middle. The outer ring is richer: its sites earn twice as much and its wind is stronger. In one corner sleeps a lair, which joins the war from siege 34 unless you settle it first.
- **You start with one sector** and hold it for 25 sieges. New towers, research and tower levels open as sieges pass. After that you can claim a neighbouring sector every few sieges.
- **Killing the hive ends the game.** Reach a sector next to the Maw, research the expedition and march. Then build towers close enough to break the hive's five hearts, while it fights back harder with each one lost.
- **The flag button** holds research, city policies and the march on the Maw.
- **A big city grows landmarks.** After the tenth siege, a city of 2,400 people can grow its best-placed buildings to a fourth level.
- **Shops live on passing trade.** Spread them where many people can reach them by road.
- **Charters** are lasting choices between two bonuses, offered after certain sieges.
- **Start a siege early** from the siege bar when you feel ready. You are paid for the days you skip.
- **Ore and farms.** Every sector has rust-red ore seams and dark, fertile ground, with the richest patches further from the hall. The ore and farm sectors have three of their kind.
  - A farm earns steady money and raises the appeal of homes near it.
  - A mine digs ore. A foundry uses 4 a day to make guns and mortars hit 25% harder, and two foundries count. Nothing has to be paid for in ore, and the hive ignores farms.
- **Mining camps** can go in neighbouring sectors, long before outposts open at siege 25: one from siege 8, a second from 14 and a third from 20. Each comes with a road home, and has room for sites, towers, walls and wind turbines, but no homes. Mines do 50% better in ore sectors, and farms in fertile ones. A camp keeps the blight out of its sector, and founding an outpost there later costs less.
- **City services** open as the town grows, from 250 people. A park, fire station or clinic raises the appeal of the homes it reaches, and homes with more appeal pay more. Shops raise it too, and pollution lowers it.
  - Parks also soak up waste, fire stations mend buildings during a siege, and homes lost near a clinic fill up again afterwards.
  - A school makes research 15% cheaper, and a market buys and sells timber and stone.
  - Landmark homes need 50% appeal, and their people pay more. The appeal map shows which homes are short of it.
- **Waste feeds the hive.** Industry and coal make the next siege bigger.
- **Sectors** are claimed with outposts. The hive claims them too, and then attacks from there.

## How the code is laid out

- `src/sim` is the whole game with no drawing in it. It moves in fixed steps from a seed, so a battle ends the same way whether or not anyone is watching, and tests can run it without a browser. Every balance number is in `config.ts`.
- `src/view` draws the simulation and never changes it. `camera.ts` decides the zoom level, `ground.ts` draws the sector map and the horde seen from afar.
- Lighting lives in four files: `sky.ts` turns the time left before a siege into an hour of the day, `lightfield.ts` paints every lamp, fire and gunshot into one top-down picture that all materials read, `post.ts` adds glow and film colour, and `env.ts` holds the values and shader code they share.
- `particles.ts` and `effects.ts` draw fire, smoke, tracers and searchlights. `models.ts` builds every model in code, so there are no asset files.
- `surfaces.ts` paints brick, tile, steel, rock and other surfaces at start-up: bumps, shading and roughness. `env.ts` teaches every lit material to use them, and gives them a sky to reflect. `post.ts` also works out the light in the haze, using the sun's shadow map and the lamp picture.
- `style.ts` holds the art styles (Cinematic, Toy town and Comic, in the menu). Each is a short list of numbers read by the shared shaders, so all styles use the same models.
- `weather.ts` picks clear, mist, rain or storm for each stretch between sieges. Wet surfaces write how mirror-like they are into the picture's alpha, and `post.ts` traces reflections there. Weather is for looks only.
- `src/sim/land.ts` works out what each site can reach, makes sure the home sector has some woods and rock, and lays the ore and fertile ground.
- `src/sim/traffic.ts` works out who is on which road.
- `src/audio` makes every sound and the music with WebAudio, so there are no audio files either.
- `src/ui` is the buttons, panels and touch handling.
- `tests/bot.ts` is a scripted player. `TUNE=7,2 npx vitest run tests/tune.test.ts --disable-console-intercept` plays a whole campaign and prints how it fares.

All creatures share one flow field, so thousands cost little more to steer than one. Close up they are drawn one by one; from far away they are drawn as a single mass from the same positions.

## Known gaps

- Nobody has tuned this against real players yet, only against the scripted one.
- People always use the nearest work and shops, even if those are full.
- The sound was made and measured without anyone hearing it, so expect rough edges.
- The graphics levels (menu, Graphics) have only been checked in a desktop test browser, not timed on a real phone. Auto starts high, lowers the resolution and then the level if frames run slow, and tries again later.
