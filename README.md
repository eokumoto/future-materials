# Which Way Up

3D prints split between their layers. This shows people who print hooks, brackets and handles which way to lay a part on the printer so it holds the most weight. Made for the Future Materials hackathon.

- `app/`: the page. Open `app/index.html`
- `solver/`: works out the stress in each part. From that folder, `node run.js 1.25 results.js` makes a new results file
- `tests/`: browser checks. They need Playwright, and its path in each file has to match your computer

It covers built-in parts only, assumes solid PLA, and hasn't been checked against a real print. The order of the positions is more reliable than the exact weights.

3D drawing uses three.js (MIT license). Made with help from Claude.
