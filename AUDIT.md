# Groundwork: review against the project checklists

Reviewed 8 Dec 2026 against the legal, design and security checklists in the
project instructions. I'm not a lawyer: items marked **Legal review** need a
qualified person before the site is promoted publicly.

## Summary, by severity

| Severity | Item | Result | Evidence | Risk | Fix |
|---|---|---|---|---|---|
| Medium | 19 Applicable local laws | Can't verify | n/a | Depends on where you and learners are | Tell me the countries; **Legal review** |
| Medium | 17 Business details | Fail (if published publicly) | No operator name or contact anywhere | Many jurisdictions expect an operator/contact for public sites | Add your name and a contact email to a footer or About page (I won't invent one) |
| Low | 1 Privacy policy | Fail (minor) | None | Site collects nothing and sends nothing about the learner, but no page says so formally | A short privacy note: progress is stored only in localStorage; no cookies; compilers are downloaded files. **Legal review** |
| Low | 2 Terms | Fail (minor) | None | Low for a free course | Optional short terms. **Legal review** |
| Low | 18 Image/asset copyright | Pass, with notice | No images; fonts OFL; compilers Apache-2.0/MPL-2.0/ISC (README) | Licences expect notices to travel with the files | Keep README's licence section with the site |
| Low | LeetCode / Striver references | Pass | Statements, tests and solutions written from scratch; only titles and links are used | Copying problem text would infringe | Keep it that way when adding problems |
| Pass | 3, 4 Cookies and consent | Pass | No cookies are set (store.js uses localStorage only, for the learner's own progress) | none | none |
| Pass | 5, 6 Refund policy, form consent | Not applicable | No payments, no forms that send data | none | none |
| Pass | 7 Data minimisation | Pass | Nothing leaves the device; no accounts | none | none |
| Pass | 8 Analytics | Pass | None present | none | none |
| Pass | 9 Third-party embeds | Pass (zip) / Disclosed (web copy) | Zip version makes no third-party requests. The claude.ai copy loads compilers from jsDelivr and fonts from Google Fonts (README says so) | IP addresses visible to those CDNs in the web copy | Use the self-hosted zip for privacy |
| Pass | 10–14 Accessibility, alt text, contrast, keyboard, labels | Pass with caveats | Cream (#f4ebdd) and white text on black exceed 7:1; all controls are buttons/links with text; editor works by keyboard (Tab indents; Esc then Tab leaves) | The code editor is a textarea with a highlight layer: screen readers read it as plain text | Fine for now |
| Pass | 15, 16 Fake reviews, unsupported claims | Pass | No reviews or stats; "no tracking" claim is true (no analytics or cookies) | none | none |

## Design checklist

Pass on all 20. No arrows on buttons, no eyebrows, no sparkles, no cards, no
glows, no fade-ins, no Instrument Serif, no coloured left borders, no pills, no
invented stats. Notes: the cream colour is used only for the primary button
and accents on a black background (not a cream page background). Lab
assessments are numbered 1–10 because they mirror the numbered lab
assessments, which is content, not decoration.

## Security tests

The site is static, with no server, database, login, payments, uploads or AI
features, so tests 1, 2, 4–10, 12 and 14 have nothing to attack.

| Test | Result | Evidence |
|---|---|---|
| 3 API key exposed | Pass | No keys anywhere in the code |
| 11 Script in a username / content | Pass | All course text is escaped before Markdown rendering (md.js escapes first); program output is inserted as text |
| 13 .env committed | Pass | No .env or secrets in the folder |
| Learner code isolation | Pass | Learner programs run in Web Workers (no page or DOM access) and are killed on timeout; C/C++ run as WebAssembly with a WASI shim that exposes only stdin/stdout |
| Progress import | Pass | Imported progress JSON is validated and only known fields are kept (store.js) |
