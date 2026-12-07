# train_model.R -- Train and save the earthquake magnitude regression model
# Dataset: USGS earthquake catalog, M5.0+ events 1827-2026 (earthquake1826_2026.csv)
# Goal: predict the magnitude of the NEXT M5+ earthquake in a region, using the
#       region's seismic history plus the event depth (regression with lm()).
set.seed(631)

q <- read.csv("earthquake1826_2026.csv", stringsAsFactors = FALSE)
cat("Rows in raw file:", nrow(q), "\n")

# ---- Clean ----
q <- subset(q, type == "earthquake" & !is.na(depth))      # real quakes with depth
q$time  <- as.POSIXct(substr(q$time, 1, 19), tz = "UTC", format = "%Y-%m-%d %H:%M:%S")
q$year  <- as.integer(format(q$time, "%Y"))
q       <- subset(q, year >= 1950)                         # modern catalog
q       <- q[order(q$time), ]
q$depth <- pmax(q$depth, 0)
q$cell  <- paste(floor(q$latitude / 5), floor(q$longitude / 5))   # 5-degree grid cell

# ---- Feature engineering: history of the cell BEFORE each event (no leakage) ----
q$prior_n <- q$prior_mean <- q$prior_max <- q$prior_major <- NA_real_
for (ix in split(seq_len(nrow(q)), q$cell)) {
  m <- q$mag[ix]; n <- seq_along(ix) - 1
  q$prior_n[ix]     <- n
  q$prior_mean[ix]  <- ifelse(n > 0, (cumsum(m) - m) / n, NA)
  q$prior_max[ix]   <- c(NA, cummax(m)[-length(m)])
  q$prior_major[ix] <- cumsum(m >= 7) - (m >= 7)
}
q <- subset(q, prior_n >= 5)
cat("Rows used for modelling:", nrow(q), "\n\n")

# ---- Chronological split: train on quakes before 2015, test on 2015 onward ----
train <- subset(q, year < 2015)
test  <- subset(q, year >= 2015)
cat("Train:", nrow(train), " Test:", nrow(test), "\n\n")

# ---- Regression ----
model <- lm(mag ~ log1p(prior_n) + prior_mean + prior_max + log1p(prior_major) + log1p(depth),
            data = train)
print(summary(model))

# ---- Evaluate on future (held-out) quakes ----
pred <- predict(model, newdata = test)
rmse <- sqrt(mean((test$mag - pred)^2)); mae <- mean(abs(test$mag - pred))
base <- sqrt(mean((test$mag - mean(train$mag))^2))
r2   <- 1 - sum((test$mag - pred)^2) / sum((test$mag - mean(test$mag))^2)
cat(sprintf("\nTest RMSE: %.3f | MAE: %.3f | R^2: %.4f | corr(pred, actual): %.3f\n",
            rmse, mae, r2, cor(pred, test$mag)))
cat(sprintf("Baseline RMSE (always predict train mean %.2f): %.3f\n", mean(train$mag), base))

# ---- Region lookup table from the full catalog (used at prediction time) ----
region <- do.call(rbind, lapply(split(q, q$cell), function(d) data.frame(
  cell = d$cell[1], n = nrow(d), mean_mag = mean(d$mag), max_mag = max(d$mag),
  n_major = sum(d$mag >= 7))))
bundle <- list(model = model, region = region, global_mean = mean(q$mag),
               test_metrics = c(rmse = rmse, mae = mae, r2 = r2, baseline_rmse = base))
saveRDS(bundle, "earthquake_model.rds")
cat("Saved model bundle to earthquake_model.rds (", nrow(region), "regions )\n")
