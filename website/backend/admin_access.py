"""Administrator access uses the site's regular account session."""

import os

from fastapi import HTTPException, Request

from .accounts import LOCAL_ADMIN_EMAIL, check_csrf, current_user, local_admin_available


def admin_emails(request: Request) -> set[str]:
    allowed = {
        email.strip().casefold()
        for email in os.getenv("SOLYANKA_ADMIN_EMAILS", "").split(",")
        if email.strip()
    }
    if local_admin_available(request):
        allowed.add(LOCAL_ADMIN_EMAIL)
    return allowed


def lead_emails():
    return {email.strip().casefold() for email in os.getenv("SOLYANKA_LEAD_EMAILS", "").split(",") if email.strip()}


def workspace_user(request: Request, allowed):
    user = current_user(request)
    if not user["email_verified"] or user["email"] not in allowed:
        raise HTTPException(403, "У этого аккаунта нет доступа к разделу.")
    if request.method not in {"GET", "HEAD"}:
        check_csrf(request, user)
    return user


def require_lead(request: Request):
    return workspace_user(request, admin_emails(request) | lead_emails())


def require_admin(request: Request):
    return workspace_user(request, admin_emails(request))
