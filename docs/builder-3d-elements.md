# Builder — 3D Elements

## Catalog
Creative > 3D Elements: Interactive Globe, Dotted Globe, Network Globe, World Map,
Particle Sphere, Galaxy, Fluid Sphere, Torus, Floating Cube. All use native insert
cards and portable Code Components; editing existing customized components does not
overwrite their source.

## Interaction and rendering
The first version uses a shared mathematical 3D projection renderer authored as one
template, compiled into standalone TSX for each preset. Canvas 2D is used deliberately
to avoid external runtime dependencies and WebGL context limits in Builder's isolated
Canvas and Preview. This is not a WebGL mesh or GLTF viewer. The World Map uses a
flat equirectangular projection. Geographic boundaries are Natural Earth low-resolution
1:110m data from world-atlas 2.0.2 (see builder/geo-data/LICENSE); they are illustrative,
not suitable for surveying or disputed-boundary adjudication.

Drag or arrow keys rotate non-flat scenes in Preview. Scroll zoom is opt-in; plus/minus
keys adjust zoom. Auto rotation honors reduced motion; static Canvas renders stills.
ResizeObserver and IntersectionObserver resize and suspend offscreen rendering.
Color, accent, background, zoom, quality and preset-specific settings appear in the
component controls. Markers use the existing native object-list control (name, latitude, longitude). Legacy JSON strings remain accepted by the updated renderer, e.g.:

```json
[{"lat":-23.55,"lon":-46.63,"label":"São Paulo"},{"lat":51.5,"lon":-0.12,"label":"London"}]
```

Network Globe supports automatic connections from the first marker, custom connections by marker name (with individual line colors), or no connections. Marker size, labels and line width are configurable. Country/marker selection
dispatches a bubbling `okestre:3d-select` CustomEvent with `country`, `countryId`,
and `marker` fields. This is a code-level integration point, not a registered native
If/Else trigger in the visual rules panel.

## Build
`scripts/prepare-builder-3d.mjs` generates the catalog, controls, templates, preview
icons and toolbar registration in a staging directory exclusively inside Okestre.
The official build script calls it and runs the catalog test. The data and its license
are vendored locally; no network request is needed during the Builder build.
The source archive includes the generated component source with attribution.

## Phase 2: WebGL & Models
Five additional native presets use Three.js 0.180.0 and WebGL 2: Earth 3D,
Extruded Map, Terrain 3D, 3D Typography, and Model Viewer. The engine is inserted
once into each project at lib/okestre-three-engine.js; the package is bundled locally
and includes MIT and font notices. The original nine components remain available.
Earth uses a local Natural Earth cartographic texture or a user-provided texture;
it does not include a photographic satellite image. Model Viewer supports standard
uncompressed GLB/glTF via URL or upload control, subject to asset availability and
CORS. Draco, Meshopt and KTX2 decoders are not bundled. Text uses the bundled
Helvetiker typeface with limited glyph coverage. Without WebGL 2 the component
shows an explicit status message rather than a blank page. Offscreen rendering is
paused; geometry, materials, textures and GPU contexts are disposed on unmount.
The extruded map uses raycast selection and emits the same country selection event.

To regenerate the local vendor engine, unpack the pinned three@0.180.0 npm package
under outputs/3d-engine-deps/package and execute scripts/build-builder-three-engine.mjs.
The normal Builder build consumes the resulting checked-in bundle and needs no fetch.

## Component-only scope
Generated WebGL meshes expose roughness, metalness and wireframe through existing property controls. Imported GLB/glTF models retain authored materials. No new 3D panel or workspace is introduced. Existing customized component files are not automatically overwritten; updated presets apply to new installations of a component. Complete asset-upload and export validation, compressed formats and performance stress testing remain pending. Visual rule and CMS integration are outside this component-only phase.
