"""FastAPI backend for the Ночь Солянки demo."""

from pathlib import Path
import json

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles


ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
app = FastAPI(title="Ночь Солянки", docs_url=None, redoc_url=None)
app.mount("/assets", StaticFiles(directory=DIST / "assets", check_dir=False), name="assets")


@app.get("/api/schedule")
def get_schedule():
    """Read the editable demo programme on each request."""
    data = json.loads((ROOT / "website" / "data" / "schedule.json").read_text(encoding="utf-8"))
    return JSONResponse(data, headers={"Cache-Control": "no-store"})


@app.get("/favicon.svg", include_in_schema=False)
def favicon():
    return FileResponse(DIST / "favicon.svg", media_type="image/svg+xml")


@app.get("/wardrobe-preview.html", include_in_schema=False)
def wardrobe_preview():
    return FileResponse(DIST / "wardrobe-preview.html", media_type="text/html")


@app.get("/", include_in_schema=False)
@app.get("/game", include_in_schema=False)
@app.get("/schedule", include_in_schema=False)
@app.get("/about", include_in_schema=False)
def page():
    return FileResponse(DIST / "index.html", media_type="text/html")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("server:app", host="127.0.0.1", port=3000, reload=True)
