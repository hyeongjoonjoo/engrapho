# Engraphō — portfolio

Static site (plain HTML/CSS/JS, no build step) built from the Figma file.

- `index.html`, `css/style.css`, `js/main.js`: the site
- `assets/img`: images cropped from the Figma originals, WebP q92, 1x/2x/3x
- `assets/fonts`: Pretendard / Wanted Sans / Inter, subset to the glyphs used
- `assets/videos`: put the original videos here (see `assets/videos/README.md`)
- `tools/`: optional helpers that generated `index.html` and the images (not deployed)

Run locally: `python3 -m http.server` and open http://localhost:8000.
Deploy: `npx vercel`, then `npx vercel --prod`.

If you change any text, regenerate the font subsets (`pyftsubset`), otherwise new
characters fall back to the system font.
