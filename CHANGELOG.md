# Changelog

All notable changes to Ebenezer are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.1] - 2026-12-09

### Fixed

- **Gold And Silver Rates:** Read again after Bullions India redesigned its page.
- **BSE Filings:** Now come from BSE's public feed of the day's filings, since its API turns away anything but a browser. News runs at 23:30 too, to catch filings made after the close; existing portfolios add 23:30 under Settings, News.

## [0.2.0] - 2026-12-09

### Added

- **Grouped Portfolios:** Bring several portfolios into one read-only view, with each kind in one merged section, every row saying whose it is, and everyone's spends and cards counted.
- **Any Statement:** A statement without a built-in reader can still come in. Say what it is, see exactly what your model is sent with names and numbers disguised, and the reader it writes runs on the file in your browser.
- **XIRR Over Time:** Your XIRR at the end of each past year and today, beside your index on the same money, for everything or one section.
- **Fund And Bond Lookup:** Find a fund by its house or by name when a file's scheme name doesn't match AMFI's. Bonds get a type and a maturity, read from the exchange's code when it holds one.
- **Imports That Fit The File:** A list of what you hold comes in at cost, and a bank statement or gold app history folds into one row per account or lot, with its withdrawals added to Expenses if you choose. A saved template is offered when a file's columns match it.
- **Your Own Tone:** Describe how Ebenezer should sound in one word of your own.

### Changed

- **Ask:** Answers from every holding, not only the biggest in each section.
- **Future:** The third lane shows what your 20-year estimate buys in today's money, and every figure carries its lane's colour.
- **Data On Phones:** Rows show as cards, with the figure each one is valued by up front.
- **Passwords:** Mix at least two of letters, numbers and symbols, and leave out your name and email.

### Fixed

- **Prices From Before July 2024:** NSE's older bhavcopy format is read, so past year ends and history can be priced.
- **News From BSE:** Announcements load again, and a late indices file no longer fails the evening's prices.
- **After An Update:** A page opened on the old version reloads instead of failing to open a screen.
- **Security:** Built with Go 1.27.4, past two advisories in its standard library, and react-router is updated past its high-severity advisories.

## [0.1.0] - 2026-10-13

### Added

- **Portfolios:** Shares, mutual funds, bonds, gold, deposits, savings, loans and property each get a typed section, and anything else a custom one. Paste any table and match its columns once, or upload CAMS, KFintech, NSDL and CDSL statements to fill in transactions and check holdings.
- **Prices And Returns:** BSE, NSE, AMFI, index closes and gold and silver rates are fetched every evening. Positions are worked out first in first out, and every section gets its XIRR against your chosen index and inflation, with Past, Present and Future views of your net worth.
- **Ebenezer Himself:** A short note beside your figures, checked against the ledger before it shows, and answers to your questions from your own data. Pick a personality and tone per portfolio or describe your own, and news about what you hold comes sorted into signal and humbug.
- **Expenses And Cards:** Log spends by chatting, as in `swiggy 450 on regalia`, and see the month against a usual one. Credit cards track what you owe, what is billed and what is left, cycle by cycle.
- **Reports And Alerts:** A daily email on your schedule through your own SMTP server, and an ntfy alert when a price source breaks. Runs missed while the server was down catch up when it is back.
- **Self-Hosted:** One Docker image with a bundled Postgres, or your own, Supabase included. Keys and passwords are encrypted before they reach the database, and everything exports as CSVs that import straight back.
