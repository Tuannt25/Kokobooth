# Kokobooth — established interface

The existing Christmas photobooth is an app people operate. Its identity stays warm cream, Christmas red and forest green, using the existing Be Vietnam Pro body type, Anybody wordmark, compact 4 px controls, static snow and vintage Christmas illustrations. Keep the camera as the main action and the strip on its green preview mat. No replacement visual identity is introduced by adding frame choices.

## Frame selector

Replace the visible strip heading with three equal compact buttons: **Frame 1**, **Frame 2**, **Frame 3**, beside the existing capture count. Buttons have a 44 px minimum height, use the current control radius and font tokens, and expose selection through `aria-pressed`. Selected buttons use the current red background and cream text; unselected buttons use paper, ink and a fine border. Native keyboard focus remains visible.

Frame 1 retains the current Christmas artwork exactly. Frame 2 follows the latest ivory photo-paper reference: fine paper texture, a faint blush perimeter, and small muted rose/champagne four-point stars in the upper and lower margins. Frame 3 is dark burgundy paper following the supplied red frame. Both paper textures are generated opaque rasters, repeated at natural aspect underneath the photographs. See [asset provenance](docs/frame-assets.md).

The user explicitly chose to retain photo-slot dimensions, then approved trimming the surrounding paper of Frames 2/3 to fit the reference more closely. These two frames use 60-unit side/top margins and a 140-unit footer; row and column gaps remain unchanged. Trimming shifts every photo equally within a smaller canvas, retaining its 920 × 690 size and 1.5× export scale. Frame 1 keeps its original geometry. Captured photo colors, camera crop, mirror and individual PNGs stay independent of frame selection. All three variants work in both ordinary and meme mode. Preview, download and print must reflect the selected frame, with the same four fixed memes across switches.

Frame 2 ornament stays entirely on paper: an SVG mask excludes every photo and meme cell plus 12 SVG units of clearance on all sides. No added words or branding; Frame 3 remains undecorated. Keep the rest of the page and the existing frame mat. Frame selection can change during a session without deleting captures; disable it only while exporting or opening print. Verify desktop and mobile layouts and final PNG/PDF output before calling this control finished.
