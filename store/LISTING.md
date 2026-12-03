# Chrome Web Store listing: OPT Employer Checker

Copy each block into the matching field in the Developer Dashboard.

## Store listing tab

**Name:** OPT Employer Checker

**Summary (max 132 characters; also the manifest description is shorter):**
E-Verify and H-1B info next to employers on LinkedIn job pages, and on Handshake if you turn it on. Free, private, unofficial.

**Category:** Productivity (or "Tools" if offered)  **Language:** English

**Detailed description:**

OPT Employer Checker adds two small chips next to the employer on LinkedIn job pages (and on Handshake job pages, if you turn that on), so F-1 and STEM OPT job seekers can take a first look at an employer before applying. It also reads the job description on the page and, when the posting states a U.S. citizenship, green card or security clearance requirement, replaces the chips with an orange "U.S. citizen / clearance" chip that quotes the line from the posting.

• E-Verify chip: enrolled (green), enrolled but ends soon or unclear (amber), a related name (purple), name ended, not found, or couldn't check. The H-1B chip turns amber when an employer had approvals in earlier years but none in the latest full year.
• H-1B chip: how many H-1B petitions were approved for the employer in the latest full fiscal year.

• Orange "U.S. citizen / clearance" chip: shown on a job (and on its card in the list, once you have opened it) when the posting itself states a citizenship, green card, clearance or similar requirement. It quotes one line from the posting and says to check with the employer. It is a hint, not a verdict, and a missing chip does not mean the job is open to you.

HANDSHAKE (OPTIONAL)
Handshake support is off until you turn it on. The first time you open a chip panel you will see a "Handshake support" line with a Turn on button (the "Handshake settings" link at the bottom of every panel opens the same page). Chrome then asks you to allow the extension on joinhandshake.com (this covers school-specific Handshake addresses too), and you can turn it off again at any time. On Handshake it shows the E-Verify and H-1B chips; the orange citizen / clearance chip is LinkedIn only.

Click a chip for the details: enrollment dates, a few years of H-1B history, the data date, and links to the official sources.

HONEST BY DESIGN
• Green means an exact name match, or a brand (doing-business-as) name that E-Verify lists for one employer only; the panel names the legal employer. A related name is shown in purple with the legal name and a reminder to check it on your offer letter or Form I-983. It is never shown as green.
• "Not found" is not a verdict. The E-Verify data covers over 99% of what the E-Verify dashboard lists, so an enrolled employer can still be missing.
• If the data can't be loaded, the chip says "couldn't check", never "not enrolled".
• The data date and a source link are always shown.
• Some E-Verify enrollments cover only federal-contract work, and the panel says so.

PRIVATE
• The job description is read on your computer only, to look for those requirement lines. It is never sent anywhere or stored.
• Company names never leave your browser. The name is hashed on your computer and only the first 3 characters of a hash are used to request a small public data file. A name can need up to four of these requests (for example without "US", or the part inside brackets).
• No accounts, no analytics, no ads, no tracking.

IMPORTANT
This tool cannot tell you whether an employer will sign an I-983 training plan, and it is not legal advice. Ask your DSO. It is an independent project, not affiliated with DHS, USCIS, E-Verify or LinkedIn. The data comes from the public E-Verify employer search and the USCIS H-1B Employer Data Hub.

Free and open source: https://github.com/Markplowwright/opt-employer-checker
About page and privacy policy: https://markplowwright.github.io/opt-employer-checker/

**Images** (all in this folder):
- Store icon: `extension/icons/icon-128.png`
- Screenshots, in this order: `screenshots/1-...` to `screenshots/5-...` (1280x800)
- Small promo tile: `promo-small-440x280.png` (440x280, required)
- Marquee (1400x560) and video: optional, skip for now

**Official URL / Homepage:** https://markplowwright.github.io/opt-employer-checker/
**Support URL:** https://github.com/Markplowwright/opt-employer-checker/issues

## Privacy practices tab

**Single purpose:**
Show E-Verify enrollment and H-1B petition information next to employer names on LinkedIn job pages (and on Handshake job pages if the user turns that on), and flag LinkedIn job postings that state a U.S. citizenship or security clearance requirement.

**Permission justifications** (the manifest has the `scripting` and `storage` permissions, these host accesses, and one optional host access; none of them shows an install warning except the LinkedIn one):
- `scripting`: to start the page scripts on Handshake only after the user has turned Handshake on from the extension's What's new page, and to switch them off when the user turns it off. It is not used on any other site.
- `storage`: to remember, on this computer only, whether the one-time "Handshake support" notice has been shown or dismissed. Nothing is sent anywhere.
- Optional host access `https://*.joinhandshake.com/*` (Handshake and the school-specific Handshake addresses): requested only when the user clicks "Turn on Handshake" on the extension's own page, to read the employer name on Handshake job pages and draw the E-Verify and H-1B chips next to it. The user can turn it off at any time. The extension does not click, apply, message or change anything on Handshake.
- `https://www.linkedin.com/*`: to read the employer name and the job description on the LinkedIn job page being viewed and to draw the E-Verify, H-1B and citizenship/clearance chips next to it. The description is read locally to look for requirement lines and is never sent anywhere. The extension does nothing on any other site.
- `https://markplowwright.github.io/*`: to download the extension's public data files (static JSON) from the project's data site. Only a 3-character hash prefix is requested, never the company name.

**Remote code:** No, I am not using remote code. (The data files are static JSON, not code.)

**Data usage:** The extension reads the employer name and the job description shown on the page and processes them locally (since 1.0.4 the description is also read, only to look for citizenship/clearance lines; since 1.0.5 the employer name is also read on Handshake if the user turns it on); it does not send the name, the description, or anything about the user, to any server. Only a 3-character hash prefix is requested. Recommended answer: tick "Website content" (the Store requires disclosure even when the data is only processed locally) and tick all three certifications (no selling to third parties, no use unrelated to the single purpose, no use for creditworthiness or lending). Remote code: No. If the dashboard wording makes you unsure, read it against the About page's Privacy section; the two must agree.

**Privacy policy URL:** https://markplowwright.github.io/opt-employer-checker/

## Distribution tab
- Visibility: **Unlisted** first (anyone with the link can install). Switch to Public after you have tested the installed version and are happy with the listing.
- Regions: all.

## Before you submit (checklist)
- [ ] Developer account: one-time $5 fee; the Google account needs 2-step verification on.
- [ ] Choose **non-trader** (free, non-commercial) when asked, so contact details are not published as a trader's.
- [ ] Use a contact/support email you are happy to have on the listing.
- [ ] Merge this PR, run **Deploy data site** once if `site/` changed, and open the About page to confirm it loads (it is the privacy policy URL).
- [ ] Build the zip: `sh store/build-zip.sh` (version comes from `extension/manifest.json`), and upload it.
- [ ] Load the same zip unpacked once and click through LinkedIn Jobs (list, detail, jobs home, a chip panel).
- [ ] Fill in the tabs above, then Submit for review. Review usually takes a few days; the first one can take longer.
- [ ] After approval: install from the Store link, test again, then consider switching to Public.
- [ ] Do not use the LinkedIn logo or name as the lead word in the listing, and keep the "unofficial, not affiliated" notice.
