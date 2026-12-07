# SeismoScope M5+

**Interactive Global Regional Earthquake Magnitude Expectation Observatory**  
Built by Brian Clark ([@BclarkCodes](https://github.com/BclarkCodes))

**Live App:** [https://bclarkcodes.github.io/seismoscope-m5/](https://bclarkcodes.github.io/seismoscope-m5/)

---

## Overview

SeismoScope M5+ is an interactive browser-based front end for a linear regression model trained on **75,075** USGS M5.0+ earthquakes (1950–2014) and evaluated on **18,890** held-out earthquakes (2015–2026) across **598** 5-degree global seismic grid cells.

The exact fitted coefficients and 598-region lookup table from R (`earthquake_model.rds`) are exported to [`data/model_bundle.json`](data/model_bundle.json) so inference runs deterministically client-side with zero backend cold starts.

## Model & Honest Diagnostics

```r
lm(mag ~ log1p(prior_n) + prior_mean + prior_max + log1p(prior_major) + log1p(depth))
```

| Metric (18,890 test events, 2015–2026) | Model | Train Mean Baseline (5.40) |
|---|---|---|
| **RMSE** | **0.401** | 0.410 |
| **MAE** | **0.290** | — |
| **R²** | **0.009** | 0 |

- **Leak-free temporal feature engineering:** For every quake, `prior_n`, `prior_mean`, `prior_max`, and `prior_major` are computed strictly from earlier events in the same 5-degree cell (`floor(lat/5), floor(lon/5)`). Cells with fewer than 5 events fall back to the global training mean (`5.39`).
- **Scope:** Because `R² = 0.009`, this tool provides a **regional baseline expectation** rather than predicting a specific future earthquake.

## Features

- **Area / City Lookup & Local Seismic Report:** Enter any city, state, or ZIP code (e.g. `Vicksburg, MS`, `Seattle, WA`, `Tokyo`) or click **Near Me** to jump to your area, compute the next expected M5+ magnitude, locate the nearest active 5-degree M5+ zone if your local cell has `<5` historical events, and view recent M2.5+ USGS earthquakes within 500 km.
- **Click-Anywhere Global 5° Grid Map (Leaflet):** Inspect any of the 598 active seismic cells or click anywhere on Earth.
- **Depth Sensitivity Curve (0–700 km):** Live SVG plot showing how depth shifts the regional expectation (`−0.01271 · log1p(depth)`).
- **1-Click Fault Zone Presets:** Tohoku, Los Angeles, Santiago, Kathmandu, and Equatorial Atlantic.
- **Live USGS M5.0+ Comparison:** Fetches the latest M5.0+ earthquakes from `earthquake.usgs.gov` so you can compare real observed magnitudes against the regional expectation.

## Project Structure

- `index.html`, `css/styles.css`, `js/app.js`, `js/predictor.js` — Client-side observatory & exact inference engine
- `data/model_bundle.json` — Exported R linear model coefficients, diagnostics, and 598-region lookup table
- `r-reference/` — Original R training, prediction, Plumber REST API, and Shiny scripts (`train_model.R`, `predict_function.R`, `plumber.R`, `app.R`)
- `tests/test_predictor.mjs` — Automated Node.js test suite verifying exact parity with `earthquake_model.rds`

## Local Verification

```bash
node tests/test_predictor.mjs
```
