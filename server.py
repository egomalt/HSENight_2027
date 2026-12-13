"""FastAPI backend for the Ночь Солянки demo."""

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from website.backend.accounts import router as accounts_router
from website.backend.activity_bookings import router as activity_bookings_router
from website.backend.admin_accounts import router as admin_accounts_router
from website.backend.applications import router as applications_router
from website.backend.roster import router as roster_router
from website.backend.schedule import public_schedule, router as schedule_router
from website.backend.storage import init_db
from website.backend.tickets import router as tickets_router


ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
app = FastAPI(title="Ночь Солянки", docs_url=None, redoc_url=None)
init_db()
app.include_router(accounts_router)
app.include_router(tickets_router)
app.include_router(activity_bookings_router)
app.include_router(admin_accounts_router)
app.include_router(applications_router)
app.include_router(schedule_router)
app.include_router(roster_router)
app.mount("/assets", StaticFiles(directory=DIST / "assets", check_dir=False), name="assets")


@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/schedule")
def get_schedule():
    """Read the editable demo programme on each request."""
    return JSONResponse(public_schedule())


@app.get("/admin", include_in_schema=False)
@app.get("/admin.html", include_in_schema=False)
def admin_page():
    return FileResponse(DIST / "admin.html", headers={"Cache-Control": "no-store"})


@app.get("/favicon.svg", include_in_schema=False)
def favicon():
    return FileResponse(DIST / "favicon.svg", media_type="image/svg+xml")


@app.get("/wardrobe-preview.html", include_in_schema=False)
def wardrobe_preview():
    return FileResponse(DIST / "wardrobe-preview.html", media_type="text/html")


@app.get("/", include_in_schema=False)
@app.get("/preview/ticket", include_in_schema=False)
@app.get("/game", include_in_schema=False)
@app.get("/schedule", include_in_schema=False)
@app.get("/about", include_in_schema=False)
@app.get("/help", include_in_schema=False)
@app.get("/register", include_in_schema=False)
@app.get("/login", include_in_schema=False)
@app.get("/account", include_in_schema=False)
@app.get("/account/profile", include_in_schema=False)
@app.get("/account/activities", include_in_schema=False)
@app.get("/verify", include_in_schema=False)
@app.get("/forgot-password", include_in_schema=False)
@app.get("/reset-password", include_in_schema=False)
def page():
    return FileResponse(DIST / "index.html", media_type="text/html")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("server:app", host="127.0.0.1", port=3000, reload=True)
