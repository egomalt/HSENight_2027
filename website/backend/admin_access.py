"""Administrator access uses the site's regular account session."""

from fastapi import HTTPException, Request

from .accounts import admin_emails, check_csrf, current_user, lead_emails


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
