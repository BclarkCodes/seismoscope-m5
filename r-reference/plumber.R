# plumber.R -- REST API for the earthquake magnitude model
source("predict_function.R")

#* Health check
#* @get /health
function() list(status = "ok")

#* Predict the expected magnitude of the next M5+ quake near a location
#* @param latitude  Latitude (-90 to 90)
#* @param longitude Longitude (-180 to 180)
#* @param depth     Depth in km (>= 0)
#* @serializer json list(auto_unbox = TRUE)
#* @get /predict
function(latitude, longitude, depth = 30, res) {
  lat <- suppressWarnings(as.numeric(latitude)); lon <- suppressWarnings(as.numeric(longitude))
  dep <- suppressWarnings(as.numeric(depth))
  if (anyNA(c(lat, lon, dep)) || abs(lat) > 90 || abs(lon) > 180) {
    res$status <- 400
    return(list(error = "latitude (-90..90), longitude (-180..180) and depth must be numeric"))
  }
  predict_magnitude(lat, lon, dep)
}
