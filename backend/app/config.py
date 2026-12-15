import json
import os
from dataclasses import dataclass, field
from pathlib import Path

@dataclass(frozen=True)
class Settings:
    supabase_url: str = field(default_factory=lambda: os.environ["SUPABASE_URL"].rstrip("/"))
    service_key: str = field(default_factory=lambda: os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    admin_ids: frozenset[str] = field(default_factory=lambda: frozenset(x.strip() for x in os.getenv("ADMIN_USER_IDS", "").split(",") if x.strip()))
    data_dir: Path = field(default_factory=lambda: Path(os.getenv("AGENT_DATA_DIR", "./data")).resolve())
    origins: list[str] = field(default_factory=lambda: [x.strip() for x in os.getenv("AGENT_ALLOWED_ORIGINS", "").split(",") if x.strip()])
    models: dict[str, str] = field(default_factory=lambda: json.loads(os.getenv("AGENT_MODELS", '{"gemini-flash":"gemini-2.5-flash"}')))
    mcp: dict = field(default_factory=lambda: json.loads(os.getenv("AGENT_MCP", "{}")))
    max_concurrent: int = field(default_factory=lambda: int(os.getenv("AGENT_MAX_CONCURRENT", "8")))
    rpm: int = field(default_factory=lambda: int(os.getenv("AGENT_REQUESTS_PER_MINUTE", "10")))
    session_retention_days: int = field(default_factory=lambda: max(1, min(365, int(os.getenv("AGENT_SESSION_RETENTION_DAYS", "30")))))
