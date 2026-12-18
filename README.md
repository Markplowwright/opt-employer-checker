<p align="center"><img src="brand/logo-banner.png" alt="OPT Employer Checker" width="420"></p>

A free Chrome extension that shows **E-Verify** and **H-1B** information next to employers on LinkedIn job pages (and on Handshake, if you turn that on), so F-1 and STEM OPT job seekers can spot problems *before* they accept an offer.

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/opt-employer-checker/jcdgingcdeeghlegpohgceclekoaacod)** (v1.0.7, free)

> **It cannot tell you an employer will sign an I-983.** This is not legal advice. Your DSO is the authority. Unofficial: not affiliated with DHS, USCIS, E-Verify or LinkedIn.

**Look up any employer without the extension:** the [employer search page](https://markplowwright.github.io/opt-employer-checker/search/) searches the same data by name, including doing-business-as names. **More on the About page:** <https://markplowwright.github.io/opt-employer-checker/> (what the chips mean, data date and sources, privacy). **Why it is built this way:** [CASE-STUDY.md](CASE-STUDY.md).

![Job list and detail pane with the chips](assets/screenshots/01-list-and-detail.png)

The About page has the "Search all employers" button next to "Add to Chrome":

![About page](assets/screenshots/15-about-page.png)

## What it shows

| Chip | Meaning |
|---|---|
| `E-Verify: enrolled` | An open E-Verify enrollment is on file |
| `E-Verify: ended` | Only ended enrollments are on file |
| `E-Verify: not found` | Not in our data. **Not a verdict**: coverage is over 99% of what the dashboard lists, so an enrolled employer can still be missing |
| `E-Verify: couldn't check` | The data could not be loaded. Never means "not enrolled" |
| `H-1B: 12 · FY2025` | 12 H-1B petitions approved in the latest full fiscal year (a `*` marks a partial year) |

Click a chip for the details: enrollment dates, a few years of H-1B history, the data date, and links to the sources.

![Details panel](assets/screenshots/05-panel-open.png)

### Handshake (optional)

Since 1.0.5 the E-Verify and H-1B chips can also appear on Handshake job pages. It is **off until you turn it on**: click "Turn on Handshake" on the extension's What's new page (or the "Handshake settings" link at the bottom of any panel) and Chrome asks you to allow the extension on joinhandshake.com, which covers school-specific Handshake addresses. You can turn it off again at any time. The orange citizen / clearance chip is LinkedIn only.

The first time you open a chip panel, a "New: Handshake support" line offers the switch:

![The Handshake notice in the panel](assets/screenshots/13-whats-new-panel.png)

The extension's What's new page explains it and lets you turn it on, then shows that it is on:

![The opt-in card for Handshake](assets/screenshots/08-handshake-optin.png)

![Handshake is on](assets/screenshots/14-handshake-on.png)

![Chips on Handshake job pages](assets/screenshots/07-handshake-list.png)

### Employer search page

No extension needed: [search any employer by name](https://markplowwright.github.io/opt-employer-checker/search/), including doing-business-as names, or browse enrolled employers by state on the map.

![Employer search page](assets/screenshots/10-search-page.png)

![Search results with the doing-business-as column](assets/screenshots/11-search-results.png)

![Browse enrolled employers by state](assets/screenshots/12-search-map.png)

## Rules the extension follows

- **Green only for an exact name match** after normalizing (case, accents, punctuation, "&" and "and", "The", trailing Inc/LLC and similar), or for a brand (doing-business-as) name that E-Verify lists for one employer only; the panel then names the legal employer. A DBA listed by two or more unrelated employers is not matched. Anything else is a lead and is shown **purple** with the legal name: a name that differs only by punctuation, a match without a trailing "US", a match without or inside brackets, or one part of a name split at a comma. A related name's own status is shown, never copied to another company.
- **Orange "U.S. citizen / clearance" chip** means the job posting itself states a citizenship, green card, clearance or similar requirement. It replaces the E-Verify and H-1B chips on that job, quotes one line from the posting, and says to check with the employer. It is a hint, not a verdict.

  ![Orange citizen / clearance chip](assets/screenshots/09-citizen-clearance-chip.png)
- **Amber H-1B chip** means this exact name had approvals in earlier years but none in the latest full fiscal year. It is a prompt to look closer, not a verdict: the employer may have stopped filing or may file under another name.
- **Amber** (E-Verify) means enrolled but look closer: the dashboard lists an end date that is still in the future, or the record says open although an end date has passed.
- "Not found" and "couldn't check" are always shown as such, never as a "no".
- The data date and a source link are always visible.
- Some E-Verify enrollments cover only federal-contract work, and the panel says so.

## Privacy

- Company names **never leave your browser**. The name is normalized and hashed locally, and only the first 3 hex characters of a hash are requested (one of 4,096 shard files shared by hundreds of employers; up to four such requests per name, for the fallbacks above), so the data host cannot tell which employer you looked at.
- No server, accounts, analytics or tracking. The data is static files on GitHub Pages; like any website, GitHub can see your IP address and which shard was requested.
- Downloaded shards are kept in the browser's own cache so lookups are fast.
- The extension runs on linkedin.com and only talks to this project's data site. It runs on Handshake (joinhandshake.com) only if you turn that on, using an optional permission Chrome asks you to approve; you can revoke it any time.
- The employer search page runs in your browser too: the names you type are matched against downloaded data files and are not sent to any server of ours (there is none).

## How it works

1. `data-pipeline/` builds an index from public data (E-Verify employer list, USCIS H-1B Employer Data Hub) with Python, standard library only.
2. It splits the index into 4,096 shards keyed by the first 3 hex characters of the SHA-256 of the normalized name, under a versioned path (`<data_date>/<prefix>.json`) so they cache forever.
3. A GitHub Actions workflow publishes the shards to GitHub Pages. They are not committed to git.
4. `extension/` (Manifest V3) reads the company name and the job description text on the LinkedIn page (and the company name on Handshake, if turned on) (locally; the description is searched for citizenship, green card and clearance wording and is never sent anywhere), hashes the company name, fetches one shard, and draws the chips in a shadow DOM (text only, no HTML injection).

## Install

1. Open the [OPT Employer Checker page on the Chrome Web Store](https://chromewebstore.google.com/detail/opt-employer-checker/jcdgingcdeeghlegpohgceclekoaacod) and click **Add to Chrome**.
2. Open LinkedIn Jobs.

To run it from source instead (for development): clone this repo, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose the `extension/` folder.

## Develop

    cd extension && npm install && npm test      # extension tests (node:test)
    cd data-pipeline && python3 -m pip install pytest && python3 -m pytest   # pipeline tests (plain unittest finds only some of them)

## Layout

- `extension/` the Chrome extension (MV3)
- `data-pipeline/` builds the index and shards from public data
- `site/` the data site's About page and the employer search page (`site/search/`), published with the shards
- `brand/` logo files
- `assets/screenshots/` screenshots used here and for the Store listing

## License

© 2026 Mark Plowright. All rights reserved. The data comes from public U.S. government sources (E-Verify and the USCIS H-1B Employer Data Hub); it is not covered by this notice.

## Status

Version 1.0.7, [live on the Chrome Web Store](https://chromewebstore.google.com/detail/opt-employer-checker/jcdgingcdeeghlegpohgceclekoaacod). First released 2026-11-21; 1.0.1 added a popup you can drag by its title bar; 1.0.2 adds related-name (purple) and amber chips and long enrollment lists collapse to two rows; 1.0.3 shows a quiet H-1B result as an amber chip with the exclamation icon, adds the hiring-site line, and folds old ended enrollments away; 1.0.4 reads the job description on the page (locally) and shows an orange "U.S. citizen / clearance" chip when the posting states a citizenship, green card or clearance requirement. 1.0.5 adds optional Handshake support. A public [employer search page](https://markplowwright.github.io/opt-employer-checker/search/) is live, and the data refreshes weekly. 1.0.6 adds a "Search more employers" link at the bottom of every panel that opens the search page in a new tab (a plain link: nothing about the job or employer is added to the address).
