"""Administrator access uses the site's regular account session."""

import os

from fastapi import HTTPException, Request

from .accounts import LOCAL_ADMIN_EMAIL, check_csrf, current_user, local_admin_available


def require_admin(request: Request):
    user = current_user(request)
    allowed = {
        email.strip().casefold()
        for email in os.getenv("SOLYANKA_ADMIN_EMAILS", "").split(",")
        if email.strip()
    }
    if local_admin_available(request):
        allowed.add(LOCAL_ADMIN_EMAIL)
    if not user["email_verified"] or user["email"] not in allowed:
        raise HTTPException(403, "Админка доступна только администраторам с подтверждённой почтой.")
    if request.method not in {"GET", "HEAD"}:
        check_csrf(request, user)
    return user
