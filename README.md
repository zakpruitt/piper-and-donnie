# Piper & Donovan

Wedding invitation and RSVP page: a walk down the street to SqWires, through the doors, and up the hall.
Live at https://zakpruitt.github.io/piper-and-donovan/

Plain HTML, CSS and WebGL2, no libraries. The page is packed from `src/` into `index.html`; push to `main` and GitHub Pages serves it.

## Change the details

Everything is in [`js/config.js`](js/config.js): wedding date, RSVP deadline, password, largest party size, and where RSVPs go.

## Change the page

Edit the files in `src/`, then pack them into `index.html`:

```sh
python tools/build.py
```

It is one file on purpose. Browsers keep every file for ten minutes, each on its own clock, so while the code was in several a phone that had been here before an update could mix old ones with new ones and never finish loading.

## Collect the RSVPs

Until `endpoint` is set the form is in preview mode and **saves nothing**.
[`google-apps-script.gs`](google-apps-script.gs) turns a Google Sheet into the inbox; the four setup steps are at the top of that file.
Keep its `PASSCODE` the same as the one in `js/config.js`.

The password only keeps strangers from filling in the form. The page and its photos are public.

## How it fits together

| File | What it does |
| --- | --- |
| `src/index.html`, `src/style.css` | the page itself |
| `src/main.js` | page flow: loading, walk controls, password, scrolling, sparkler |
| `src/journey.js` | the choreography: camera, spear, lights, lettering |
| `src/world.js`, `src/loader.js`, `src/shaders.js`, `src/gl.js` | loads and draws the street and the hall |
| `src/rsvp.js` | the form |
| `assets/world/` | the finished models, baked light and photos the page loads |
| `assets/still-*.webp` | shown instead on devices without WebGL2 |

Run it locally with `python -m http.server` and open http://localhost:8000.

## Rebuild the world

Only needed to change the building or the photos. Uses Python (numpy, scipy, opencv, pillow) and Blender 5.

```sh
python tools/trace.py tex && python tools/textures.py tex      # sign, spear outline, brick, asphalt…
blender -b --factory-startup -P tools/world.py -- ext bake tex bake lamps 900
blender -b --factory-startup -P tools/world.py -- ext bake tex bake base 700
blender -b --factory-startup -P tools/world.py -- int bake tex bake lamps 1600
blender -b --factory-startup -P tools/world.py -- int bake tex bake base 1000
python tools/pack.py bake ext assets/world && python tools/pack.py bake int assets/world
python tools/encode.py tex assets/world
python tools/spear.py tex/spear.json assets/world
python tools/photos.py assets/world && python tools/prints.py assets/world
python tools/build.py
```
