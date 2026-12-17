# /public/textures — optional PBR texture overrides

All surfaces use procedural textures by default. Drop `.ktx2` (preferred), `.webp`, `.jpg` or `.png`
files here with the names the scene looks up via `findTexture(name)` (see `src/scene/materials/`) to
replace a procedural map. KTX2 files are transcoded locally using `/public/basis/`.
