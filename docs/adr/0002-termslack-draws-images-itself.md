# termslack draws images itself

The image viewer's pictures are drawn by termslack: it writes kitty graphics and iTerm2 inline images itself, and draws half-block pictures from images it decodes with jimp. It finds out what the terminal supports through its own startup probe (the kitty graphics query, the cell size, iTerm2's cell size report and the terminal's name), the only thing that asks the terminal questions. We set out to use ink-picture; the prototype in November 2026 ruled it out:
- Its terminal query never works under Bun. It decodes only Buffers, and Bun's stdin hands over Uint8Arrays, so it falls back to 6×12 px cells and pushes the undecoded answers back into stdin as typed text.
- Its iTerm2 images draw only inside its provider, which always queries the terminal on mount, and they are written after Ink's synchronized frame, so they flicker in iTerm2.
- Its signal handlers call `process.exit()`, cutting termslack's clean quit short.
- It pulls in `sixel`, which crashes the single-file binary at startup.
- Its half-blocks ignore the cell shape.

## Considered Options

- **ink-picture with its provider:** least code, but it brings every problem above.
- **ink-picture without its provider:** draws no iTerm2 images at all.
- **A patched ink-picture:** a patch to carry across upgrades, and its iTerm2 redraw would still land outside Ink's frame unless that were patched too.

## Consequences

- **Every frame wipes the picture.** Ink rewrites every line of every changed frame inside one synchronized update. termslack wraps the stdout it gives Ink and redraws the current picture just before each update ends, so it is never seen erased.
- **The terminal scales the picture.** Kitty images are placed by cells, and iTerm2 images are sized in cells.
- **The picture is registered from a layout effect.** Passive effects clean up only after Ink has written the frame that closes or swaps the viewer, and that frame would redraw the old picture.
- **Reading stdin before Ink starts needs care under Bun.** Anything that does must decode Uint8Array chunks and must leave the stream unpaused. A stream paused after `'data'` reading never fires `'readable'` for Ink again, and no key reaches the app.
- **The cell size can be wrong.** Some terminals answer it wrongly: Solo reports 8×16 px for cells that are about 8×21. A setting overrides the answer, and only half-blocks depend on it for their shape.
- **No sixel, and nothing for free.** Terminals that ink-picture might learn to support aren't picked up; termslack's probe has to learn them.
