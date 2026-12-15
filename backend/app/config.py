import json
import os
from dataclasses import dataclass, field

@dataclass(frozen=True)
class Settings:
    supabase_url: str = field(default_factory=lambda: os.environ["SUPABASE_URL"].rstrip("/"))
    service_key: str = field(default_factory=lambda: os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    admin_ids: frozenset[str] = field(default_factory=lambda: frozenset(x.strip() for x in os.getenv("ADMIN_USER_IDS", "").split(",") if x.strip()))
    origins: list[str] = field(default_factory=lambda: [x.strip() for x in os.getenv("AGENT_ALLOWED_ORIGINS", "").split(",") if x.strip()])
    models: dict[str, str] = field(default_factory=lambda: json.loads(os.getenv("AGENT_MODELS", '{"gemini-flash":"gemini-2.5-flash"}')))
    max_concurrent: int = field(default_factory=lambda: int(os.getenv("AGENT_MAX_CONCURRENT", "8")))
    rpm: int = field(default_factory=lambda: int(os.getenv("AGENT_REQUESTS_PER_MINUTE", "10")))

    publishable_key: str = field(default_factory=lambda: os.getenv('SUPABASE_ANON_KEY',os.getenv('SUPABASE_PUBLISHABLE_KEY','')))
