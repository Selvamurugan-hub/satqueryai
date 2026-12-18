import datetime
import hashlib
from typing import Optional

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.models.analysis import ApiKey


def hash_api_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def require_api_key(
    x_api_key: Optional[str] = Header(default=None, alias="X-API-Key"),
    db: Session = Depends(get_db),
) -> Optional[ApiKey]:
    """
    Validate X-API-Key when ENFORCE_API_KEY=true.
    When ENFORCE_API_KEY=false (default), allow requests through cleanly.
    """
    if not settings.ENFORCE_API_KEY:
        return None

    if not x_api_key:
        raise HTTPException(status_code=401, detail="Missing X-API-Key header.")

    key_hash = hash_api_key(x_api_key.strip())
    record = db.query(ApiKey).filter(ApiKey.key_hash == key_hash, ApiKey.revoked == 0).first()
    if not record:
        raise HTTPException(status_code=403, detail="Invalid or revoked API key.")

    record.last_used_at = datetime.datetime.now(datetime.timezone.utc)
    db.commit()
    return record
