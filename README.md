# Nuts.gg Hi-Lo Auto – Chrome Extension

Chrome extension for the nuts.gg Hi-Lo game: shows balance, automates Hi/Lo choices (always picks the option with the higher multiplier), and lets you set cash-out by multiplier or by value.

## Install

1. Open Chrome and go to `chrome://extensions/`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `extension` folder inside this project.

## Use

1. Open **nuts.gg** and go to the **Hi-Lo** game.
2. Click the extension icon in the toolbar.
3. **Balance** is read from the page (next to the Deposit button). It updates every 2 seconds while the popup is open.
4. **Start auto Hi-Lo** – the extension will:
   - Choose **Hi** or **Lo** (or **Same**) by always picking the option with the **higher multiplier** (same as choosing the better card).
   - **Cash out** when your thresholds are met (if you set any).
5. **Stop auto Hi-Lo** – turns off automation.

## Cash-out options

- **Multiplier ≥** – cash out when the current multiplier reaches this value (e.g. `2` or `5.5`). Leave empty to ignore.
- **Value ≥** – cash out when the current cash-out value reaches this amount. Choose **USD** or **SOL**. Leave empty to ignore.

If both are set, the first condition that is met will trigger a cash out.

## Hotkeys (on the site)

- **Q** = higher/same  
- **W** = lower/same  
- **R** = cash out  
- **Space** = new game  
- **E** = skip card  

The extension uses these when needed; you can also use them manually.

## Notes

- The extension only runs on **nuts.gg**.
- If the balance shows "—" or "Reload the game page", refresh the nuts.gg tab and try again.
- If the site’s HTML/classes change, selectors may need to be updated in `content.js`.
