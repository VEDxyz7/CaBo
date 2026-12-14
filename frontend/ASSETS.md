# Assets and attribution

The application builds from its checked-in optimized artwork. Original design collages, AI prompt bundles, screenshots, recordings, obsolete texture versions and unused card sets are not needed at runtime or for a reproducible frontend build. No visual assets were regenerated during cleanup.

## Current delivery

- `public/cinematic/cards/faces-v3/`: all 52 vector card faces and 52 body variants. Montserrat rank outlines, suit marks and composition are authored SVG artwork. The court engravings were generated illustrations embedded directly in those SVGs; removed standalone WebP copies were byte-identical to embedded data.
- `public/cinematic/cards/cabo-back-v2.webp`: preserved final card back. The original generated leather is baked into the delivered artwork; its unused standalone color texture was removed. The separate active height map remains.
- `public/cinematic/environment/`: current generated cloud sky, foreground vegetation and four captured opening frames for desktop/laptop/tablet/mobile. These frames match the authored real-time scene; they are not a sequence of replacement chapter backgrounds.
- `public/cinematic/textures/`: active stone, wood, felt, rock, vegetation, ground and lunar maps, including desktop/mobile fir variants. Most surface/vegetation/sky artwork was created using image-generation tools and optimized locally. Derived normal/height maps are authored material data, not measured PBR scans. Scene geometry remains procedural Three.js code.
- `public/tfhe_bg.wasm` and `public/kms_lib_bg.wasm`: Zama Relayer SDK 0.4.1 execution resources, preserved byte-for-byte with the dependency version/lockfile.

The previous Poly Haven mountain panorama and earlier environment/card deliveries were unused by the finalized runtime and removed. No external 3D model or design-reference collage is loaded by the application. Building the shipped frontend requires neither original generation prompts nor an image service. No source-generation process is claimed to reproduce artistic choices from random generation seeds.

## Lunar texture credit

The active moon albedo/height maps derive from NASA Scientific Visualization Studio’s [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/), visualization by **Ernie Wright**, using **Lunar Reconnaissance Orbiter** camera/laser-altimeter data. Recorded source files are `lroc_color_2k.jpg` and `ldem_3_8bit.jpg`, converted into local optimized WebP textures. See [NASA’s images/media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/). No NASA endorsement is implied.

## Fonts and licenses

Font binaries and their full SIL Open Font License 1.1 notices remain together in `src/app/fonts/`:

- Montserrat — `OFL-montserrat.txt`; copyright 2024 The Montserrat.Git Project Authors. Used by the current interface and rank artwork.
- Instrument Serif — `OFL-instrumentserif.txt`.
- Onest — `OFL-onest.txt`.

Keep these notices when redistributing applicable font files or derived artwork. Dependency licenses remain with the installed packages; lockfiles retain exact package versions. Solidity sources retain their existing SPDX identifiers and the backend package retains its existing license metadata. This document does not assign a new blanket license to project code or third-party material.

## Maintenance

`src/lib/card-art.ts` constructs runtime card paths; source and tests cover all 52 identities. Current environment/material paths are in `src/components/landing/cinematic/world.ts`, the cinematic CSS and home page preloads. Do not delete a mobile or template-generated path merely because its full filename is not a literal string.

Optional poster/recording/visual QA scripts are documented in [README.md](README.md#source-map-and-optional-visual-checks). Capturing posters can overwrite delivered assets; a normal app build never does. Removed local design material was archived outside the repository during cleanup.
