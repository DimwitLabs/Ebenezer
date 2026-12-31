# Changelog

All notable changes to Ebenezer are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- **Colours From The Newer Material Rules:** My colours now come from YouDimwit, the kit I am moving to, which follows Material's newer colour rules. Light mode barely moves. Dark mode is a little darker, the red for errors is stronger, and my note card in dark mode is now a pale card where it was a dark blue one. The page, the cards and the text keep the tones picked by hand.

- **Buttons, Fields And Dialogs From One Kit:** My buttons, fields, dialogs, menus, tabs, chips, switches, checkboxes and the rest are now YouDimwit's, in place of Google's Material web library and my own hand-built ones. They work as before. Forms open as one sheet that fills a phone, the cards in Settings open with a rotating chevron, and a pressed button answers with a soft tint.

### Fixed

- **Icons You Can Read On Their Colours:** The icon on a Trends bubble and on a ledger row was white on its category colour, which was hard to read on the paler colours and in dark mode. Each colour now carries an ink that reads on it.
- **A Focus Ring Everywhere:** Moving through a page with the keyboard showed no ring on a good many buttons, such as the page tabs on a phone and the chips in the ledger. Every button now shows one.
- **Send A Test On A Phone:** Under Email and Alerts on the account page, a long address ran underneath "Send a test". The buttons now sit on their own line below it.

## [0.3.1] - 2026-12-29

### Added

- **Imports That Leave Balances Alone:** An expense import now asks whether your balances already count its spends. Left on, as it starts, the spends come off no account balance and no card bill, so years of history from another app cannot pull today's figures down.

### Changed

- **Balances After Spends, In Data:** A savings account in Data now shows what it stands at under the balance you set, once spends have been paid from it, the same figure every total already uses. The balance you set stays as you typed it.
- **What Counts As Big In Trends:** The line between big and small now sits at the middle of what your categories usually cost in the range, so about half of them read as big. It used to be the middle spend by count, which many small spends pulled so low that nearly every category read as big. A category is also placed by its usual spend, not its average, so one large payment no longer moves it.

### Removed

- **Bills Still To Come:** The Expenses page and the emailed report no longer show a figure for bills I guessed were on their way. It was a guess from the last three months, set beside figures that are not guesses.

### Fixed

- **A News Summary Cut Short:** My read on the news could stop in the middle of a word when a model spent its room on thinking. I now ask once more with more room, give the read more to begin with, and if it still runs out I end it at the last whole sentence.
- **A Statement For The Right Card:** With two cards from one bank, such as Platinum and Platinum Reserve, a statement now goes to the card it names, the longer name first. Where it names neither, or a card that only starts like one of yours, I ask which card it is for and no longer guess.
- **Statement Totals Read From The Right Column:** A summary table with columns I have no name for, such as Opening Balance and New Credits before Closing Balance, no longer gives me the first figure in the row. Each figure is taken from under its own heading.
- **Perks When Keeping Them Fails:** A card's perks are shown even when I cannot keep them for next time, where that used to end in a server error.
- **Dates Along A Long Range:** The timeline under Trends now reads in months over six months or a year, and in years over a longer run, where it used to show a day with no year.
- **Accounts Matched Past Punctuation:** An import now matches "SBI - Current" in your file to your "SBI (Current)" account.
- **Names In Capitals:** A name you typed in capitals, like SBI - PPF, keeps its abbreviations. A gold bond the exchange calls 2.50%GOLDBONDS2029SR-IX now reads SGB 2.50% 2029 Series IX, in the app and in the report.
- **Zero Amounts In An Expense Import:** A row with an amount of zero, or with a description longer than I keep, no longer fails the whole import at the last step. I flag it at Tidy up and leave it out, as I do any other row I cannot read.
- **Very Long Imports:** An expense file of many thousand rows now saves in a second or two. Before, it took long enough that the page could give up and show an error while I went on saving the rows behind it.
- **Templates Kept When A Save Fails:** I save the template before the rows, so a save that goes wrong no longer takes your mapping and tidying with it.
- **Expense Imports Under Data:** Recent imports now lists expense imports too, each with a way to remove it. They were only reachable from the ledger's filter.
- **Amounts The Wrong Way Round:** When most amounts in an expense file are negative, I say so before you save and offer to flip them. Some apps write money spent as negative, which I would read as refunds.
- **Shares That Made No Sense:** My note on the month no longer gives a category's share of everything when refunds have pulled the month's total below that category.
- **Long Imports:** An import of many thousand rows no longer hangs the browser at Tidy up. The rows show a hundred at a time, with any row that needs fixing always in view.

## [0.3.0] - 2026-12-28

### Added

- **Tell Me, For Your Own Sections:** "Something else" now opens with the same "Tell me / Fill a form" switch as rows and cards. Say what it is in a line, see the section I'd make, then add it or carry it into the form.
- **More In The Report:** The emailed report can now hold a News Summary, an Expense Summary and Upcoming Bills. The News Summary is in a new portfolio's report from the start, and links to all the news when the Top Stories are left out. The rest are off until you add them under Settings, Report.
- **Arrange The Report:** The report is now made of blocks. Drag them into the order you want, or move them with the arrow keys, and pick more from the gallery beside them. A new portfolio's report starts with four. Preview shows the arrangement before you save it.
- **Acknowledge A Tip:** Each of my notes now has a raised hand at the top. Pick the points you have heard enough of, add a reply if you like, and I stop raising them on every screen and in the emailed report, even as their figures change. Settings, under Ebenezer, lists them and can bring any back.
- **Perks:** Each card now has a discount icon that opens its perks. It lists its rewards, lounge visits, milestones and other perks, each with an icon, and links to the page they came from. With an AI model connected, it reads that page and gives a shorter, plainer list; without one, I pick the perks out by rule.
- **Tell Me, For Cards:** Add a card now opens with the same "Tell me / Fill a form" switch as adding a row. Say the card in a line, see what I read, then add it or carry it into the form.
- **Card Statements:** Upload a statement on Credit Cards takes a card's statement as a PDF and fills the card in from it: bank, card, statement date, total, due days and limit. The file is read on your device. A switch on the card form brings its spends in too, opening the Expenses import with them ready.
- **Matching Many At Once:** When several values in an import still need a match, one row at the top sets all of them, including to blank.
- **Undo An Import:** Open an import from Recent Imports on Data to see only the rows it added, and take them all out with Undo Import. The message after an import offers Undo too.
- **Change Or Remove Many Rows:** Tick rows on Data to set a field on all of them at once, or remove them together.
- **Read And Read Later:** Mark a news story read or save it for later, each person for themselves. News opens on what is unread, opening a story marks it read, and Mark All Read clears the filter in view, with an undo.
- **Ebenezer's Read:** After each news run, a short paragraph on what the stories worth reading mean for your holdings, on News and Today, with what the model was sent one tap away. Written only when AI is allowed everywhere.
- **How Much AI:** Each portfolio picks one of three levels under Settings, Ebenezer: No AI, Only When I Ask, or Everywhere. A list shows what each part of the app does at that level, and What Ebenezer Sees says when nothing was sent.
- **Private By Design:** A chip above your name opens the four ways your data is kept and the one thing I can't protect you from. A new portfolio's setup shows them before it asks how I should talk.
- **Version:** The version shows under the name in the side rail and at the foot of your account page, with a link to what changed.
- **API Access:** Read your net worth, holdings, spends, news and my note from your own scripts and dashboards. It is off until you turn it on under your name, with read-only tokens that reach only the portfolios you pick. Changing your password revokes every token. See the API reference in the docs.
- **Tell Me A Row:** Add by hand opens on a chat. Say the thing in a line, see the row I'd add, and add it in one tap or change it with another line; the form is one tap away. It needs an AI model, and without one the form opens as before.
- **Bullion, What You Paid:** The form says what the metal alone is worth today as you type, and why a piece that cost more than its metal shows a loss. If you don't know what you paid, give the metal's rate that day and I work out the metal's cost.

### Changed

- **More Motion:** The Future's three bars now draw themselves out from today, the blocks of "Where the money sits" pop in as the map comes into view, and the ghost you pick gives a small hop. None of it moves if your device asks for reduced motion.
- **A Shorter Form For Your Own Sections:** The form asks for a name and how it is valued. Notes, the icon, the fields and where value and cost come from are folded under "Notes, icon and fields", already filled in.
- **A Card's Spends:** The receipt icon on a card opens the ledger at that card's spends since its last statement.
- **Suggestions From Your Ledger:** Once you have a few spends, the chat on Expenses suggests what you log most and asks about your own categories and cards.
- **Commas In Amounts:** Every amount field shows its commas once you leave it, and goes back to plain digits while you type.
- **A Better Looking Report:** The email uses my own typefaces where the mail app allows it, with names, amounts and percentages in bold. Its subject gives your net worth only when the report includes the Summary.
- **Open News From Today:** A story on Today now opens in a new tab when you click it, and is marked read as it is on the News page.
- **Messages At The Bottom On Phones:** The short messages that confirm an action, like "Saved", now appear at the bottom of the screen on a phone, above the navigation bar, and no longer wrap onto two lines.
- **Smoother Trends:** Playing through your spending now glides from week to week instead of stopping and starting, and begins the moment you press play.
- **Calmer Card Tiles:** Each card on Credit Cards now leads with the one thing to act on: the bill and its date with a Mark paid button, or "All paid" when nothing is due. Under the bar, one row called Details opens for the rest: what the card has spent this cycle and its terms. Opening it moves only that card.
- **The Site's Front Page:** Rebuilt as a walk through the app on sample screens that change as you scroll.
- **Notes Being Written:** While the model writes a note, its card says so and waits, where it used to show the phrasebook note and then swap it.
- **Private By Design:** The four promises are now four tiles.
- **Grouped Portfolios:** A new group asks how much AI it may use, starting at the most private level among its portfolios.
- **Pickers:** Segmented pickers are now connected buttons: the chosen one is a full pill, the rest keep small inner corners. On a phone the icon pickers put each icon over its label, all one width.
- **Dialogs:** A single form opens in a narrower dialog. The card form previews the card as you type and groups billing and where it stands. Report A Bug has two footer buttons in place of two wide boxes.
- **Phones:** A lone button fills its row, and a dialog's two buttons share one.
- **Tidy Up:** The model now writes its script from made-up rows shaped like yours, with every name and number swapped, so no real row leaves your browser. The step shows what it saw, what it wrote and what ran here, with the script a tap away.
- **Section Tiles:** Each says how its rows got there: imported, and when, or added by hand.

### Fixed

- **Deleting A Row:** Delete on a single row now asks first and names the row, as removing several rows already did. It used to delete at once.
- **Fields Of Your Own Section:** The bin beside each field no longer sits on top of the type picker's arrow.
- **Setup Tiles:** The steps under "A couple of things left to set up" no longer run into one another.
- **Card Terms Lookup:** It now reads the card's public page on paisabazaar.com, so it works without an AI model. The model is asked only when the card has no page there, and its answer is read even when it comes wrapped in words or writes "3.5% per month" for a number. A model that runs out of room gets one more try with more room.
- **Paying More Than The Statement:** A card refused to save when you had paid more than its last statement, which is what happens whenever you also pay off some of what you have spent since. It now saves, and the extra comes off what the card owes and off its next statement.
- **Statement Words On The Card Form:** The form now says which figure it wants in the statement's own words: the Closing Balance for the last statement, and only what you paid after the statement date, not the New Credits printed on it. It tells you so when what you paid is more than the statement.
- **When The Terms Lookup Fails:** It now offers "Upload a statement" right there, and says the statement is read in your browser and never sent anywhere.
- **Card Form Errors:** A refused card now reads as a sentence, like every other form.
- **Dialogs Without Buttons:** A dialog with no buttons at the bottom, like Upload a statement, has its bottom padding back.
- **Typing Straight Away:** The "Tell me" line has the cursor in it as soon as the dialog opens.
- **Summary Card On A Phone:** The small line beside a summary card's title now sits under the title on a phone, where a long one used to hang off the right edge.
- **Lengths Of Time:** My notes and answers say how long in years, months and days, where they used to give a bare count of days.
- **Stock Names:** A stock listed on both exchanges now always carries its NSE name and ticker, whatever your broker or BSE calls it. News is searched by that name too, so it is about the Indian company.
- **Lakh And Crore:** Amounts are written without a space, as in ₹9L and ₹1.19Cr.
- **Old News Dated As New:** News now comes from Bing News, and I read each story's own page for its date. A story older than your window, or one whose page states no date, is left out.
- **Imports:** A row that repeats one already there, with a field blank in one copy and filled in the other, fills the saved row in rather than being saved twice; a blank never wipes a value. Going back to match a column differently tidies the rows again.
- **Pasted Tables:** A copied sheet is read by its tabs whatever commas its cells hold, a stray quote no longer swallows the rows after it, two columns with one name both survive, and figures written like 1,450.50 match their field.
- **Report A Bug:** Open An Issue went to a repository address that does not exist; it now opens the right one.
- **Amounts As You Say Them:** 1.8L, 2 crore and 45k are read as numbers, and a figure I can't read is turned away when you save it, rather than counted as a cost nobody knows.
- **Security:** Built with Go 1.27.5, past new advisories in its standard library.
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
