---
id: api
title: API
---

# API

A read-only HTTP API for scripts and dashboards. It returns JSON, it is versioned under `/api/v1`, and it is off until each person turns it on for their own account.

## Turning It On

Open the Admin screen, under your name, and open **API Access**.

1. Turn on **Let tokens read my portfolios** and confirm the warning.
2. Choose **New token**, name it, pick the portfolios it may read and, optionally, its last day.
3. Copy the token. It is shown once; only its SHA-256 hash is stored.

Turning the switch off refuses every token on the account at once. The tokens are kept, and work again when the switch is turned back on. **Revoke** deletes one token for good. Changing your password deletes all of them, so make new ones afterwards.

## Authentication

Send the token in the `Authorization` header of every request.

```bash
curl -H "Authorization: Bearer ebz_..." https://ebenezer.example.com/api/v1/portfolios
```

A token starts with `ebz_`. A session cookie is not accepted on `/api/v1`, and a token is not accepted anywhere else.

## Conventions

- **Methods:** `GET` only. Anything else returns `405`.
- **Money:** Plain numbers in the portfolio's currency, not rounded.
- **Rates:** `xirr`, `benchmarkXirr` and `return` are fractions, so `0.124` is 12.4%. A rate that cannot be worked out yet is `null`.
- **Dates:** A day is `YYYY-MM-DD`. A moment is RFC 3339.
- **Portfolios:** Named in the path by `slug`, as listed by `/api/v1/portfolios`. The slug changes when the portfolio is renamed.
- **Limits:** 120 requests a minute for each token.

## Endpoints

### List Portfolios

`GET /api/v1/portfolios`

The portfolios the token can read: those picked for it that its owner can still open.

```json
{
  "portfolios": [
    { "id": "5f0c1c1e-8a55-4c0e-9d6b-2f3f6f6b0a11", "slug": "household", "name": "Household", "currency": "INR" }
  ]
}
```

### Summary

`GET /api/v1/portfolios/{slug}/summary`

```json
{
  "portfolio": "household",
  "currency": "INR",
  "asOf": "2026-12-11T19:40:12+05:30",
  "pricedOn": "2026-12-10",
  "netWorth": 6930000,
  "assets": 10050000,
  "owed": 3120000,
  "invested": 7637000,
  "gain": 2413000,
  "xirr": 0.124,
  "benchmark": "Nifty 50",
  "benchmarkXirr": 0.117,
  "sections": [
    { "name": "Stocks", "kind": "stocks", "value": 4120000, "invested": 3890000, "gain": 230000, "xirr": 0.094, "counted": true },
    { "name": "Loans", "kind": "loans", "value": -3120000, "invested": 0, "gain": null, "xirr": null, "counted": true }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `asOf` | When the figures were worked out. |
| `pricedOn` | The latest day a market price was used, or `null` when nothing is priced from the market. |
| `netWorth` | `assets` less `owed`. |
| `owed` | Loans and what is outstanding on credit cards. |
| `invested` | What was put in, across counted sections. |
| `gain` | `assets` less `invested`, leaving out holdings whose cost is not known. |
| `xirr` | The yearly rate across everything owned. |
| `benchmarkXirr` | The same money on the same days in the `benchmark` index. |
| `sections[].value` | Negative for a section that is owed. |
| `sections[].counted` | `false` for a section left out of net worth. |

### Holdings

`GET /api/v1/portfolios/{slug}/holdings`

Every holding and row that carries a value, across all sections.

```json
{
  "portfolio": "household",
  "currency": "INR",
  "asOf": "2026-12-11T19:40:12+05:30",
  "holdings": [
    {
      "section": "Stocks",
      "kind": "stocks",
      "name": "HDFC Bank",
      "isin": "INE040A01034",
      "quantity": 700,
      "price": 1728.5,
      "value": 1209950,
      "cost": 980000,
      "gain": 229950,
      "return": 0.2346,
      "xirr": 0.112
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `isin`, `quantity` | Present only for holdings that have them. |
| `price` | The latest price for one unit, or `null` when the holding has none. |
| `cost` | What was paid, or `null` when it is not known or the row is something owed. |
| `gain`, `return` | `value` less `cost`, and that as a fraction of `cost`; `null` without a cost. |
| `value` | Negative for something owed. |

### Expenses

`GET /api/v1/portfolios/{slug}/expenses?month=YYYY-MM`

Spends for one month by category, largest first, and where each card stands today. `month` defaults to the current month.

```json
{
  "portfolio": "household",
  "currency": "INR",
  "month": "2026-12",
  "total": 48250,
  "count": 37,
  "categories": [
    { "name": "Groceries", "total": 18200, "count": 14 },
    { "name": "", "total": 950, "count": 2 }
  ],
  "cards": [
    { "name": "Regalia", "bank": "HDFC Bank", "outstanding": 31200, "billed": 12400, "due": "2026-12-28", "limit": 500000 }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `categories[].name` | Empty for spends with no category. |
| `cards[].outstanding` | Everything owed on the card: `billed` plus spends since the last statement. |
| `cards[].billed` | What is still unpaid from the last statement. |
| `cards[].due` | The day the last statement is due. |
| `cards[].limit` | The credit limit, or `null` when none is set. |

### News

`GET /api/v1/portfolios/{slug}/news?verdict=signal`

News that has been judged, newest first, over the portfolio's news window. `verdict` is optional; the usual values are `signal` and `humbug`.

```json
{
  "portfolio": "household",
  "items": [
    {
      "title": "HDFC Bank Q3 profit rises 9%",
      "link": "https://example.com/story",
      "source": "Example Times",
      "publishedAt": "2026-12-10T08:30:00Z",
      "about": ["HDFCBANK"],
      "verdict": "signal",
      "category": "results",
      "reason": "Earnings beat with stable margins."
    }
  ]
}
```

### Note

`GET /api/v1/portfolios/{slug}/note`

The note shown on Today, one line of text per entry.

```json
{
  "portfolio": "household",
  "asOf": "2026-12-11T19:40:12+05:30",
  "lines": [
    "What you own is worth 1.00 Cr against 76.37 L put in.",
    "You owe 31.20 L, 31% of what you own."
  ],
  "signoff": "Ebenezer is a sceptical accountant, not a licensed adviser. Check before you act."
}
```

## Errors

Every error is JSON with one `error` field.

```json
{ "error": "that token has ended; make a new one" }
```

| Status | When |
| --- | --- |
| `400` | A query value is malformed, such as `month`. |
| `401` | No token, an unknown or revoked token, a token past its last day, or API access turned off for the account. |
| `403` | The portfolio is not one the token was made to read. |
| `404` | No such portfolio or endpoint, or the token's owner can no longer open the portfolio. |
| `405` | Any method other than `GET`. |
| `429` | More than 120 requests in a minute from one token. |

## What Tokens Cannot Do

- **Write:** Nothing can be added, changed or deleted through the API.
- **Reach beyond their portfolios:** A token reads only the portfolios picked for it, and only while its owner is still on them.
- **Use the app's own API:** The routes the screens use accept a sign-in only.
- **Read settings or people:** Keys, passwords, emails, other people's names and instance settings are never returned.
- **Outlive the switch:** With API access off, every token on the account is refused.
