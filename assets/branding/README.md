# PiDental identity

Operator approval UI03, 2 January 2027. See [design and contrast](../../docs/releases/v0.22.1.md). The original SVG is authoritative. The full color and white lockups match the public site geometries. Keep proportions, path order and colors. The seven-path tooth, including its white version, is for constrained spaces. Use white marks only against sufficiently dark surfaces.

- Web uses exact copies of logo.svg, logo-icon.svg, favicon.svg and favicon.ico under admin-web/public/branding. Keep the remaining variants out of bundles until needed.
- Flutter bundles a byte copy of logo.png under lib/brand so the existing isolated test workspace includes it. The adjacent Vietnamese name supplies accessible text.
- Android res contains density exports at 1, 1.5, 2, 3 and 4 times 48 px for the legacy app-icon-1024, 108 px for adaptive app-icon-foreground and 240 px for splash-logo. Keep the foreground at the supplied 58% width on white. Use the same white launch background in night mode. API 31+ uses the system splash icon, older versions use the centered bitmap.

When replacing an approved source, regenerate its consuming copies, check masks and contrast and repeat the applicable platform tests. Do not add credentials, marketing photography or third-party fonts here.

## Official background

Use the unchanged [pi-pattern.svg](https://nhakhoapi.vn/patterns/pi-pattern.svg) from the homepage. The four original quarter turns and margin are inside the mask. Repeat the whole 150×150 tile from the top left, sky #C8E9EF at 0.4 opacity over white. Web uses a local copy in public/branding. Flutter ExactAssetImage uses the same CSS mask rasterized at 3× as lib/brand/pattern.png, scale 3, no fitting. Never draw the pattern over controls or clinical content.
