# Aerie (MiniGTA)

An open-world action game that runs in the browser. Fly, swing, drive, dive and launch to orbit over a condensed, living New York, or take on the crime syndicate that runs its docks.

Built with three.js, WebGL 2 and Web Audio in plain JavaScript modules. There is nothing to compile.

![Kestrel flying over the harbor at night](docs/screenshots/night.jpg)

| Police chase | Villains | Orbital strike |
| --- | --- | --- |
| ![A red supercar chased by police](docs/screenshots/chase.jpg) | ![Rook landing in a cloud of rubble](docs/screenshots/rook.jpg) | ![The Daybreak weapon hitting a street](docs/screenshots/daybreak.jpg) |
| **Submarines** | **Rockets** | **Orbit** |
| ![A torpedo hit under water](docs/screenshots/torpedo.jpg) | ![A rocket leaving the launch barge](docs/screenshots/launch.jpg) | ![Kestrel floating above the planet](docs/screenshots/orbit.jpg) |

## What is in it

- **Two heroes.** Kestrel flies a winged frame. Halyard runs, climbs and swings on cables. Switch between them at any moment. There are ten suits.
- **A big city.** Manhattan, Brooklyn, Queens and the New Jersey side, about 13 by 12 km, with traffic, crowds, weather, and day and night.
- **A collection of nine machines.** A supercar, an armoured carrier, a motorcycle, two jets, two rockets and two submarines. You can also take cars off the street.
- **Seven weapons for each hero,** including a gravity well and an orbital strike.
- **Trouble.** A five-star wanted level, a syndicate that holds six corners of the city, and villains in the air, on the street and under water.
- **A story.** "The Crane Job" has nine optional chapters, one big choice and two endings. There are also five missions and 24 hidden weathervanes.
- **Any device.** Keyboard and mouse, touch, or gamepad.

People on the street can be hurt, without blood. Settings has a switch that turns this off, and another that turns off the police.

## Run it

You need [Node.js](https://nodejs.org) or Python, only to serve the files, and a browser with WebGL 2 (current Chrome, Edge, Firefox or Safari).

```bash
git clone https://github.com/shreyanshnshukla/MiniGTA.git
cd MiniGTA
npm start            # then open http://localhost:8080
# or: python -m http.server 8080
```

Opening `index.html` by double-clicking does not work, because browsers block modules on `file://`.

## Put it online

Any static host works, with no build command. For GitHub Pages, open **Settings > Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`. All paths are relative, so a sub-folder is fine.

## Controls

On a phone, the left thumb moves, the right thumb looks, and the buttons sit under the right thumb. The full list is in the game under **Pause > Controls**.

| Action | Keys |
| --- | --- |
| Move, look | W A S D, mouse |
| Take off, climb, jump | Space |
| Descend, land, dive | Ctrl or X |
| Boost, sprint, swing (Halyard, in the air) | Shift |
| Fire | Left mouse or R |
| Seekers, or zip to a point (Halyard) | Right mouse or Q |
| Pick a weapon | 1 to 7, or the wheel |
| Strike, ground slam, dodge | V, G, T |
| Slow time | hold Z |
| Switch hero | Tab |
| Get in, get out, interact | E |
| Collection | B |
| Camera, map, photo mode | C, M, P |
| Pause | Esc |

## Project structure

| Folder | What it does |
| --- | --- |
| `src/main.js` | Boot, state machine (menu, cinematic, play, garage), main loop |
| `src/core` | Map layout, quality levels, input, save, event bus |
| `src/render` | Atmosphere shader, city light map, sky, clouds and orbit view, HDR post effects |
| `src/world` | City generator, building shader, landmarks, ground, sea, launch barge, props, collision |
| `src/sim` | Traffic, cars, jets, submarines, rockets, pedestrians, boats, helicopters, gulls |
| `src/actors` | Heroes, suits, motion capture, humans, player physics, camera |
| `src/combat` | Weapons, destruction, drones, fire, dust, glass, debris |
| `src/game` | Collection, driving, police and syndicate, villains, story, missions, hangar, weather |
| `src/audio` | Synthesised effects, adaptive music, voices |
| `src/ui` | HUD, menus, touch controls, styles |
| `assets` | Models, textures and motion data |
| `tools` | Automatic tests and screenshot helpers |
| `pipeline` | The programs that made the assets and the trailers (not needed to play) |
| `vendor` | three.js r180, Saira typeface |

Systems talk through a small event bus in `src/core/util.js`, so one can be replaced without touching the others.

## How the main parts work

- **City light map.** One texture holds, for each spot on the map, the height below which it is in building shadow. It is updated a few rows per frame, so the whole city gets long moving shadows for one texture read per pixel.
- **Buildings.** Windows, brick, shopfronts and lit rooms are computed per pixel in a shader. There are no facade textures.
- **Traffic.** Cars near the player follow lanes with an intelligent-driver model. Thousands more in the distance are animated on the graphics card.
- **People.** Real body shapes moved by motion capture, walking on a graph of the sidewalks.
- **Driving.** `src/game/drive.js` is one driving model shared by the player, the police and the syndicate. `src/game/motorpool.js` holds the nine machines and the physics of the jets, submarines and rockets.
- **Trouble.** `src/game/law.js` runs the wanted level, police cars, the helicopter and the syndicate's corners. `src/game/foes.js` is everyone who carries a rifle. `src/game/villains.js` holds the four villains.
- **Story.** `src/game/story.js` writes each chapter as a list of small steps.
- **Impacts.** Fire and dust are played from a simulated 3D blast and lit by the sun. Windows burst, walls throw rubble, and a hard landing breaks the road.
- **Sea and orbit.** `src/world/sea.js` builds the seabed from the distance to every shore. Orbit is drawn in the sky shader.

## Test

```bash
npm install
npx playwright install chromium
npm test
```

This opens the real page in a headless browser and plays it with real key presses. It runs 55 checks: flying, landing, weapons, traffic, red lights, driving, police, syndicate corners, jet, submarine, rocket, workshop, a mission, the first story chapter, saving and more. Set `CHROME` to a browser path to use your own Chrome.

## Known limitations

- It has been measured on a software renderer, not on real phones or graphics cards. Resolution adapts by itself. If a device struggles, choose Low in Settings.
- Landmarks are simplified, and New York is condensed.
- Props, vehicles and windows break. Buildings do not collapse.
- The only room you can walk into is the hangar. Shop rooms are pictures with depth.
- Everyday traffic queues and turns but does not overtake.
- Voices use the browser's own speech. Some browsers have none, so captions always show.
- Saves live in the browser you play in.

## Coming soon

These are listed in the game and not built yet: a partner who fights beside you, shops you can walk into, a rideable subway, ferries and tugs you can steer, buildings that come down, two-player co-op, the rest of the map, a third hero, and winter.

## Credits

See [CREDITS.md](CREDITS.md) for the libraries, body shapes and motion data used.

All characters, names, vehicles, brands and music are original to this game. It is not connected to or endorsed by Rockstar Games or Take-Two Interactive.

Made by [Shreyansh Nandan Shukla](https://github.com/shreyanshnshukla).
