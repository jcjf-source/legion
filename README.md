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

- **Power runs along roads.** Each connected stretch of road is one grid. Towers are served first, then buildings.
- **The horde follows roads** because they are the quickest ground. The red line shows its likely route.
- **The hive learns.** The more of a horde your walls stop, the more climbers the next one brings. If walls stop mattering, it slowly forgets.
- **Waste feeds the hive.** Industry and coal make the next siege bigger.
- **Sectors** are claimed with outposts. The hive claims them too, and then attacks from there.

## How the code is laid out

- `src/sim` is the whole game with no drawing in it. It moves in fixed steps from a seed, so a battle ends the same way whether or not anyone is watching, and tests can run it without a browser. Every balance number is in `config.ts`.
- `src/view` draws the simulation and never changes it. `camera.ts` decides the zoom level, `ground.ts` draws the sector map and the horde seen from afar.
- `src/ui` is the buttons, panels and touch handling.
- `tests/bot.ts` is a scripted player. `TUNE=7,2 npx vitest run tests/tune.test.ts --disable-console-intercept` prints how it fares over nine sieges.

All creatures share one flow field, so thousands cost little more to steer than one. Close up they are drawn one by one; from far away they are drawn as a single mass from the same positions.

## Known gaps

- Cars are only decoration. There is no real traffic yet.
- The hive adapts in one way, climbing.
- Money piles up after about the fourth siege.
- The horde cannot be beaten for good. You hold out as long as you can.
