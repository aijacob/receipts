# Image sources

The images in `assets/` are generated from these files. Nothing here ships in the npm package.

| Output | Source |
| :- | :- |
| `logo.svg`, `logo-wordmark-light.svg`, `logo-wordmark-dark.svg` | `logo.py` (type converted to outlines, so the SVGs render the same everywhere) |
| `../.claude-plugin/icon.png` | `logo.svg`, rendered at 512 px |
| `hero.png` (2x) and `social-preview.png` (1280 x 640) | `hero.html` |
| `before-after.png` | `beforeafter.html` |
| `how-it-works.png` | `how.html` |

## Fonts

JetBrains Mono (SIL Open Font License) from `@fontsource/jetbrains-mono`, and Inter. Put the `jetbrains-mono-latin-{400,500,700,800}-normal.woff2` files in `assets/src/fonts/` and point `JBM_WOFF` at the 800 weight `.woff` file for `logo.py`.

## Regenerate

```bash
pip install fonttools
JBM_WOFF=fonts/jetbrains-mono-latin-800-normal.woff python3 logo.py
rsvg-convert -w 512 -h 512 ../logo.svg -o ../../.claude-plugin/icon.png

chrome --headless=new --hide-scrollbars --force-device-scale-factor=2 --window-size=1280,640 --screenshot=../hero.png hero.html
chrome --headless=new --hide-scrollbars --force-device-scale-factor=2 --default-background-color=00000000 --window-size=1400,800 --screenshot=../before-after.png beforeafter.html
chrome --headless=new --hide-scrollbars --force-device-scale-factor=2 --default-background-color=00000000 --window-size=1400,640 --screenshot=../how-it-works.png how.html
```

Colors: ink `#0F1115`, paper `#F3EEE3`, green `#1FA463`.
