#!/bin/sh
# Works out every built-in part at every size and writes app/sizes.js. Takes about 10 minutes. Run it again after changing a part or the solver.
cd "$(dirname "$0")/.." && for p in hook bracket handle rack; do for a in 0 1 2 3 4; do for b in 0 1 2 3 4; do echo "$p $a $b"; done; done; done | xargs -P 3 -L1 node solver/sizes.js 2>/dev/null | node solver/sizes-file.js > app/sizes.js
