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
