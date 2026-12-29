# Calls in the kit-move suite

Calls moves onto Newbound's shared UI kit in wave 2. Newbound's kit-move
suite (`tools/kitmove/` in mraiser/newbound) proves that the move loses
nothing. Newbound's repo never names this library, so the app's part of the
suite lives here:

- `kitmove.json`: the app's config. It names the root control and the two
  controls the page brings to other pages (`calls.ring`, the ring banner on
  every page with ⌂, and `calls.tile`, the Peers dashboard tile), the docs,
  the library and its Rust crate, and the commands the contract step may call.
- `calls.mjs`: the browser tasks. They click through the real page in
  headless Chrome, on disposable sandboxes, two of them paired as peers.
- `ledgers/`: what the page does today, taken from `origin/main` before any
  work on the move.
  - `calls.json`: features, code review, contracts.
  - `calls.scan.json`: the code scan.
  - `calls.md`: the readable view.
  - `calls.baseline.json`: calls and screens.

The suite's Chrome has no camera or microphone. The tasks that place a call
give the page a made-up one (a tone and a drawn picture) before it loads, so
setting up, ringing, answering, declining and hanging up all run. Whether sound
and picture really cross between two browsers is proven by this repo's own
end-to-end suites (`tests/e2e/`, with Chrome's fake devices), not here.

## Run it

From a Newbound checkout with a release build:

1. Build this crate with the same flowlang as the host (`calls/` pins
   0.3.55, the same as core):

   ```bash
   cargo build --release --features=serde_support
   ```

2. Run the suite:

   ```bash
   KITMOVE_APP_DIRS=<this folder> python3 tools/kitmove/kitmove.py run calls
   KITMOVE_APP_DIRS=<this folder> python3 tools/kitmove/kitmove.py check calls --before origin/master
   ```

`check` compares the app's `origin/main` (before) with this checkout (after).
Use `--app-before` and `--app-after` to pick other refs or folders.
