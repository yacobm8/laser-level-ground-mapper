# GroundMap

A phone-first field tool for mapping garden levels with a rotating laser and receiver. It is built with plain HTML, CSS, and JavaScript and has no runtime dependencies.

## What it does

- Traces a rectilinear perimeter, including L-shaped gardens
- Adds interior measurements from any existing point
- Converts ground-to-laser readings into relative ground heights
- Draws an interactive 3D surface and a heatmap
- Calculates cut/fill for a level finish or a chosen drainage slope
- Autosaves in the browser
- Exports and imports complete JSON project backups
- Exports measurements and setting-out guidance as CSV
- Works offline after the first visit

## Measurement convention

Keep the rotating laser fixed for the entire survey. Enter the vertical distance from the ground to the laser plane in millimetres. The first point is the relative height datum:

```text
ground elevation = first receiver reading - current receiver reading
```

A smaller receiver reading therefore means higher ground.

## Run locally

Serve the folder with any static web server, then open `index.html` through that server. For example, if Python is installed:

```powershell
python -m http.server 8080
```

Then visit `http://localhost:8080`.

## Test

```powershell
npm test
```

## Deploy to Vercel

Import this repository into Vercel. No framework preset or build command is required; the project is a static site.

## Data and privacy

Projects are stored only in the browser's local storage unless the user downloads a backup. No survey data is sent to a server by the app.
