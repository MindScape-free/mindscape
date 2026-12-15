"""Vercel FastAPI entry point; settings are server-only environment variables."""
from app.main import create_app

app = create_app()
