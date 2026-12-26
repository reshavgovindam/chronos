# Attribution and distribution

CHRONOS uses the following separately licensed components. Dependency sources and versions are identified in Cargo.lock and package-lock.json. Install them using the commands in the README. No dependency cache, compiled program or database is distributed in this source snapshot.

- [Gear](https://github.com/gear-tech/gear) gstd and gtest 2.2.1 and [Gear JS](https://github.com/gear-tech/gear-js) API 0.45.0 declare GPL-3.0. [GPL text](public/licenses/gpl-3.0.txt).
- [Polkadot JS extension](https://github.com/polkadot-js/extension) uses Apache-2.0. [Apache license](public/licenses/apache-2.0.txt).
- React, Next.js, Three.js, React Flow and node-postgres use MIT licenses. See the [production dependency inventory and bundled notices](public/licenses/dependencies.txt) for versions, package links and included license texts.
- [Bodoni Moda](public/licenses/bodoni-moda.txt) and [Space Grotesk](public/licenses/space-grotesk.txt) are served locally through Fontsource under the SIL Open Font License 1.1. The files include font author copyrights.
- caniuse-lite supplies browser compatibility data from [Can I use](https://caniuse.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The original package is installed without changes.

## Exhibition

The PNG for *Continuum* contains embedded provenance metadata identifying ChatGPT image generation. It is included unchanged. The interactive sculpture and the SVG studies are implemented in app/art.tsx. The gallery captures show the CHRONOS interface. Third-party names identify integration targets without implying sponsorship.

## License review for v0.1.0-showcase

[Dependency declarations](reports/dependency-licenses.tsv) lists locked packages, including build tools and optional platform packages. The source release contains the CHRONOS implementation, its separately licensed [artwork](ARTWORK.md) and attribution materials. It does not bundle third-party executable packages. The inventory records upstream expressions, including legacy GPL-3.0 spelling.

- The Gear libraries use GPLv3. The project uses GPL-3.0-only. Apache-2.0, MIT, BSD and other permissive dependencies retain their notices. For dual licensed packages the GPLv3-compatible option applies.
- The MPL-2.0 Rust packages colored and memory_units retain their own terms. Their Rust source files were checked for an Exhibit B secondary-license exclusion. The npm lightningcss packages are development tools. See the [Mozilla FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).
- LGPL components include optional native image-processing dependencies installed separately. Keep their license and relinking rights intact if redistributing binaries. Classpath and LLVM exceptions remain attached to the components that declare them.
- Fonts and compatibility data are separate works. Their OFL and CC BY terms remain in force. See the [OFL text](https://openfontlicense.org/open-font-license-official-text/) and the [GNU license list](https://www.gnu.org/licenses/license-list.html).

This is a review of declared licenses for this source distribution. Anyone distributing binaries or a modified browser bundle must also satisfy the applicable source and notice requirements for that distribution.
