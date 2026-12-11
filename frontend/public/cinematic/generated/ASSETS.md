# Original CABO cinematic assets

Generated with the built-in `image_gen__imagegen` tool, 2026-12-11. No API/CLI fallback, sourced photographs or external models. Originals retained in the tool's generated_images directory; selected optimized workspace assets are local and self-contained.

- `../environment/alpine-dusk.webp`: 1536×1024, individual generated distant landscape; mobile variant 768px. Used only as distant scenery behind physical mountain meshes, cliff and tower. Not a tower image or chapter background sequence.
- `../textures/emerald-leather.webp`: individual 1024px material texture, downsampled from the generated 1254px original. Physical cards use this with a separately authored gold border and CABO monogram.
- `../textures/leather-height.png`: 512px grayscale height derived from that material, used as linear bump data, not a normal map.

Final prompts:

## Distant landscape

Use case: stylized-concept. Asset type: individual environmental matte painting for the distant sky of an original realtime 3D fantasy world called The Emerald Chamber. Create one wide cinematic photographic landscape: layered jagged alpine mountains, distant spruce forests, low pearly mist in valleys, a pale warm dusk horizon under overcast deep desaturated green-grey clouds. No architecture, no tower, no objects or people, no cards, no symbols, no text, no collage, no border. Restrained dark academia fantasy realism, weathered natural detail, subtle warm ivory sunset at horizon. Wide 3:2 composition with upper two thirds mostly richly textured but quiet cloud sky, lower third mountains with depth. This is a distant environment plate behind real 3D terrain and a real 3D tower, not a website design. High resolution, realistic atmospheric detail, no neon, no excessive bloom, no crushed blacks.

## Card leather

Use case: product-mockup. Asset type: seamless PBR base color texture for emerald leather card backs in a realtime 3D scene. One perfectly flat front-on square texture of very dark forest green finely pebbled leather, refined natural grain and restrained embossed flowing botanical guilloche tooling. Consistent near-black emerald color, tonal pattern only, subtle irregular micro grain. Even diffuse neutral lighting with no baked shadows, no perspective, no shiny hotspot. Edge-to-edge seamless material texture, NO cards, NO border, NO monogram, NO letters, NO gold ornament, NO collage. Detailed photorealistic luxury bookbinding leather. Physical borders and CABO monogram will be added as separate crisp geometry and artwork. High resolution individual material.

All other geometry and material maps are original procedural work. The twelve supplied collages and their small extracted reference frames are not shipped as textures. No generated raster is described as a 3D model.

## Weathered stone

`../textures/weathered-limestone.webp`: individual generated 1024px color material; `../textures/limestone-height.webp`: 512px derived grayscale bump data. Runtime planar UVs use a consistent 3.2m tile.

Use case: photorealistic-natural. Asset type: single seamless physically based diffuse masonry texture for a realtime 3D medieval mountain tower. Front-on orthographic photograph of aged dark grey limestone ashlar blocks, irregular courses of hand-cut rectangular stones, extremely fine shallow mortar joints, richly detailed weathering, chipped edges, pores and restrained traces of moss in crevices. Restrained desaturated charcoal grey with subtle cool green undertones, no tan beige castle toy look. Even overcast diffuse illumination, no baked directional shadows or highlights. Fill the entire square edge to edge with masonry at consistent scale, seamless tile, no architectural silhouette, no windows, no props, no text, no collage or framing. High resolution, realistic tactile surface, individual material map.
