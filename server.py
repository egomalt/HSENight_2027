"""FastAPI backend for the Ночь Солянки demo."""

from pathlib import Path
import json

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles


ROOT = Path(__file__).resolve().parent
app = FastAPI(title="Ночь Солянки", docs_url=None, redoc_url=None)
app.mount("/assets", StaticFiles(directory=ROOT / "assets"), name="assets")


@app.get("/api/schedule")
def get_schedule():
    """Read the editable demo programme on each request."""
    data = json.loads((ROOT / "data" / "schedule.json").read_text(encoding="utf-8"))
    return JSONResponse(data, headers={"Cache-Control": "no-store"})


@app.get("/styles.css", include_in_schema=False)
def styles():
    return FileResponse(ROOT / "styles.css", media_type="text/css")


@app.get("/app.js", include_in_schema=False)
def script():
    return FileResponse(ROOT / "app.js", media_type="text/javascript")


@app.get("/favicon.svg", include_in_schema=False)
def favicon():
    return FileResponse(ROOT / "favicon.svg", media_type="image/svg+xml")


@app.get("/", include_in_schema=False)
@app.get("/game", include_in_schema=False)
@app.get("/schedule", include_in_schema=False)
@app.get("/about", include_in_schema=False)
def page():
    return FileResponse(ROOT / "index.html", media_type="text/html")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("server:app", host="127.0.0.1", port=8000, reload=True)
