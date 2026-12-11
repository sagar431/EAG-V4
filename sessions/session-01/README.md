# Session 01 — DevKit: 155 Developer Tools in Chrome's Side Panel

**Phase:** Part I — Agentic AI Engineering
**Status:** Completed — demo video pending

<p align="center">
  <img src="src/icons/icon-128.png" alt="DevKit icon" width="96">
</p>

**DevKit** is a Chrome extension that puts 155 developer tools in Chrome's side panel, next to the page you are working on. It covers JSON, JWT, regex, diff, Base64, SQL, cron, colors, networking, keys and images. Files are processed locally. DevKit stores preferences, and the HTTP Client sends only requests you choose to make.

**YouTube demo:** _Add the link after recording._

## The problem

During development I keep switching to websites to format JSON, decode a JWT, test a regex, or convert a timestamp. That costs a context switch each time, and it means pasting tokens, API responses and customer data into third-party sites.

DevKit keeps those tools one click away (or `Ctrl/⌘ + Shift + Y`), and lets you process local files offline.

## Highlights

- **155 tools** across 21 categories.
- **Side panel or full tab.** It opens beside the page you are reading; one click moves it to a full tab for more room.
- **Smart paste.** Paste anything (JSON, a JWT, a URL, a timestamp, a cron expression, a color, SQL or Base64) and DevKit suggests the right tool.
- **Right-click menu.** Select text on any page, then choose **DevKit → Format JSON / Decode JWT / Decode Base64 / Convert timestamp / Compare (diff) / …**, or **Clean this link** on a link.
- **Search, favorites and recents.** Press `/` or `Ctrl/⌘ + K` to search. Star tools to pin them. Sort by recommended, most used, recently used or A–Z, and filter by category or by input type.
- **Private by design.** No analytics, no remote code, network requests only from the HTTP Client or when opening a user-selected web image.
- **Light and dark themes**, keyboard navigation, copy and download buttons on every output.

## Tools

| Category | Tools |
|---|---|
| Developer | Regex Tester, Regex Patterns, Regex Escape, Regex Splitter, Regex Match Extractor, Diff Checker, Timestamp Converter, Unix Timestamp, Cron Expression Helper, Gitignore Generator, Conventional Commit Builder, Git Branch Name Generator, SemVer Calculator, SemVer Parser, GitHub URL Parser, chmod Calculator, Number Base Converter |
| JSON | JSON Studio, Formatter, Validator, Viewer, Minifier, Sort Keys, Flatten, Unflatten, Escape, Unescape, JSONPath Tester, JSON to TypeScript, JSON Schema Generator, JSON Diff |
| Text | camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, dot.case, path/case, lowercase, UPPERCASE, Title Case, Sentence case, Slug Generator, Whitespace Visualizer, Unicode Character Inspector |
| Encoding | Base64 Encoder/Decoder, Hex Encoder/Decoder, Text ⇄ Binary, Text ⇄ ASCII Codes, Text ⇄ Octal, Unicode Escape Converter, Text ⇄ Unicode Code Points, Base32, ROT13, Morse Code (with audio) |
| Web | URL Encoder/Decoder, HTML Encoder/Decoder, URL Parser, URL Cleaner, UTM Cleaner, Query String Builder/Parser, UTM Link Builder |
| HTTP | HTTP Client, cURL Converter (fetch, Axios, Python, Go, PHP, HTTPie), cURL Generator, fetch() Generator, Axios Generator, HTTPie Generator |
| Security | Hash Generator (SHA + HMAC), JWT Decoder (with signature verification), JWT Generator/Signer (HS/RS/PS/ES/EdDSA), Secret Key Generator, 2FA TOTP Generator (with QR), Key Pair Generator, SSH Key Generator, RSA Key Generator |
| Generators | UUID v4/v7 (with inspector), Nano ID, Random String |
| SQL & Data | SQL Formatter (17 dialects), SQL Minifier, CSV to SQL, JSON to SQL, SQL INSERT Generator, SQL IN Clause, Mock Data / Mock JSON / Mock CSV Generators |
| Formatters | HTML Formatter/Minifier, CSS Formatter/Minifier, XML Formatter, XML Validator, YAML Formatter, YAML ⇄ JSON, HTML to PDF |
| Playgrounds | HTML/CSS/JS Playground, CSS Playground, JavaScript Playground (sandboxed, no network) |
| Network | Subnet/CIDR Calculator, Subnet Splitter, IP Range to CIDR, IPv6 Calculator, IP Address Converter |
| Design | Color Picker (HEX/RGB/HSL/HSV/OKLCH, eyedropper, palettes), Contrast Checker (WCAG, with fix suggestions), CSS clamp() Generator, px ⇄ rem/em, Viewport Units, 8px Grid, Golden Ratio |
| Images | Code to Image, Favicon Generator (.ico + PNG + manifest), App Icon Generator (iOS/Android), Sprite Sheet Generator, Placeholder Image, Image to Base64, Open Graph Image |
| Files | Hex Viewer (search + byte inspector), File Hash / Checksum |
| Browser & Reference | User-Agent Inspector, Browser Info, Keyboard Inspector, HTTP Status Codes, HTTP Headers, MIME Types, Git Commands, ASCII Table |

## File and document tools

Drop an image, PDF, CSV or TSV on the home screen and select a suggested tool. Files stay in memory until you leave the tool. Smart paste also recognizes tabular text and longer prose. Right-click an image, link, page or text selection for relevant actions. Open Screenshot Studio with `Alt + Shift + S` or find it by name.

| Category | Tool | What you can do |
|---|---|---|
| Images | Screenshot Studio | Capture the visible tab or open an image. Drag to crop, highlight, pixelate, or draw arrows and rectangles. Click to add text. Undo, redo, copy, or export. |
| Images | Image Compressor | Resize and encode batches, compare the original and output sizes, and download individually or as ZIP. |
| Images | Image Converter | Convert raster formats, rasterize SVG at a selected scale and choose a JPEG background. |
| Images | Resize & Crop | Resize by pixels or percentage, use a centered aspect crop, rotate, or flip. |
| Images | EXIF Viewer & Remover | Inspect camera, orientation, dates, dimensions and GPS. Download a metadata-stripped copy. |
| Images | Remove Solid Background | Protect object samples the border color and closes narrow gaps before removing the outside background. Use Restore object to brush original details back into the result. Global removes matching colors everywhere. |
| PDF | Merge PDF | Drop documents, drag to order them and export one PDF. |
| PDF | Split PDF | Download a ZIP split by page, chunk size, or comma-separated ranges. Each range produces one file. |
| PDF | Organize PDF | Reorder thumbnails, rotate, duplicate or delete pages. |
| PDF | Images to PDF | Order images on A4, Letter or custom-sized pages with margins. |
| PDF | Watermark & Page Numbers | Select pages, watermark styling, number placement and a format using `{page}` and `{total}`. |
| PDF | Sign PDF | Draw, type or load a visual signature, click its location and set its width. |
| Data | CSV Studio | Browse a virtualized table, search and filter, inspect column statistics, clean rows and export. |
| Data | CSV Charts | Draw bar, line, scatter, histogram and pie charts and export SVG or PNG. |
| Text | Word Counter | Count words, characters, sentences and paragraphs, estimate speaking and reading time, and inspect keyword density. |
| Text | Markdown Editor | Edit Markdown with a sanitized local preview, export Markdown or HTML, and print to PDF. |
| Design | Gradient Generator | Adjust stops, shape and angle and copy CSS or a Tailwind arbitrary value. |
| Security | Password Generator | Generate independent random characters or words and inspect entropy under the displayed guessing-rate assumption. |
| Utilities | QR Code Generator | Encode links, text, Wi-Fi details or contact information. Export SVG or PNG. |
| Utilities | Unit Converter | Compare equivalent values across eleven measurement categories. |
| Business | Invoice Generator | Edit items, currency, discount and tax, include a logo, import or export JSON and print the invoice. |

### Bundled libraries

The vendored pdf-lib module uses fflate for its synchronous zlib operations. This substitutes an MIT dependency for upstream pako, which carries an additional Zlib license. Loading or packaging DevKit requires no bundler.

All runtime dependencies ship inside `src/vendor/`. PDF and Markdown modules load when needed.

| Library | License | Use |
|---|---|---|
| pdf-lib 1.17.1 | MIT | PDF editing and creation |
| fflate 0.8.2 | MIT | Deflate compression inside the vendored pdf-lib module |
| @pdf-lib/upng, @pdf-lib/standard-fonts, tslib | MIT, MIT, 0BSD | Image decoding, standard fonts and TypeScript helpers inside pdf-lib |
| Mozilla PDF.js 4.10.38 | Apache-2.0 | Page previews and local rendering worker |
| Marked 15.0.12 | MIT, bundled notices included | Markdown parsing |
| DOMPurify 3.5.1 | Apache-2.0 distribution option | Sanitize Markdown HTML |
| js-yaml, sql-formatter, qrcode-generator | MIT | YAML, SQL and QR encoding |

## Install (developer mode)

1. Clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select `sessions/session-01/src`.
4. Pin DevKit from the puzzle-piece menu, then click its icon or press `Ctrl + Shift + Y` (`⌘ + Shift + Y` on macOS).

Requires Chrome 116 or later.

## Screenshots

| Home with Smart paste | Regex Tester |
|---|---|
| ![Home](evidence/screenshots/home.png) | ![Regex Tester](evidence/screenshots/regex-tester.png) |
| **JWT Decoder** | **JSON Studio** |
| ![JWT Decoder](evidence/screenshots/jwt-decoder.png) | ![JSON Studio](evidence/screenshots/json-studio.png) |
| **Side panel: Diff Checker** | **Code to Image** |
| ![Side panel](evidence/screenshots/side-panel-diff.png) | ![Code to Image](evidence/screenshots/code-to-image.png) |

| Image Compressor | Organize PDF |
|---|---|
| ![Original and compressed image](evidence/screenshots/image-compressor.png) | ![PDF page thumbnails](evidence/screenshots/organize-pdf.png) |
| **CSV Charts** | **Gradient Generator** |
| ![CSV chart](evidence/screenshots/csv-charts.png) | ![Gradient editor](evidence/screenshots/gradient-generator.png) |

More screenshots are in [`evidence/screenshots`](evidence/screenshots).

## Architecture

```text
session-01/
├── src/                      # The extension (load this folder in Chrome)
│   ├── manifest.json         # MV3: side panel, context menus, storage, sandbox CSP
│   ├── background.js         # Service worker: toolbar → side panel, right-click menus
│   ├── panel.html / app.js   # App shell: search, categories, favorites, routing, Smart paste
│   ├── app.css               # Light/dark theme and layout for panel and tab widths
│   ├── sandbox.html / .js    # Isolated page that runs playground code with no network
│   ├── lib/                  # Pure logic (no DOM), covered by unit tests
│   ├── ui/                   # Shared DOM helpers, controls, JSON tree, transform-tool builder
│   ├── tools/                # 155 tool definitions grouped by area + registry/detection
│   ├── vendor/               # Local libraries, rendering worker and license notices
│   └── icons/
├── tests/
│   ├── lib.test.mjs          # Unit tests for the logic in src/lib
│   └── e2e/run.mjs           # Loads the real extension in Chromium and drives the UI
├── scripts/                  # Icon rendering and packaging
└── evidence/screenshots/     # Captured by the end-to-end test
```

Key decisions:

- **Logic is separated from UI.** Every conversion lives in `src/lib` as pure functions, so it can be unit-tested in Node without a browser. Tools in `src/tools` only wire inputs to those functions.
- **One generic builder for text tools.** `ui/transform.js` turns a small spec (`options`, `modes`, `run`) into a complete tool with paste, file upload, clear, swap, copy, download and error display. Most text tools are about ten lines.
- **No build step.** The extension uses native ES modules, so `src/` is exactly what Chrome runs.
- **Hand-written where practical.** Diff (Myers algorithm), JSONPath, cron scheduling, SemVer ranges, CIDR/IPv6 math, OKLCH color, CSV parsing, ZIP and ICO writers, OpenSSH key encoding, TOTP and the HTML/CSS/XML formatters are implemented here.
- **Cryptography uses Web Crypto.** Hashes, HMAC, JWT signing and verification, key generation and TOTP use the browser's audited implementation. MD5 is deliberately not offered.

## Permissions and security

| Permission | Why |
|---|---|
| `activeTab` | Temporary access after a user gesture to capture the visible tab or use its URL in a QR code |
| `sidePanel` | Show DevKit beside the current page |
| `contextMenus` | The right-click **DevKit** menu for images, pages, links and selected text |
| `storage` | Favorites, recents, sort and theme. Tool inputs are never stored |
| Optional `http://*/*`, `https://*/*` | Requested per host, only when you send a request from the HTTP Client |

- The context menu hands selected text or an image URL to the panel through the memory-only session inbox. The panel consumes it once and discards stale entries. Tool inputs and files never enter persistent preferences.
- Extension pages use a strict CSP (`script-src 'self'`), so no remote or inline code runs.
- Playground code runs in a manifest **sandbox** page with an opaque origin, no extension APIs, and `connect-src 'none'`. The end-to-end test confirms `fetch()` is blocked.
- HTML to PDF removes scripts, event handlers, frames and `javascript:` URLs before rendering.
- Generated keys and secrets never leave the browser. The UI warns that generated private keys are unencrypted.

## Tests

```bash
cd sessions/session-01
npm install              # installs playwright-core for the end-to-end test
npm test                 # 41 unit-test groups for src/lib
npm run test:e2e         # loads the extension in Chromium and opens all 155 tools
SHOTS=1 npm run test:e2e # also refreshes evidence/screenshots
npm run package          # builds dist/devkit-1.0.0.zip
```

The end-to-end test needs a Chromium build that can load unpacked extensions. If none is found, run `npx playwright install chromium` or set `CHROME_PATH`.

Results from the latest run:

- **Unit tests:** 41 of 41 groups pass. They check known vectors such as SHA-256 of `abc`, RFC 6238 TOTP codes, the jwt.io sample signature, Base32 from RFC 4648, WCAG ratios, and CIDR and IPv6 calculations.
- **End-to-end:** all checks pass. All 155 tools render without exceptions. Formatting, encoding, case conversion, URL cleaning, SQL and YAML work through the real UI. The suite also checks image compression, PDF merge/split/sign, unit conversion, invoice rounding, QR export, cropping with undo/redo, Markdown sanitization and scrolling through 50,000 CSV rows. The regex highlighting, JWT verification, sandbox execution with the network blocked, TOTP and QR output, saved favorites, context-menu routing and the side-panel layout (no horizontal scroll at 400 px) are also covered.

## Known limitations

- AVIF output appears only when the browser can encode it. Canvas limits and available memory constrain large images. PNG is lossless and ignores the quality slider. Some inputs grow after encoding.
- Chrome may deny tab capture or hide a URL outside the active-tab grant. Open DevKit using the toolbar on the intended tab or load a local file. Image-menu actions fetch only the clicked URL without credentials. A cross-origin or authenticated image may require saving the file and dropping it into the panel.
- Metadata removal preserves compressed image data. It targets JPEG APP1/APP13 and PNG text/EXIF chunks. Pixelation is a visual edit and its effectiveness depends on the size and content of the selection.
- PDF tools require unencrypted documents. Signing places a visible mark. It does not create a certificate-based digital signature. Compress PDF is omitted because reliably shrinking image-heavy documents requires recompressing their embedded images and evaluating quality loss.
- The Markdown preview removes embedded media and active HTML. PDF and invoice printing use Chrome’s print dialog.
- Invoice amounts, quantities and percentages accept up to two decimal places. The percentage discount applies to each line before tax. Tax is rounded half up per line. The state-tax split assigns an odd remaining minor unit to SGST.
- Character limits in Word Counter are plain-character reference values. Platforms and SMS encodings may count some characters differently. CSV charts support up to 300 aggregated groups; histograms use ten numeric bins.

- The HTTP Client is subject to the target server's behaviour. Cookies are never sent, and some headers (such as `Host` or `Cookie`) are controlled by the browser.
- Mock data is synthetic and seeded; it is not meant to look like any real person.
- SQL formatting covers the 17 dialects supported by `sql-formatter`; very dialect-specific syntax may format imperfectly.
- HTML to PDF uses the browser print dialog, so page breaks follow Chrome's print engine.
- The SSH and private keys are produced unencrypted; add a passphrase with `ssh-keygen -p` before storing them.

## Results and reflection

_Add your own notes after recording the demo: what you learned about Chrome extensions (Manifest V3, side panel, service workers, CSP and sandboxing), what was harder than expected, and what you would add next._

## Navigation

[← Course home](../../README.md) · [Session 02 →](../session-02/)
