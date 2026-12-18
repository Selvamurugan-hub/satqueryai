import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from backend.app.core.audit import write_audit_log
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.limiter import limiter
from backend.app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from backend.app.models.analysis import User
from backend.app.schemas.analysis import LoginResponse, UserMeResponse

router = APIRouter(prefix="/auth", tags=["Authentication"])


def seed_demo_users(db: Session) -> None:
    """Seed demo analyst1 and admin1 accounts from .env passwords if configured."""
    seeds = [
        ("analyst1", settings.DEMO_ANALYST_PASSWORD, "analyst"),
        ("admin1", settings.DEMO_ADMIN_PASSWORD, "admin"),
    ]
    for username, raw_pw, role in seeds:
        if not raw_pw:
            continue
        existing = db.query(User).filter(User.username == username).first()
        if not existing:
            db.add(
                User(
                    id=str(uuid.uuid4()),
                    username=username,
                    password_hash=hash_password(raw_pw),
                    role=role,
                )
            )
    db.commit()


@router.post("/login", response_model=LoginResponse)
@limiter.limit(lambda: settings.RATE_LIMIT_LOGIN)
async def login(request: Request, db: Session = Depends(get_db)):
    """Authenticate with JSON or form username+password and return a JWT."""
    username: Optional[str] = None
    password: Optional[str] = None

    content_type = (request.headers.get("content-type") or "").lower()
    if "application/x-www-form-urlencoded" in content_type or "multipart/form-data" in content_type:
        form = await request.form()
        username = str(form.get("username") or "").strip()
        password = str(form.get("password") or "")
    else:
        try:
            body = await request.json()
            if isinstance(body, dict):
                username = str(body.get("username") or "").strip()
                password = str(body.get("password") or "")
        except Exception:
            pass

    if not username or not password:
        write_audit_log(db, request, "login_failure", "auth/login", "Missing credentials", username=username or "unknown")
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    user = db.query(User).filter(User.username == username).first()
    if not user or not verify_password(password, user.password_hash):
        write_audit_log(db, request, "login_failure", "auth/login", "Invalid credentials", username=username)
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    token = create_access_token(user_id=user.id, username=user.username, role=user.role)
    write_audit_log(db, request, "login_success", "auth/login", f"role={user.role}", user=user)
    return LoginResponse(
        access_token=token,
        token_type="bearer",
        role=user.role,
        username=user.username,
    )


@router.get("/me", response_model=UserMeResponse)
def auth_me(current_user: User = Depends(get_current_user)):
    """Return current authenticated user profile without sensitive fields."""
    return UserMeResponse(
        id=current_user.id,
        username=current_user.username,
        role=current_user.role,
    )
