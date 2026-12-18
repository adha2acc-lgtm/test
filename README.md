# SYMPHONY Self-Checkout (DEMO)

A minimalist self-checkout prototype for a fashion outlet. **All payments are simulated.** No real banking systems, cards or payment providers are used, and no real card details are ever requested.

## Run locally
1. Unzip the folder.
2. Open `index.html` in a modern browser (Chrome, Edge, Safari, Firefox). No server, build step, API key or internet connection is needed.

Optional: `python3 -m http.server 8000` in the folder, then visit http://localhost:8000 (this is a secure context, so camera scanning works there).

## Customer flow
Welcome → CHECK OUT → scan/type codes → PAY → choose method → processing → success or failure.
USB/Bluetooth barcode scanners that type like a keyboard work: scan into the code field (Enter adds the item). Search Code previews a product with an Add Item button.

Sample product codes: `SP001`–`SP005` (sellable), `SP006` (inactive), `SP007` (out of stock).
Sample prepaid cards: `SYM-0001` (RM200.00), `SYM-0002` (RM20.00, low), `SYM-0003` (blocked).

## Manage
MANAGE (bottom of the welcome screen) asks for a PIN. **Default demo PIN: 1234** (change it in General Settings).
Tabs: Products, Prepaid Cards, Transactions, Payment Settings, General Settings.
Demo payment outcome (Always succeed / Always fail / selected scenario) is set under Payment Settings.

## Limitations (please read)
- The PIN is stored in the browser. Anyone who can open developer tools or edit the files can read or bypass it. It is **not** secure authentication.
- LocalStorage is suitable only for a local prototype. It is not secure shared storage and must **never** be used for real financial balances or production transactions. Data exists only in one browser on one device.
- Camera scanning needs a browser with camera access and the `BarcodeDetector` API, normally on https or localhost. Where unavailable, the app says so and manual/scanner entry works as usual.
- Money is calculated in integer sen (1/100 RM) to avoid rounding errors.

## Files
- `index.html` — structure of all screens
- `style.css` — styling, animations (respects reduced motion), print rules
- `script.js` — all logic, LocalStorage persistence (key `symphony.v1`)
