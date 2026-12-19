from pydantic import BaseModel, EmailStr, Field
from typing import Optional, Any, Literal

class LoginIn(BaseModel):
    email: EmailStr
    password: str

class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str
    role: str = "staff"

class UserUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[EmailStr] = None
    password: Optional[str] = None
    active: Optional[bool] = None

class SiteCreate(BaseModel):
    name: str
    location: str = ""
    description: str = ""

class SiteUpdate(BaseModel):
    name: Optional[str] = None
    location: Optional[str] = None
    description: Optional[str] = None

class AssignmentCreate(BaseModel):
    site_id: str
    staff_id: str
    title: str
    due_date: str = ""

class AssignmentUpdate(BaseModel):
    site_id: Optional[str] = None
    staff_id: Optional[str] = None
    title: Optional[str] = None
    due_date: Optional[str] = None
    status: Optional[Literal["assigned", "in_progress", "completed", "cancelled"]] = None

class InspectionUpdate(BaseModel):
    version: int
    notes: Optional[str] = None
    checklist: Optional[dict[str, Any]] = None
    status: Optional[Literal["draft", "submitted"]] = None
    photo_data: Optional[str] = None
    clear_photo: bool = False

class InspectionCreate(BaseModel):
    assignment_id: str
    notes: str = ""
    checklist: dict[str, Any] = Field(default_factory=dict)
    status: Literal["draft", "submitted"] = "draft"
    photo_data: Optional[str] = None

class SyncOperation(BaseModel):
    operation_id: str
    entity: str = "inspection"
    entity_id: str
    base_version: int = 0
    data: dict[str, Any]

class SyncPush(BaseModel):
    operations: list[SyncOperation]

class ResolveConflict(BaseModel):
    resolution: str
    note: str = ""
