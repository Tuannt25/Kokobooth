# Frame background assets

## Burgundy paper (Frame 3)

Generated with the built-in `image_gen` tool on 2026-12-11. The attached red strip is a **style reference** only; its pixels, black photo openings, and gray exterior are not copied into the new asset.

The selected asset is a flat opaque scan-style texture: dark burgundy / oxblood paper, fine horizontal fibers and restrained worn mottling. It contains no text, objects, photo openings, borders, or people. Both the native PNG and the optimized WebP were visually inspected.

### Files and lineage

| Stage | Path | Dimensions | Format | Bytes | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| User style reference | `C:/Users/Admin/AppData/Local/Temp/codex-clipboard-af1ce4ce-e7a0-4c5f-9c6c-00e061aa27ff.png` | 1152 × 2048 | PNG | 466249 | `1f1ad36a698316a7315fd70390c4ad4aaa1ae046410b41ffe71dd038145f7496` |
| Native generated master | `C:/Users/Admin/.codex/generated_images/01a26348-575f-79f1-9d65-a9168139e22b/exec-e955c7b6-989f-454d-8a15-2462ed3ccfe7.png` | 1254 × 1254 | PNG | 2612782 | `604e4d824fc51885c58482d02e6702cea8920e1179de59c735762f19ce20bb4a` |
| Project asset | `public/frames/burgundy-paper.webp` | 1024 × 1024 | WebP | 199160 | `3b0cf24ed861aed59ca67db86b941569dfa634257636522cbdf85d500b97956c` |
| Embedded source module | `src/generated/frame-texture.ts` | — | TypeScript | 265777 | `1cc3a1feb867844bee4513d9791855da070b89e684b0d6b48463625260219bca` |

The native master remains at its original generated-images path. The user reference remains unchanged. Sharp resized only the **new generated master** to 1024 × 1024 without enlargement, converted to sRGB, and encoded WebP at quality 90, effort 6, with smart subsampling. Final size: about 194.5 KiB.

### Integration

`src/generated/frame-texture.ts` exports `BURGUNDY_TEXTURE_DATA_URL`, an exact base64 representation of `public/frames/burgundy-paper.webp`. Use this same source in the SVG used for both preview and export. This keeps Canvas exports self-contained and prevents an external image fetch or image taint from this texture.

The square can be repeated in an SVG `pattern` as the paper background beneath the photo slots. Keep the texture off the photographs themselves. A single whole-strip image with `preserveAspectRatio="none"` would stretch the fibers; use a repeating pattern or a proportional fill instead. Frame geometry, photo count, and meme selection are owned by the frame renderers, not by this asset.

### Generation prompt

```text
Use case: photorealistic-natural
Asset type: square texture plate for the background paper of a vintage photobooth strip.
Primary request: Create a flat, edge-to-edge, opaque square scan of richly dark burgundy-red photographic paper, inspired by old wine-red paper with subtle horizontal fibers and faint irregular wood-like grain. The reference style has deep oxblood red, restrained dull crimson mottling, tiny fine paper pores, and occasional soft worn darker patches.
Composition/framing: Entire square is only the same paper material; orthographic flatbed scan, no perspective, no object edges. Fine natural texture at all edges. 1024 x 1024 pixels if possible.
Lighting/mood: Even diffuse illumination, low sheen, tactile matte surface. Keep the overall exposure quite dark; medium-small subtle variations rather than dramatic gradients or heavy black spots.
Color palette: deep burgundy, oxblood, dark wine red, muted warm crimson. Approximate median color #6b2427, with small variations from #4b1c21 to #873338.
Materials/textures: fine old photographic-card stock with soft horizontally oriented fibers, scattered tiny pores and very faint distressed marks. Elegant and understated, close-up realistic surface scan.
Text: none.
Constraints: This is a clean background asset, not a finished frame. No photographs, no photo holes, no cutouts, no black rectangles, no gray exterior, no border, no frame outline, no objects, no people, no lettering, no logo, no watermark. Do not add strong scratches, creases, rips, seams, decorative artwork, or glitter. Fully opaque.
```

## Ivory paper (Frame 2)

Generated with the built-in `image_gen` tool on 2026-12-11 for the replacement Frame 2 reference. The user's attached ivory strip is a **style reference** only. Its photo slots, pale blush outline, and exterior background were not extracted or copied.

The selected asset is clean, near-neutral ivory photographic paper with microscopic fibers and very faint warm-gray stipple. It contains no border, ornaments, holes, text, shadows, or people. Both the native PNG and optimized WebP were visually inspected.

### Files and lineage

| Stage | Path | Dimensions | Format | Bytes | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| User style reference | `C:/Users/Admin/AppData/Local/Temp/codex-clipboard-f769c75a-25d3-4c9d-b78d-f3f9c745ce1a.png` | 249 × 503 | PNG | 31925 | `60cc9feda3e8a7c499dcccc6077030c2fb1696d36a10d83eff3d2e60231531e9` |
| Native generated master | `C:/Users/Admin/.codex/generated_images/01a26348-575f-79f1-9d65-a9168139e22b/exec-83b00592-cd48-4c97-9997-e9036170579a.png` | 1254 × 1254 | PNG | 1989832 | `762a085c6c017d741f49b01c61bc999e9e65e4b43ce89da4f57827bfcf2ab8c9` |
| Project asset | `public/frames/ivory-paper.webp` | 1024 × 1024 | WebP | 35994 | `dd03e1b4b426f84705ea93c238749ada7a4b7b315f007f58b4cb3f944776d556` |
| Embedded source module | `src/generated/ivory-frame-texture.ts` | — | TypeScript | 48215 | `9aa27a92b5aca86f1ffb64eeeabe916b07384cb38aecb5d5f6bff98068eb4af7` |

Sharp resized only the new native master to 1024 × 1024 without enlargement, removed alpha, converted to sRGB, and encoded WebP at quality 90, effort 6, with smart subsampling. Final size is about 35.2 KiB. Decoded channel means are R 244.61, G 241.38, B 233.84 (approximately `#f5f1ea`), with channel standard deviations of only 1.30–1.52, keeping texture very low contrast.

The original reference and native generated master remain unchanged at the paths above.

### Integration

`src/generated/ivory-frame-texture.ts` exports `IVORY_TEXTURE_DATA_URL`. Its decoded bytes were verified to match `public/frames/ivory-paper.webp` exactly. Reuse it in the SVG renderer for both preview and final PNG; apply it only to the paper margin layer beneath the photos. A repeating proportional SVG pattern keeps fibers at a consistent scale. The subtle blush outline and any tiny stars are separate geometry in the renderer, not part of this asset.

### Generation prompt

```text
Use case: photorealistic-natural
Asset type: square opaque background texture plate for neutral ivory photobooth photo paper.
Primary request: A perfectly flat edge-to-edge scan of subtly textured warm-white / ivory photographic paper. The paper must be very light and neutral, with only microscopic tiny fibers and a faint softly irregular warm-gray fine stipple. It should resemble clean matte photopaper from a fresh photo strip rather than antique parchment.
Composition/framing: Entire square is only one continuous paper material, orthographic flatbed scan, no perspective, no object edges, no visible sheet border. 1024 x 1024 pixels if possible.
Lighting: Uniform diffuse flat illumination. No spotlight, no vignette, no shadows, no strong light gradient. No folds, no creases, no aging stains.
Color palette: near-neutral warm white, approximate median #f4f2ec with minute variations around #eeede7 to #faf9f5. Restrained warmth, absolutely no yellow parchment or brown tint.
Material: Smooth fine matte photographic cardstock with tiny low-contrast pores. Texture stays delicate and barely noticeable from a distance.
Text: none.
Constraints: This is only a clean texture, not a finished frame. No photographs, photo holes, black rectangles, pink lines, stars, decorations, borders, outlines, exterior background, shadows, objects, people, text, logo, or watermark. Fully opaque.
```
