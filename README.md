# Planner

A black-and-white Windows desktop planner for money, job search and Telegram channels, with the pet corner from [Kitten Planner](https://github.com/kunstler-dev/kitten-planner). The interface is in
Russian, Ukrainian and German (switch it in Settings or at the bottom of the menu, no restart). All data stays on the
local machine; there is no sync. The app lives in the tray, can start with Windows and sends Windows notifications. **Quick entry:** a global shortcut (Ctrl+Alt+Space by default, changeable in Settings) or the tray opens a small window on top of everything — type «coffee 3.5», «+1200 salary» or «taxi 12 yesterday» and press Enter. The layout is compact by default
(a spacious mode is in Settings) and the menu collapses to icons — by its button or by itself in a window under 1100 px.

## Sections

| Section                 | What it does |
| ----------------------- | ------------ |
| **Home**                | Total money, month result, subscribers, applications this week; today's tasks and habits, latest operations, payments due this week, budget warnings, channel reach, **runway** (months the money lasts at the average spending of the last full months) and **safe to spend today** (money minus regular expenses, bills and goal contributions until the next income, per day). **Customize** shows, hides and reorders the cards; cards without data hide themselves. |
| **Finance**             | Operations (income/expenses, one line each: date · category · comment · amount, a day header with the total when a day has several; categories, month overview, 12-month chart, CSV export), **budgets** per category, **recurring payments** that are written automatically on their day (with an optional contract: minimum term, notice period, renewal, «to the end of the month» → «cancel by …» and reminders 30, 7 and 1 days before), **savings goals** with the monthly amount needed. Currency: € or ₴. |
| **Accounts**            | Where the money is: Trust Wallet (crypto, in $/USDT), Ukrainian card (₴), German card (€) and any other. **Trust Wallet** updates itself from public addresses (TRON / TRC-20, BNB Smart Chain / BEP-20, Ethereum / ERC-20: native coin and USDT, prices from CoinGecko; never a seed phrase) with a breakdown by coin and network. **Monobank** (personal token) updates the chosen cards' balances and imports operations into Finance: categories by MCC, your own rules first, repeats dropped, holds updated; currency cards can be separate accounts. Other accounts are typed in. The total is converted with official NBU rates (or rates typed by hand) and tracked over time. |
| **Inbox**               | Imported operations and letters waiting for a decision: transfers (expense / income / skip), incoming money without a rule, bills and receipts from Gmail (amount, date and category found; a bill that matches a bank operation is attached to it), application status letters («Apply» moves the application in Career, or «Create application?»), alerts like «payment failed», letters it couldn't read (open in Gmail). Accept in one click, change category, amount and date first; «always» or a changed category saves a rule. Bills with a due date appear in «Upcoming payments». Monobank jars can drive savings goals. |
| **Career**              | Ausbildung / job applications as a compact list: quick add in one line, status changed right in the row (want to send → sent → interview → offer / rejected), filters, weekly goal, follow-up reminders a week after sending, Bewerbung documents checklist, job boards. **Job search:** saved searches (profession, city, radius, Ausbildung / job / Werkstudent) are checked daily at the Bundesagentur für Arbeit; new ads land in the list as «want to send», marked new (up to 20 per search a day, never twice); «Not interested» hides an ad for good. |
| **Telegram channels**   | Any number of public channels: analytics from `t.me/s/<channel>` (subscribers, reach, ERR, best time to post, top posts), a **content plan** (week strip, ideas, published) and **ads** (bought and sold posts, cost per subscriber, optional finance entries). |
| **Tasks & habits**      | Tasks by date (overdue, today, tomorrow, later) and daily habits with streaks. Habits can check themselves: an application sent, spending recorded, no spending in a category (checked for yesterday), N tasks done; a day unchecked by hand stays unchecked. |
| **Weekly review**       | Monday to Sunday: income and expenses against last week, top categories, budgets, applications sent / replies / interviews, habits %, tasks done and subscribers. A notification on Sunday evening (time in Settings), the last 52 weeks kept and browsable. |
| **Notes**               | Quick notes with search and pinning. |
| **Pets**                | A cat and a dog on the home screen whose mood follows your day: sad when a payment failed, a budget is over or tasks are overdue; happy when every habit is done or a task / application went out today; asleep at night. Hover for the reason. |
| **Search (Ctrl+K)**     | One box over everything: notes, tasks, operations, applications, channels and inbox — typo-tolerant (letters in order), recent first; Enter opens the section and highlights the item. Commands too: «+ expense», «+ income», «new note», «go to …». |
| **Settings**            | Language (Русский / Українська / Deutsch), close to tray and start with Windows, light/dark theme, your own background picture (with a dimming slider) and banner video/GIF behind the logo — stored in the data folder, never in the repo, compact or spacious layout, pets on/off and black-and-white or coloured, currency, **notifications** (payments today and tomorrow, budgets at 90 % and over, follow-ups, habits not checked by the evening; quiet hours), **Gmail** (address, app password, check interval, sender rules), data folder and **daily backups** with one-click restore, **PIN** (4–8 digits, only a salted scrypt hash in DPAPI storage; locks on start, after the chosen idle time and when the window is shown from the tray; a growing pause after 5 wrong tries — it hides the interface but does not encrypt `data.json`; Windows Hello is not supported because it needs native modules), **updates** (checks the latest GitHub release daily and shows a banner with a link — the portable build does not update itself). |

## Automatic accounts

- **Monobank:** get a personal token at [api.monobank.ua](https://api.monobank.ua/), paste it in Settings → Monobank and press «Check». Then in Accounts → ✎ choose «Source: Monobank» and tick the cards. Monobank allows one request a minute, so the first import of the last 31 days takes a few minutes in the background.
- **Gmail:** turn on two-step verification in your Google account, create an app password at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords), then Settings → Mail: address, app password, «Check now». The mailbox is opened read only — nothing is marked read, moved or deleted; only found amounts, dates, subjects and message IDs are kept.
- **Trust Wallet:** in Accounts → ✎ choose «Source: Trust Wallet» and add your **public** addresses. Never paste the recovery (seed) phrase anywhere.

## Download

Grab `Planner-<version>-portable.exe` from the [latest release](https://github.com/kunstler-dev/my-planner/releases/latest). It is portable: no installation, just run it. The build is not code-signed, so Windows SmartScreen asks once (_More info → Run anyway_).

## Run from source

```bash
npm install
npm start            # npm run dev opens DevTools
npx electron scripts/make-icons.js   # build/icon.svg → icon.png + icon.ico
npm test             # unit tests: finance math, channel parser, accounts, recurring payments, budgets, goals, habits, career, ads, data migration (v1 → v5, v4 kept once before the cleanup), daily backups, wallet parsing and address checks, Monobank queue (60 s) and statement import, MCC categories, rules, inbox, cancellation deadlines (month ends, leap years, renewals), runway, safe to spend, quick entry parsing, job searches (query, repeats, applications from ads), habit rules, weekly review, mail parsing (amounts, dates, sender rules, application letters, bank matching, bills, read-only IMAP, MIME and PDF on made-up letters), named secrets, scheduler and notifications, translations (same keys in all three languages, no Cyrillic outside the dictionaries), chart ticks without repeated labels, home card layout, PIN (hash, lockout kept across restarts), version comparison, search index, pet mood
npm run dist:win     # portable .exe → dist/Planner-<version>-portable.exe
npx electron scripts/screenshots.js shots durov de   # demo data + screenshots of every screen (ru, uk or de)
```

Data lives in `%APPDATA%\Planner` (`data.json`, `data.backup.json`, `backups/` with the last 30 daily copies,
`data-v4-before-cleanup.json` — the data as it was before version 2 removed games, projects and Grok (written once),
`secret-*.bin` with the Monobank token, Gmail app password and PIN hash — all encrypted with Windows DPAPI, `media/` with the
background and banner). Start with Windows runs the app with `--hidden`, straight into the tray.

## Stack

Electron (sandboxed renderer, context isolation, strict CSP, one preload bridge), vanilla ES modules,
HTML & CSS without a framework or bundler, three.js for the pets, imapflow + mailparser + pdf-parse for reading bills from Gmail, `node:test`.
