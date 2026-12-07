# predict_function.R -- Load the saved model and predict magnitude for a new location
predict_magnitude <- function(latitude, longitude, depth, model_path = "earthquake_model.rds") {
  b <- readRDS(model_path)
  cell <- paste(floor(latitude / 5), floor(longitude / 5))
  r <- b$region[match(cell, b$region$cell), ]
  known <- !is.na(r$n) & r$n >= 5
  if (!known) {
    return(list(predicted_magnitude = round(b$global_mean, 2), region_events = 0,
                note = "No seismic history for this region; returning global average magnitude."))
  }
  new <- data.frame(prior_n = r$n, prior_mean = r$mean_mag, prior_max = r$max_mag,
                    prior_major = r$n_major, depth = max(depth, 0))
  list(predicted_magnitude = round(unname(predict(b$model, new)), 2),
       region_events = r$n, region_max_magnitude = r$max_mag,
       region_share_m7_plus = round(r$n_major / r$n, 3),
       note = "Expected magnitude of the next M5+ quake in this 5-degree region.")
}
