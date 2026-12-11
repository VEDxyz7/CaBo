# Refinement assets — built-in image generation

Original PNGs remain in `/Users/vedparikh/.codex/generated_images/01a2626e-5b5a-7063-8921-609b95a54d9a/`. Selected delivery files are copied/optimized into this project. No generated raster is described as a 3D model.

## landscapeV2

Use case: photorealistic-natural. Asset type: high resolution distant landscape matte plate for a real-time 3D medieval mountain environment, not a whole website background. Primary request: a single continuous wide photograph of the Scottish alpine highlands at the final blue-green hour before dusk. Deep forested slopes descend into a broad mist-filled valley; distant layered craggy mountains have credible geological erosion and tiny detailed pine forests. Muted overcast warm ivory sky occupies the upper 52 percent, almost no orange. Natural photographic detail, atmospheric perspective, subtle grain, deep near-black forest green, slate gray, muted warm ivory. Composition: distant panoramic view, no large close-up mountains, no central subject, no architecture, no people, no words, no borders, no collage. Camera at ridge height, 50 mm lens. Maximum available resolution, wide landscape 3:2 or wider. Avoid blurry painterly mountains, angular low-poly peaks, oversaturation, moon, dramatic sunbeams, oversharpening.

## firV2

Use case: photorealistic-natural. Asset type: individual conifer foliage branch cutout texture for alpha-tested real-time 3D vegetation. A single detailed mature European silver-fir branch with smaller asymmetric twigs spreading naturally left and right. True fine dark emerald needles, subtle pale needle undersides, rough thin brown stems. Entire branch visible, organically irregular edges and gaps. Photorealistic botanical specimen, diffuse neutral overcast illumination with no cast shadow. Straight-on orthographic camera; stem base at bottom center and irregular fan of needles spreading upward/outward. Isolate on a genuinely transparent background. No pot, no ground, no lettering, no border, no collage, no black or white background, no halo, no stylization. Fine twig detail must remain legible at 512px. Square high resolution.

## walnutV2

Use case: product-mockup. Asset type: seamless physically based walnut albedo texture. A single flat perpendicular macro photograph of antique dark European walnut, fine narrow vertical grain, irregular warm brown and charcoal pores, restrained natural scratches, hand-rubbed aged oil finish. Uniform diffuse neutral illumination, no baked shadows or highlights, no perspective, no planks, no seams, no frames, no objects, no text, no logos, no collage. Edge-to-edge material only, seamless tiling. Rich detail at high resolution, plausible fine grain rather than thick stripes. This will be a material map for real-time 3D luxury library furniture, not a rendered room.

## feltV2

Use case: product-mockup. Asset type: seamless macro material albedo texture for real-time 3D and lightweight game UI. A single flat perpendicular photograph of dense emerald-green wool card-table baize, extremely fine short interlocking matte fibers, luxurious deep forest green, subtle organic fiber variation, almost uniform value. Natural thread-level detail, not grain noise. Even diffuse white illumination, no highlights or shadows, no vignette, no perspective, no seams, no folds, no cards, no table, no text or borders. Edge to edge material sample, seamless tiling. A real physical felt material, not a synthetic CGI surface. High resolution square. Muted dark emerald #164332, no cyan, no saturated neon.

Delivery conversion and authored shared card artwork: `scripts/build-refined-assets.mjs`. Landscape is fixed distant scenery; alpha fir branches are mapped onto branched 3D tree prototypes; walnut and felt are surface maps. All geometry remains real time. Normal/roughness data are derived material data, not independently measured PBR scans. The 52 precise card faces are authored SVGs; the shared back combines the previously generated leather with original crisp vector ornament.

## schistV2

Use case: product-mockup. Asset type: tileable real-time 3D terrain albedo material. A perpendicular geological texture photograph of weathered Scottish gray-green schist, irregular fine fractured strata, subtle iron discoloration, sparse dark moss in cracks, natural neutral gray olive stone. The scale is a two-meter square exposed mountain rock face. Flat even overcast light, no baked directional shadows or specular highlights. No masonry, no repeated bricks, no stones arranged in rows, no ground horizon, no objects, no text, no frame. Seamless edge-to-edge material map, fine photorealistic mineral detail. Dark muted slate green charcoal, no bright white veins, no stylized noise, no collage.

## Selected panorama and rejected plate

The generated 1536px highland plate is retained as an environmental reference; its flat projection and resolution did not survive the camera's wide approach. It is not the final sky. The final continuous 360° sky uses a compressed, color-graded panorama from [Fouriesburg Mountain Cloudy](https://polyhaven.com/a/fouriesburg_mountain_cloudy), photography Dimitrios Savva, processing Jarod Guest, [CC0](https://polyhaven.com/license). Source download: `https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/fouriesburg_mountain_cloudy.jpg`. Original 8192×4096; local delivery 6144×3072 desktop / 3072×1536 mobile. It is distant scenery, never a scene swap. The Alps Field candidate was inspected and rejected because its sunny sky and visible roads did not fit the setting. No third-party model was imported.

## Original output inventory

| Prompt | Original PNG filename | Delivery / decision |
| --- | --- | --- |
| landscapeV2 | `exec-a367bc93-5096-471c-8a86-4c2597991530.png` | 1536×1024; reference only, rejected as runtime scenery |
| firV2 | `exec-d6d90163-ed27-49e8-bd43-d5e557835732.png` | 1254×1254 with alpha →768×768 WebP cutout |
| walnutV2 | `exec-99081cd6-5766-49da-a840-7bf7b55b1222.png` | 1024×1024 WebP albedo; derived 512×512 normal |
| feltV2 | `exec-6394287b-404a-4cb6-aad6-ca85946734d5.png` | 1024×1024 WebP albedo; derived 512×512 normal |
| schistV2 | `exec-df5f050d-d936-46a1-8926-91b81e4fe582.png` | 1024×1024 WebP albedo; derived 512×512 normal |

The stone albedo and leather source were generated in the earlier cinematic implementation and retained. Four derived normal maps are delivered as quality-95 WebP in linear texture color space; original PNG derivations remain available but are not requested at runtime. The generated highland reference and rejected source candidates are not loaded by the application. Card faces are precise original vectors, not generated raster ranks.

To rebuild the selected textures and vectors, use `CABO_GENERATED_DIR=/path/to/the/original/png/folder node scripts/build-refined-assets.mjs`. Set `CABO_PANORAMA_SOURCE=/path/to/fouriesburg_mountain_cloudy.jpg` as well to recreate both panorama deliveries. The original source path defaults to the actual generation directory above; runtime needs only the checked-in public delivery assets. No paid API key or package installation is required.
