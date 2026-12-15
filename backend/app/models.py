from typing import Annotated, Literal
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Key = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9_-]{1,80}$")]
Target = Literal["screen", "chat", "feature"]
class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")

class AgentConfig(Strict):
    name: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=500)
    instruction: str = Field(min_length=1, max_length=6000)
    model: Key
    credential_source: Literal["server", "user"] = "server"
    tools: list[Key] = Field(default_factory=list, max_length=8)
    skills: list[Key] = Field(default_factory=list, max_length=8)
    mcp: list[Key] = Field(default_factory=list, max_length=4)
    sub_agents: list[UUID] = Field(default_factory=list, max_length=4)
    enabled: bool = False
    access: Literal["authenticated", "admin"] = "admin"
    timeout_seconds: int = Field(default=90, ge=5, le=300)
    max_model_calls: int = Field(default=4, ge=1, le=12)
    max_output_tokens: int = Field(default=2048, ge=128, le=8192)
    temperature: float = Field(default=0.3, ge=0, le=1)
    output_format: Literal["text", "json"] = "text"

class Mapping(Strict):
    agent_id: UUID
    target_type: Target
    target_id: Key
    priority: int = Field(default=0, ge=0, le=1000)
    enabled: bool = True
    context: str = Field(default="", max_length=1000)

class RunInput(Strict):
    agent_id: UUID | None = None
    target_type: Target
    target_id: Key
    session_id: str = Field(min_length=1, max_length=200, pattern=r"^[a-zA-Z0-9_.:-]+$")
    input: str = Field(min_length=1, max_length=10000)
    context: str = Field(default="", max_length=2000)
    history_context: str = Field(default="", max_length=4000)

class TestInput(Strict):
    input: str = Field(min_length=1, max_length=10000)
