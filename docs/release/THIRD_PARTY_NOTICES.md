# Third-party Notices · 0.2.0-rc.3

Internal release candidate; final transitive distribution review and owner code-license decision remain open.

Runtime dependencies retain their package/JAR license and copyright/NOTICE files. Fresh npm and Maven CycloneDX
inventories are in `docs/testing/phase7/npm-sbom.json`, `maven-sbom.json` and `license-inventory.json`.
237 inventory components were recorded; 1 lacks license metadata (the local application coordinate). Inventory metadata
is not a license grant or proof that every required transitive notice has been reviewed. Runtime and development
inventory are distinguished by what the candidate actually contains; PostgreSQL development launcher binaries are excluded.

Common framework grants: Next.js/React/Three.js/TypeScript/AJV/pg use MIT; Spring Boot/Security/Jackson/Tomcat/HikariCP/
Flyway Community use Apache-2.0; PostgreSQL JDBC uses BSD-2-Clause. Individual exact artifacts and included files govern;
this short list does not replace their license texts. Do not assign the project an MIT license merely because libraries use it.

Internal data attribution (data excluded from candidate): TechFuelHQ PC Builder Parts Dataset (CC BY 4.0),
[repository](https://github.com/iBlessi/pc-builder-parts), [product](https://techfuelhq.com/tools/pc-builder/),
[license](https://creativecommons.org/licenses/by/4.0/). Internal changes: subset/normalized units/Unknowns/provenance;
prices/editorial tiers excluded. Author grant acknowledged; upstream public redistribution clearance remains pending.
This notice does not license manufacturer HTML, photos, manuals, databases or CAD.

Internal CPU measurement origin (measurements/profiles excluded from candidate): Blender Foundation and community
submissions, official Blender Open Data archive, CC0-1.0 retained in `datasets/raw/blender/LICENSE.txt`.
Exact version/scene/backend/OS/script/sample methodology is in `docs/data/PERFORMANCE_METHODOLOGY.md`.
Attribution does not imply Blender or manufacturer endorsement. The future public runtime mapping/bundle needs acceptance.

No external font files, product images, meshes, textures or icon pack are shipped. Fonts are a system stack;
icons are authored inline SVG and assembly shapes are code-generated. Source-derived dimensional overlays are internal review data.
The owner must review code licensing, copyright identity and complete transitive notices before public distribution.
