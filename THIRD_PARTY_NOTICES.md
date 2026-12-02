# Third-party notices

## KaTeX 0.19.1

- Upstream: https://github.com/KaTeX/KaTeX
- License: MIT
- Copyright: Khan Academy and other contributors
- Included files: `public/vendor/katex/katex.min.js`, `katex.min.css`, `fonts/*.woff2`
- License text: `public/vendor/katex/LICENSE`

These browser assets are bundled so that mathematical previews do not depend
on a third-party CDN. Modern browsers load the included WOFF2 fonts; the CSS
also lists upstream WOFF / TTF fallbacks, which are not bundled.

## DeepSeek API

DeepSeek is an external service, not bundled software. Users provide their own
credentials and are responsible for API charges and the service's terms.

## Node.js runtime (downloaded on demand)

The Windows launcher first uses an existing Node.js 22+ installation. If one
is unavailable, it downloads the version pinned in `runtime/node-manifest.json`
from `https://nodejs.org/dist/`, verifies the archive and executable SHA-256
checksums against that manifest, and extracts `node.exe` and the upstream
`LICENSE` into the current user's application data directory.

The launcher EXE embeds this project's audited source ZIP, not Node.js or
any developer's installed runtime or credentials. Node.js and its dependencies
retain their upstream licenses, included in the downloaded `LICENSE`.

Upstream: https://github.com/nodejs/node
