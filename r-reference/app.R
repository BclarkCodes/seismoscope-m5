# app.R -- Shiny front end for the earthquake magnitude model
# Uses predict_magnitude() from predict_function.R and the saved earthquake_model.rds bundle.
library(shiny)
source("predict_function.R")

bundle <- readRDS("earthquake_model.rds")
m <- bundle$test_metrics

presets <- list(
  "Tohoku, Japan"           = c(38.3, 142.4, 29),
  "Los Angeles, California" = c(34.0, -118.2, 10),
  "Santiago, Chile"         = c(-33.4, -70.7, 60),
  "Kathmandu, Nepal"        = c(28.2, 85.3, 15),
  "Tokyo, Japan"            = c(35.7, 139.7, 40)
)

ui <- fluidPage(
  titlePanel("Earthquake Magnitude Predictor"),
  p("Expected magnitude of the next M5+ earthquake in a 5-degree region, from the region's",
    "seismic history (USGS catalog, 1950-2026) and the event depth."),
  sidebarLayout(
    sidebarPanel(
      selectInput("preset", "Quick pick", choices = c("Custom", names(presets)), selected = "Tohoku, Japan"),
      numericInput("lat", "Latitude (-90 to 90)", value = 38.3, min = -90, max = 90, step = 0.1),
      numericInput("lon", "Longitude (-180 to 180)", value = 142.4, min = -180, max = 180, step = 0.1),
      numericInput("depth", "Depth (km)", value = 29, min = 0, step = 1),
      actionButton("go", "Predict", class = "btn-primary")
    ),
    mainPanel(
      h3(textOutput("headline")),
      tableOutput("details"),
      textOutput("note"),
      hr(),
      h4("Model test performance (2015-2026 held-out quakes)"),
      p(sprintf("RMSE %.3f | MAE %.3f | R^2 %.4f | baseline RMSE %.3f | %d regions",
                m[["rmse"]], m[["mae"]], m[["r2"]], m[["baseline_rmse"]], nrow(bundle$region)))
    )
  )
)

server <- function(input, output, session) {
  observeEvent(input$preset, {
    v <- presets[[input$preset]]
    if (!is.null(v)) {
      updateNumericInput(session, "lat", value = v[1])
      updateNumericInput(session, "lon", value = v[2])
      updateNumericInput(session, "depth", value = v[3])
    }
  })

  result <- eventReactive(input$go, {
    validate(
      need(is.numeric(input$lat) && !is.na(input$lat) && abs(input$lat) <= 90, "Latitude must be between -90 and 90."),
      need(is.numeric(input$lon) && !is.na(input$lon) && abs(input$lon) <= 180, "Longitude must be between -180 and 180."),
      need(is.numeric(input$depth) && !is.na(input$depth) && input$depth >= 0, "Depth must be 0 km or more.")
    )
    predict_magnitude(input$lat, input$lon, input$depth)
  }, ignoreNULL = FALSE)

  output$headline <- renderText(sprintf("Predicted magnitude: %.2f", result()$predicted_magnitude))
  output$details <- renderTable({
    r <- result()
    data.frame(
      Measure = c("Events in region (M5+)", "Largest recorded magnitude", "Share of events M7+"),
      Value   = c(format(r$region_events, big.mark = ","),
                  if (is.null(r$region_max_magnitude)) "-" else format(r$region_max_magnitude),
                  if (is.null(r$region_share_m7_plus)) "-" else sprintf("%.1f%%", 100 * r$region_share_m7_plus))
    )
  })
  output$note <- renderText(result()$note)
}

shinyApp(ui, server)
