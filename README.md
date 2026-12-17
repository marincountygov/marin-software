# Marin Software

Search the County's list of software systems

Marin Software lets County of Marin staff search the County of Marin's SB272 catalog of enterprise software systems by name, vendor or purpose, and filter by custodian department. It reads the County's public [Enterprise Software Systems](https://data.marincounty.gov/resource/ihh2-e4ix) dataset in the browser. Nothing is stored on a server.

## Structure

- `index.html`: the app page
- `assets/app.js`: loads the dataset, keeps a short-lived copy in the browser, and draws the results
- `assets/search-layout.js`: the search and filter behavior (search text, filter groups, the address, the result count)
- `assets/app.css`: the app's own styles (none yet; the list and its parts are the shell's)
- `vendor/`: the installed MarinOS App Shell
- `security.json`: the security profile; the Content Security Policy in `index.html` is generated from it with `python3 scripts/sync-security-meta.py --write`

This app used to be a tool inside Marin Docs. Its old address there forwards here.

## MarinOS search

`search-index.json` is the list MarinOS search reads (the `searchIndex` of this app's catalog entry in `marin-os`): every software system, with its vendor, product and purpose. Each result opens the system's own page. The list is a saved copy of the dataset's names, so run `node scripts/build-search-index.js` to update it when the dataset changes. `scripts/check.sh` checks the file without the network.

## Run locally

From this folder, run `python3 -m http.server 8765 --bind 127.0.0.1` and open `http://127.0.0.1:8765/`.

## Checks

Run `bash scripts/check.sh`. No browser tests are included yet; `bash scripts/check.sh` runs the shell, security and syntax checks.

## Home screen

The app can be added to a phone's, tablet's or computer's home screen, where it opens in its own window. After one visit with a connection, its pages open offline, and a notice says what needs a connection. It comes from the shared App Shell (`pwa:` in `marin.yml`).

## Security

Marin Software follows the [MarinOS security standard](https://github.com/marincountygov/marin-digital-standards/blob/main/security/standard.md). See [`SECURITY.md`](SECURITY.md) to report an issue.
