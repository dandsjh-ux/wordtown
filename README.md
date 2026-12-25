# 🐰 Word Chase

A cute multiplayer 3D tag game built with **three.js** where players run around a cartoon neighbourhood collecting words that fit a category (Year 5/6 vocabulary), while dodging the tagger.

![style](https://img.shields.io/badge/three.js-r186-blue) ![node](https://img.shields.io/badge/node-%E2%89%A518-green)

## Gameplay

- **Lobby:** enter your name, pick a colour and a character (bear, bunny, cat, pup, chick), then join any active game from the list (or join mid-game if the host allows it) or host your own. Minimum **2 players**.
- **Words:** each round has a category (e.g. *Action Verbs*, *Sports*, *Feelings*, *Space*, *Maths Words*, 16 built-in categories plus up to 10 of the host's own). Words are spread evenly across the whole map using stratified sampling, so there are no empty areas, and they include distractors from other categories.
  - Correct word: **+points**; distractor: **−points**. Every third correct word in a row earns a streak bonus. Collected words respawn in the same area.
- **Tagger:** one player is the tagger (red party hat + ring) and runs faster, with a short **pounce** burst. The tagger earns reduced points for words, so chasing pays better. Tagging a runner gives the tagger points; the runner loses points and respawns a fair distance away with brief immunity. **The tagger switches every round**, so everyone gets a turn.
- **Runners** can **dash** (with a cooldown) and **hide inside houses** (the tagger can't see them indoors) until their hiding time runs out; it refills outside. The screen edge glows red as the tagger closes in. Also, every *N* seconds (default 12, adjustable) the tagger gets a **reveal pulse**: arrows point at every runner, with light beams and minimap pings.
- **Power-ups** (distributed evenly, with equal numbers of each type): ⚡ speed boost, 🛡️ shield (blocks one tag), ✨ blink (teleport forward: 12 units for runners, 6 for the tagger, adjustable).
- End-of-round results show which words each player collected (correct vs. distractor) plus examples of words that fit the category, which is handy for discussing afterwards.

### Controls

| Action | Keyboard / mouse | Touch |
| --- | --- | --- |
| Move | `WASD` / arrow keys | joystick |
| Dash (runners) / pounce (tagger) | `Shift` / `Space` | 💨 button |
| Blink | `F` | ✨ button |
| Orbit camera | drag with left or right mouse button, `Q` / `E` | drag the right side of the screen |
| Zoom | mouse wheel, `Z` / `X` (or `+` / `−`) | pinch |
| Tilt camera | drag up/down, `T` / `G` | drag up/down |
| Camera presets (close-up / normal / far / top-down) | `C` | 👁️ button |
| Camera behind you | `V` | 🎯 button |
| Show/hide key help | `H` | |

On-screen camera buttons (⟲ ⟳ ＋ － ⤒ ⤓ 👁️ 🎯) also work with the mouse.

## Setting up a game

- **⭐ Use recommended settings** sets the map size, round length and chase rules to suit the number of players in the room. Categories are left alone.
- **Categories:** tap any built-in category to switch it on or off. Each round uses one of the categories that are on.
- **Your own categories (up to 10):** give each a name and at least 5 words. Optionally add decoy words that don't fit; with 5 or more, only those are used as decoys for that category, otherwise decoys come from other categories. They are remembered in the host's browser.
- **Fine-tune the rules** holds everything else: rounds, word density, speeds, cooldowns, hiding time, reveal pulse, power-ups, teleport distances and points.

## Graphics

All textures are generated in code, so there are no image downloads. The ⚙️ button switches between auto, high, medium and low. Auto lowers resolution and then decoration if the frame rate drops. The 🌫️ button toggles the miniature-style blur.

## Run locally

```bash
npm install
npm start          # http://localhost:3000
npm test           # rule tests, then an end-to-end test with 2 simulated players
npm run balance    # bots play the real rules and report how tagger and runner scores compare
```

## Deploy to Render

1. Push this repo to GitHub.
2. In Render choose **New → Blueprint** and select the repo (it uses `render.yaml`), **or** create a **Web Service** manually:
   - Runtime: **Node**
   - Build command: `npm install`
   - Start command: `npm start`
   - Health check path: `/healthz`
3. Render provides `PORT` automatically; WebSockets work out of the box.

> Free Render instances sleep when idle, so the first visit after a while may take ~30s to wake up. All game state lives in memory, so restarting the service ends any running games.

## Project layout

```
server/index.js    Express static server + Socket.IO lobby/rooms
server/game.js     Authoritative game logic (rounds, words, power-ups, tagging, pulses)
server/words.js    Year 5/6 vocabulary categories (no word appears in two categories)
shared/map.js      Deterministic neighbourhood generator + collision (used by server AND client)
shared/settings.js Host settings schema/validation + shared physics constants
public/            three.js client (world, characters, items, effects, HUD, input)
test/rules.js      Game rule tests
test/smoke.js      Automated multiplayer smoke test
test/balance.js    Bot matches for balancing tagger vs runner
```
