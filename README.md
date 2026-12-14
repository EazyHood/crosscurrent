# Crosscurrent

[Open the live report](https://eazyhood.github.io/crosscurrent/) · [Recorded edition](#recorded-edition) · [Data terms and privacy](https://eazyhood.github.io/crosscurrent/terms.html)

A market reporter has a deadline and a tempting headline. There were 35 rising assets in dollars, but 82 in SOL. Did 47 losers suddenly turn into winners?

**Only 22 did.** The other 25 had been close to flat in dollars. Crosscurrent lets a reader follow the count back to each asset, check its Solana mint and pool, and see whether a stricter market-activity screen changes the result.

That finding describes one seven-day observation, dated below. Each new request recomputes the result. This project was created from scratch on 14 December 2026 for the Long Tail Analytics, Data & Media track by EazyHood, with coding and production assistance from OpenAI Codex.

## Run it

Use Node 20.11 or later. No installation, credentials, wallet, local data copy or paid service are required. The optional [environment example](.env.example) documents the preview port. All application code, type and artwork ship in `docs/`.

```sh
git clone https://github.com/EazyHood/crosscurrent.git
cd crosscurrent
npm test
npm start
```

Open [the local preview](http://127.0.0.1:8429/) in a current browser. Read the data terms and select **Agree & load report**. The example slider works entirely offline. The connected report uses public APIs and requires network access. The source server binds only to the loopback interface. The same folder deploys as a static GitHub Pages site.

- Choose 24 hours or 7 days. Both use the same market response. Each mint receives one vote.
- Select a count in the equation to see the matching rows. Choose any name for the calculation with extra decimal places, exact mint, first verified pool and external references. Values are rounded only for display.
- Compare all assets, active pools and deep pools. Toggle the stablecoin exclusion. Table search and sorting leave the report totals unchanged.
- Save a dated PNG or copy a source-credited summary for editorial review. These are aggregate findings. The app gives no execution or investing recommendation.

The offline tests cover arithmetic, neutral boundaries, missing data, ambiguous IDs, clock alignment, the side of the pool, provenance, range bounds, graphic geometry and control wiring. To check current API coverage with aggregate terminal output, review [the terms](https://eazyhood.github.io/crosscurrent/terms.html) and run `npm run check:live` once. That optional check requests the same public endpoints. It fails if it cannot verify even one market pool.

## Recorded edition

The observations below were captured from one browser session on **14 December 2026**. The SOL quote was updated at **16:52:52 UTC**. On-chain lookups ran from **16:53:44 through 16:53:46 UTC**. The numbers describe the sample at that time. They will change on a live run.

[Powered by Coingecko API](https://www.coingecko.com/en/api) · [On-chain data provided by GeckoTerminal](https://www.geckoterminal.com)

![Crosscurrent reading 22 sign switches among 95 assets in seven days](figures/report.jpg)

### The missing 25

The equation separates assets that crossed both edges of a ±0.10% neutral band from those that started inside it. The seven-day count is 35 already up, plus 22 reversals, plus 25 that left the flat band on the high side. That yields 82 rising assets in SOL. A common positive divisor preserves rank, so no asset needed to overtake another.

[Powered by Coingecko API](https://www.coingecko.com/en/api) · [On-chain data provided by GeckoTerminal](https://www.geckoterminal.com)

![35 plus 22 plus 25 produces 82, with drill-down to the ledger](figures/breakdown.jpg)

### The pool check

Of the 95 comparable assets, 81 had a verified first pool with the required measurements. Of the remaining 14, three were switches. In the active screen 12 of 42 switched. If only the eleven unknown non-switches passed, that would become 12/53. If only the three unknown switches passed, it would become 15/45. Those extremes span 22.6% to 33.3%. This is a missing-data bound. It does not forecast returns.

[Powered by Coingecko API](https://www.coingecko.com/en/api) · [On-chain data provided by GeckoTerminal](https://www.geckoterminal.com)

![Active pools and unknown-pool sensitivity, with a 22.6% to 33.3% range](figures/pools.jpg)

### A portable correction

The final screen also removes listed stablecoins. The 100 supplied listings shrink to 33 after removing two SOL references, three nonaligned records, 21 stablecoin matches, 32 observed pools below the floor and nine unverified pools. Eleven of these 33 switched over seven days and four of 33 switched over 24 hours. Both windows use the same reserve snapshot and 24-hour activity floor.

[Powered by Coingecko API](https://www.coingecko.com/en/api) · [On-chain data provided by GeckoTerminal](https://www.geckoterminal.com)

![Downloaded report graphic, with the filter, denominator, source times and attribution](figures/edition.png)

## How Coingecko API is used

[Market listings](https://docs.coingecko.com/reference/coins-markets) supply the first 100 market-cap-ordered entries of the Solana ecosystem category and both USD change windows, including SOL. Another request identifies the first 250 stablecoin listings by market cap. Membership is a transparent screen. There can be other stable and yield-bearing assets outside it. The [coin directory](https://docs.coingecko.com/reference/coins-list) supplies platform mappings by coin ID. Ticker text is never an identifier.

For dollar returns expressed as fractions, calculate `(1 + asset) / (1 + SOL) - 1`. Values strictly above +0.10% are up. Values strictly below −0.10% are down. All others are flat. A switch requires opposite non-flat directions. A missing quote or a nonpositive reference gross return cannot produce a ratio. An asset can have a quote in one window but lack the other. We report the denominator every time.

We reject mismatched source times beyond three minutes relative to SOL and quotes over 20 minutes old on intake. Source update times cannot rule out stale constituent trades. Returns describe global listings, including multichain assets. Filtering by a Solana pool does not turn global returns into on-chain prices.

## How Solana is used

Each eligible listing needs a unique Solana mint that decodes to 32 bytes. The app drops native and wrapped SOL, ambiguous mint matches and repeated coin IDs. It requests [token relationships](https://docs.coingecko.com/reference/tokens-data-contract-addresses) from GeckoTerminal’s public v2 Solana endpoint in batches of at most 25. It verifies network, mint, pool address, first relationship and base or quote side. Links lead to Solana Explorer and GeckoTerminal. A valid pool needs both nonnegative reserve and 24-hour volume.

|Screen|Minimum pool reserve|Minimum 24h pool volume|
|---|---:|---:|
|All assets|None|None|
|Active|$100,000|$50,000|
|Deep|$1,000,000|$250,000|

These are editorial thresholds. The first linked pool is one observation of activity. Missing or invalid observations remain unknown. Two mints may share a pool, so the report never sums reserves or volumes. The all-assets view keeps unknowns, the activity screens require evidence and show the resulting sensitivity. See [the reporting functions](docs/core.mjs) and [the request logic](docs/sources.mjs).

## Reliability and rights

A single report makes at most seven requests. Requests go directly from the browser without credentials. Changing a view never triggers another call. Repeated refreshes have a 90-second cooldown. An unavailable market feed blocks the calculation with a clear message. Incomplete pool batches keep the market comparison visible with a warning. A missing stablecoin list disables that control. The app uses no analytics, persistent cache or raw-data downloads.

The [MIT licence](LICENSE) covers original code and artwork. Newsreader, DM Sans and IBM Plex Mono have separate OFL notices under [fonts](docs/fonts/). Market and on-chain data belong to their providers and are governed by the [Coingecko API Terms](https://www.coingecko.com/en/api_terms). Any publication of a chart must retain both source credits. This tool is independent. Crypto markets are volatile and a pool snapshot cannot establish an executable price, suitability or safety.
