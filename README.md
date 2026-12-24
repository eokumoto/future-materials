# Which Way Up?

A 3D print is a stack of layers, and it splits between them. Which Way Up? shows people who print hooks, brackets and handles which way to lay a part on the printer so it holds the most weight, before they spend the plastic. Made for the Future Materials hackathon.

Try it: https://which-way-up.vercel.app

Pick a part off the wall, choose which way up to print it, and load it until it breaks: weights on a shelf, tools on a peg, a pull on a hook. Or open your own STL file, say if it goes on a wall or a table, and tap where the weight goes: weights on top, or a scale that pulls. Then compare all three ways up, with the grams of plastic and support each one takes.

## Run it

The page is plain HTML, CSS and JavaScript with nothing to install or build:

    cd app
    python3 -m http.server 8123

Then open http://localhost:8123. Your STL file stays in your browser.

## How the numbers are worked out

`app/engine.js` runs in the browser. It cuts the part into about 9,000 small cubes and solves how the whole part bends under a 1 kg load (finite element method, 8-node bricks, conjugate gradients). For each way up it finds how hard the pull tears layers apart and how hard it pulls along them, then scales the weight up until one of them reaches the plastic's limit.

The limits are for Prusament PLA, from its [datasheet](https://www.matterhackers.com/r/xFvGl8): 51 MPa within a layer, 17 MPa between layers.

Check the solver against textbook beams, and print what each built-in part holds:

    node solver/check.js
    node solver/parts.js

Sag comes out within 6.4% of the textbook answer and bending stress within 4.7%.

## Browser checks

They need [Playwright](https://playwright.dev) and the page served as above:

    node tests/every-way.js hook bracket handle rack keys
    node tests/own-file.js
    node tests/turning.js
    node tests/watch-each.js bracket 900x620
    node tests/size.js bracket 390x760

## What it can't tell you

- No real print has been tested against it yet.
- It assumes solid PLA. A part with sparse infill holds less.
- Weights on your own part count as crushing it at 51 MPa. The datasheet has no number for squashing, so that one is a careful guess.
- A weight that leans on a slope pushes on it with only part of its weight. The rest sits on the base, and that part isn't loaded.
- A part on a table is treated as stuck down, so it can't tip over, and thin legs can't buckle.
- Loading stops at 500 kg (1,100 lb). Weights show in lb or kg; everything is worked out in kg.
- The everyday weight is a fifth of the breaking weight, a [common rule for shelves](https://qidi3d.com/blogs/print-lab/3d-printed-shelf-brackets-load-capacity-design), not a tested limit.
- For scale, CNC Kitchen broke a different PLA hook, with 3 walls and 30% infill, at [72 kg lying down and 44 kg standing up](https://www.cnckitchen.com/blog/the-difference-of-pla-and-pla-tested-feat-polymaker).
- It leaves out heat, slow sagging over months, knocks and screws pulling out of the wall.
- The exact weights change a lot with the size of the cubes, most of all at sharp inside corners. On the shelf bracket the best way up came out between 69 and 128 kg, and the weakest between 26 and 45 kg, depending on the cubes. The best way up stayed the best every time. Trust the order and the direction of change more than the number, and stay well under it.

## Changing the size

The built-in parts can be made longer, wider or thicker, and your own part can be scaled from 50% to 200%. The built-in weights for every size were worked out beforehand with the same solver (`sh solver/sizes.sh` writes `app/sizes.js`), so they follow the slider at once. Your own part is solved once, and every other scale follows from it, because the stress for the same load drops with the square of the size.

## Files

- `app/`: the page. `engine.js` solver, `parts.js` built-in parts, `sizes.js` what they hold at every size, `stl.js` file reader, `mesh.js` and `scene.js` 3D view, `app.js` steps
- `solver/`: checks for the solver
- `tests/`: browser checks

## Credits

3D drawing uses [three.js](https://threejs.org) (MIT license). Fonts are Barlow and Big Shoulders Display from Google Fonts (SIL Open Font License). Made with help from Claude, an AI. No AI runs in the app itself.
