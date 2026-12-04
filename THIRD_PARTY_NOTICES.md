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

## Microsoft Edge WebView2 SDK 1.0.4370.26

The Windows EXE bundles the SDK's .NET assemblies and native loaders. The
Evergreen WebView2 Runtime is provided by Windows or installed separately.

Upstream: https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4370.26

Copyright (C) Microsoft Corporation. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

   * Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.
   * Redistributions in binary form must reproduce the above
copyright notice, this list of conditions and the following disclaimer
in the documentation and/or other materials provided with the
distribution.
   * The name of Microsoft Corporation, or the names of its contributors
may not be used to endorse or promote products derived from this
software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
