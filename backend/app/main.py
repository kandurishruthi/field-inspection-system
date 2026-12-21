import os, uuid, base64, binascii
from datetime import date, datetime, timezone
from pathlib import Path
from fastapi import FastAPI, Depends, HTTPException
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import select, func
from .database import Base, engine, get_db
from .models import User, Site, Assignment, Inspection, SyncEvent, Conflict
from .schemas import LoginIn, UserCreate, UserUpdate, SiteCreate, SiteUpdate, AssignmentCreate, AssignmentUpdate, InspectionCreate, InspectionUpdate, SyncPush, ResolveConflict
from .security import hash_password, verify_password, create_token, current_user, require_role

app = FastAPI(title="Field Inspection API", version="1.0.0", description="Offline-first inspection management API")
UPLOAD_DIR = Path(__file__).resolve().parent.parent / "uploads"
MAX_PHOTO_BYTES = 3 * 1024 * 1024
origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173 ,https://field-inspection-system-x5ze.vercel.app").split(",")
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

def save_inspection_photo(photo_data: str) -> str:
    header, separator, encoded = photo_data.partition(",")
    extensions = {"data:image/jpeg;base64": ".jpg", "data:image/png;base64": ".png", "data:image/webp;base64": ".webp"}
    extension = extensions.get(header.lower())
    if not separator or not extension:
        raise HTTPException(400, "Photo must be a JPEG, PNG, or WebP data URL")
    if len(encoded) > ((MAX_PHOTO_BYTES + 2) // 3) * 4:
        raise HTTPException(413, "Photo must be smaller than 3 MB")
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(400, "Photo data is not valid base64")
    if len(raw) > MAX_PHOTO_BYTES:
        raise HTTPException(413, "Photo must be smaller than 3 MB")
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}{extension}"
    (UPLOAD_DIR / filename).write_bytes(raw)
    return filename

def checklist_is_complete(checklist: object) -> bool:
    return isinstance(checklist, dict) and all(
        str(index) in checklist and isinstance(checklist[str(index)], bool)
        for index in range(4)
    )

@app.on_event("startup")
def startup():
    Base.metadata.create_all(bind=engine)

    db = next(get_db())

    try:
        # Create Manager account if it does not exist
        manager = db.scalar(
            select(User).where(User.email == "manager@example.com")
        )

        if not manager:
            manager = User(
                name="Demo Manager",
                email="manager@example.com",
                password_hash=hash_password("Manager@123"),
                role="manager"
            )
            db.add(manager)

        # Create Staff account if it does not exist
        staff = db.scalar(
            select(User).where(User.email == "staff@example.com")
        )

        if not staff:
            staff = User(
                name="Demo Staff",
                email="staff@example.com",
                password_hash=hash_password("Staff@123"),
                role="staff"
            )
            db.add(staff)

        db.commit()

    finally:
        db.close()

@app.get("/api/health")
def health():
    return {"status": "ok", "database": "postgresql"}

@app.post("/api/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Incorrect email or password")
    return {"access_token": create_token(user), "token_type": "bearer", "user": {"id": user.id, "name": user.name, "email": user.email, "role": user.role}}

@app.get("/api/auth/me")
def me(user: User = Depends(current_user)):
    return {"id": user.id, "name": user.name, "email": user.email, "role": user.role}

@app.get("/api/manager/dashboard")
def manager_dashboard(db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    return {
        "staff": db.scalar(select(func.count()).select_from(User).where(User.role == "staff", User.active.is_(True))) or 0,
        "sites": db.scalar(select(func.count()).select_from(Site)) or 0,
        "assignments": db.scalar(select(func.count()).select_from(Assignment)) or 0,
        "inspections": db.scalar(select(func.count()).select_from(Inspection)) or 0,
        "completed_inspections": db.scalar(select(func.count()).select_from(Inspection).where(Inspection.status == "submitted")) or 0,
        "pending_inspections": db.scalar(select(func.count()).select_from(Assignment).where(Assignment.status != "completed")) or 0,
        "pending_conflicts": db.scalar(select(func.count()).select_from(Conflict).where(Conflict.status == "open")) or 0,
        "pending_sync": db.scalar(select(func.count()).select_from(SyncEvent).where(SyncEvent.status == "failed")) or 0
    }

@app.get("/api/staff/dashboard")
def staff_dashboard(db: Session = Depends(get_db), user: User = Depends(require_role("staff"))):
    assignments = db.scalars(
        select(Assignment).where(Assignment.staff_id == user.id).order_by(Assignment.created_at.desc())
    ).all()
    inspection_assignment_ids = set(db.scalars(
        select(Inspection.assignment_id).where(Inspection.staff_id == user.id)
    ).all())
    completed_ids = {
        assignment.id for assignment in assignments
        if assignment.status == "completed" or assignment.id in inspection_assignment_ids
    }
    today = date.today().isoformat()
    pending_assignments = [assignment for assignment in assignments if assignment.id not in completed_ids]
    return {
        "assigned": len(assignments),
        "completed": len(completed_ids),
        "pending": len(pending_assignments),
        "overdue": sum(1 for assignment in pending_assignments if assignment.due_date and assignment.due_date < today),
        "recent_assignments": [
            {
                "id": assignment.id,
                "title": assignment.title,
                "site_name": assignment.site.name,
                "due_date": assignment.due_date,
                "status": assignment.status
            }
            for assignment in assignments[:5]
        ]
    }

@app.get("/api/staff")
def list_staff(db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    return [{"id": x.id, "name": x.name, "email": x.email, "active": x.active} for x in db.scalars(select(User).where(User.role == "staff")).all()]

@app.post("/api/staff")
def create_staff(body: UserCreate, db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    if body.role != "staff": raise HTTPException(400, "Only staff accounts can be created here")
    if db.scalar(select(User).where(User.email == body.email.lower())): raise HTTPException(409, "Email already exists")
    item = User(name=body.name, email=body.email.lower(), password_hash=hash_password(body.password), role="staff")
    db.add(item); db.commit(); db.refresh(item)
    return {"id": item.id, "name": item.name, "email": item.email, "role": item.role}

@app.put("/api/staff/{staff_id}")
def update_staff(staff_id: str, body: UserUpdate, db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    item = db.get(User, staff_id)
    if not item or item.role != "staff": raise HTTPException(404, "Staff member not found")
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    if "email" in changes:
        changes["email"] = changes["email"].lower()
        duplicate = db.scalar(select(User).where(User.email == changes["email"], User.id != staff_id))
        if duplicate: raise HTTPException(409, "Email already exists")
    if changes.get("active") is False:
        open_assignments = db.scalar(
            select(func.count()).select_from(Assignment).where(
                Assignment.staff_id == staff_id,
                Assignment.status.notin_(["completed", "cancelled"])
            )
        ) or 0
        if open_assignments: raise HTTPException(409, "Reassign or cancel this staff member's open assignments before deactivating")
    if "password" in changes:
        changes["password_hash"] = hash_password(changes.pop("password"))
    for key, value in changes.items(): setattr(item, key, value)
    db.commit(); db.refresh(item)
    return {"id": item.id, "name": item.name, "email": item.email, "active": item.active}

@app.delete("/api/staff/{staff_id}")
def deactivate_staff(staff_id: str, db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    item = db.get(User, staff_id)
    if not item or item.role != "staff": raise HTTPException(404, "Staff member not found")
    open_assignments = db.scalar(
        select(func.count()).select_from(Assignment).where(
            Assignment.staff_id == staff_id,
            Assignment.status.notin_(["completed", "cancelled"])
        )
    ) or 0
    if open_assignments: raise HTTPException(409, "Reassign or cancel this staff member's open assignments before deactivating")
    item.active = False
    db.commit()
    return {"id": item.id, "active": item.active}

@app.get("/api/staff/{staff_id}/assignments")
def staff_assignments(staff_id: str, db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    staff = db.get(User, staff_id)
    if not staff or staff.role != "staff": raise HTTPException(404, "Staff member not found")
    rows = db.scalars(select(Assignment).where(Assignment.staff_id == staff_id).order_by(Assignment.created_at.desc())).all()
    return [
        {
            "id": assignment.id,
            "title": assignment.title,
            "site_name": assignment.site.name,
            "due_date": assignment.due_date,
            "status": assignment.status,
            "created_at": assignment.created_at.isoformat() if assignment.created_at else None
        }
        for assignment in rows
    ]

@app.get("/api/sites")
def list_sites(db: Session = Depends(get_db), user: User = Depends(current_user)):
    if user.role == "manager":
        sites = db.scalars(select(Site)).all()
    else:
        site_ids = select(Assignment.site_id).where(Assignment.staff_id == user.id)
        sites = db.scalars(select(Site).where(Site.id.in_(site_ids))).all()
    return [{"id": s.id, "name": s.name, "location": s.location, "description": s.description} for s in sites]

@app.post("/api/sites")
def create_site(body: SiteCreate, db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    item = Site(**body.model_dump()); db.add(item); db.commit(); db.refresh(item)
    return {"id": item.id, "name": item.name, "location": item.location, "description": item.description}

@app.put("/api/sites/{site_id}")
def update_site(site_id: str, body: SiteUpdate, db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    item = db.get(Site, site_id)
    if not item: raise HTTPException(404, "Site not found")
    for key, value in body.model_dump(exclude_unset=True, exclude_none=True).items(): setattr(item, key, value)
    db.commit(); db.refresh(item)
    return {"id": item.id, "name": item.name, "location": item.location, "description": item.description}

@app.delete("/api/sites/{site_id}")
def delete_site(site_id: str, db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    item = db.get(Site, site_id)
    if not item: raise HTTPException(404, "Site not found")
    assignments = db.scalar(select(func.count()).select_from(Assignment).where(Assignment.site_id == site_id)) or 0
    if assignments: raise HTTPException(409, "This site has assignments and cannot be deleted")
    db.delete(item); db.commit()
    return {"id": site_id, "status": "deleted"}

@app.get("/api/assignments")
def list_assignments(db: Session = Depends(get_db), user: User = Depends(current_user)):
    q = select(Assignment)
    if user.role == "staff": q = q.where(Assignment.staff_id == user.id, Assignment.status != "cancelled")
    rows = db.scalars(q.order_by(Assignment.created_at.desc())).all()
    return [{"id": a.id, "title": a.title, "site_id": a.site_id, "site_name": a.site.name, "location": a.site.location, "staff_id": a.staff_id, "staff_name": a.staff.name, "due_date": a.due_date, "status": a.status} for a in rows]

@app.post("/api/assignments")
def create_assignment(body: AssignmentCreate, db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    if not db.get(Site, body.site_id): raise HTTPException(404, "Site not found")
    staff = db.get(User, body.staff_id)
    if not staff or staff.role != "staff" or not staff.active: raise HTTPException(404, "Active staff member not found")
    item = Assignment(**body.model_dump()); db.add(item); db.commit(); db.refresh(item)
    return {"id": item.id, "title": item.title, "status": item.status}

@app.put("/api/assignments/{assignment_id}")
def update_assignment(assignment_id: str, body: AssignmentUpdate, db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    item = db.get(Assignment, assignment_id)
    if not item: raise HTTPException(404, "Assignment not found")
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    if item.status == "cancelled": raise HTTPException(409, "Cancelled assignments cannot be edited")
    if "site_id" in changes and not db.get(Site, changes["site_id"]):
        raise HTTPException(404, "Site not found")
    if "staff_id" in changes:
        staff = db.get(User, changes["staff_id"])
        if not staff or staff.role != "staff" or not staff.active: raise HTTPException(404, "Active staff member not found")
    inspection_exists = db.scalar(select(Inspection.id).where(Inspection.assignment_id == assignment_id).limit(1))
    if changes.get("status") == "cancelled" and (item.status == "completed" or inspection_exists):
        raise HTTPException(409, "Completed assignments with inspection reports cannot be cancelled")
    if inspection_exists and any(key in changes for key in ("site_id", "staff_id")):
        raise HTTPException(409, "Site or assignee cannot change after an inspection has been submitted")
    for key, value in changes.items(): setattr(item, key, value)
    db.commit(); db.refresh(item)
    return {"id": item.id, "title": item.title, "site_id": item.site_id, "staff_id": item.staff_id, "due_date": item.due_date, "status": item.status}

@app.delete("/api/assignments/{assignment_id}")
def cancel_assignment(assignment_id: str, db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    item = db.get(Assignment, assignment_id)
    if not item: raise HTTPException(404, "Assignment not found")
    if item.status == "completed" or db.scalar(select(Inspection.id).where(Inspection.assignment_id == assignment_id).limit(1)):
        raise HTTPException(409, "Completed assignments with inspection reports cannot be cancelled")
    item.status = "cancelled"
    db.commit()
    return {"id": item.id, "status": item.status}

@app.post("/api/inspections")
def create_inspection(body: InspectionCreate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if user.role != "staff":
        raise HTTPException(403, "Only assigned staff can create inspections")
    assignment = db.get(Assignment, body.assignment_id)
    if not assignment or assignment.staff_id != user.id or assignment.status == "cancelled":
        raise HTTPException(404, "Assignment not found")
    existing = db.scalar(select(Inspection.id).where(Inspection.assignment_id == assignment.id).limit(1))
    if existing:
        raise HTTPException(409, "An inspection already exists for this assignment; update it instead")
    if body.status == "submitted" and not checklist_is_complete(body.checklist):
        raise HTTPException(422, "Answer every checklist item before submitting")
    item = Inspection(
        id=str(uuid.uuid4()),
        assignment_id=assignment.id,
        staff_id=user.id,
        notes=body.notes,
        checklist=body.checklist,
        photo_name=save_inspection_photo(body.photo_data) if body.photo_data else "",
        status=body.status,
        version=1
    )
    assignment.status = "completed" if item.status == "submitted" else "in_progress"
    db.add(item); db.commit(); db.refresh(item)
    return inspection_payload(item, db)

@app.get("/api/inspections")
def list_inspections(db: Session = Depends(get_db), user: User = Depends(current_user)):
    q = select(Inspection)
    if user.role == "staff": q = q.where(Inspection.staff_id == user.id)
    rows = db.scalars(q.order_by(Inspection.updated_at.desc())).all()
    return [inspection_payload(item, db) for item in rows]

def inspection_payload(item: Inspection, db: Session):
    assignment = db.get(Assignment, item.assignment_id)
    staff = db.get(User, item.staff_id)
    return {
        "id": item.id,
        "assignment_id": item.assignment_id,
        "staff_id": item.staff_id,
        "staff_name": staff.name if staff else "",
        "assignment_title": assignment.title if assignment else "",
        "site_name": assignment.site.name if assignment else "",
        "location": assignment.site.location if assignment else "",
        "notes": item.notes,
        "checklist": item.checklist,
        "status": item.status,
        "version": item.version,
        "photo_url": f"/api/inspections/{item.id}/photo" if item.photo_name else None,
        "updated_at": item.updated_at.isoformat() if item.updated_at else None
    }

@app.get("/api/inspections/{inspection_id}")
def get_inspection(inspection_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    item = db.get(Inspection, inspection_id)
    if not item or (user.role == "staff" and item.staff_id != user.id):
        raise HTTPException(404, "Inspection not found")
    return inspection_payload(item, db)

@app.get("/api/inspections/{inspection_id}/photo")
def get_inspection_photo(inspection_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    item = db.get(Inspection, inspection_id)
    if not item or (user.role == "staff" and item.staff_id != user.id):
        raise HTTPException(404, "Inspection not found")
    if not item.photo_name:
        raise HTTPException(404, "Inspection has no photo")
    upload_root = UPLOAD_DIR.resolve()
    photo_path = (upload_root / Path(item.photo_name).name).resolve()
    if photo_path.parent != upload_root or not photo_path.is_file():
        raise HTTPException(404, "Inspection photo not found")
    media_types = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
    media_type = media_types.get(photo_path.suffix.lower())
    if not media_type:
        raise HTTPException(404, "Inspection photo not found")
    return FileResponse(photo_path, media_type=media_type, content_disposition_type="inline")

@app.put("/api/inspections/{inspection_id}")
def update_inspection(inspection_id: str, body: InspectionUpdate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if user.role != "staff":
        raise HTTPException(403, "Only assigned staff can update inspections")
    item = db.get(Inspection, inspection_id)
    if not item or item.staff_id != user.id:
        raise HTTPException(404, "Inspection not found")
    if body.version != item.version:
        raise HTTPException(409, "Inspection has changed; reload it before saving")
    assignment = db.get(Assignment, item.assignment_id)
    if not assignment or assignment.status == "cancelled":
        raise HTTPException(409, "This assignment is no longer available")
    changes = body.model_dump(exclude_unset=True, exclude={"version", "photo_data", "clear_photo"})
    submitted_status = changes.get("status", item.status) == "submitted"
    checklist = changes.get("checklist", item.checklist)
    if not isinstance(checklist, dict):
        raise HTTPException(422, "Checklist responses must be an object")
    if submitted_status and not checklist_is_complete(checklist):
        raise HTTPException(422, "Answer every checklist item before submitting")
    for key, value in changes.items(): setattr(item, key, value)
    if body.photo_data:
        item.photo_name = save_inspection_photo(body.photo_data)
    elif body.clear_photo:
        item.photo_name = ""
    item.version += 1
    item.updated_at = datetime.now(timezone.utc)
    assignment.status = "completed" if item.status == "submitted" else "in_progress"
    db.commit(); db.refresh(item)
    return inspection_payload(item, db)

@app.post("/api/sync/push")
def sync_push(body: SyncPush, db: Session = Depends(get_db), user: User = Depends(current_user)):
    results = []
    for op in body.operations:
        existing_event = db.scalar(select(SyncEvent).where(SyncEvent.operation_id == op.operation_id))
        if existing_event:
            existing_inspection = db.get(Inspection, op.entity_id)
            results.append({
                "operation_id": op.operation_id,
                "status": existing_event.status,
                "message": existing_event.message or "Already processed",
                "version": existing_inspection.version if existing_inspection else None
            })
            continue
        data = op.data
        assignment = db.get(Assignment, data.get("assignment_id"))
        if not assignment or assignment.status == "cancelled" or (user.role == "staff" and assignment.staff_id != user.id):
            db.add(SyncEvent(operation_id=op.operation_id, user_id=user.id, entity_id=op.entity_id, status="failed", message="Assignment not found or not assigned to this staff member"))
            results.append({"operation_id": op.operation_id, "status": "failed", "message": "Assignment not found or not assigned to this staff member"})
            continue
        inspection_status = data.get("status", "submitted")
        checklist = data.get("checklist", {})
        if (
            inspection_status not in ("draft", "submitted")
            or not isinstance(data.get("notes", ""), str)
            or not isinstance(checklist, dict)
            or (data.get("photo_data") is not None and not isinstance(data.get("photo_data"), str))
            or not isinstance(data.get("clear_photo", False), bool)
        ):
            message = "Inspection status, notes, or checklist format is invalid"
            db.add(SyncEvent(operation_id=op.operation_id, user_id=user.id, entity_id=op.entity_id, status="failed", message=message))
            results.append({"operation_id": op.operation_id, "status": "failed", "message": message})
            continue
        if inspection_status == "submitted" and not checklist_is_complete(checklist):
            message = "Answer every checklist item before submitting"
            db.add(SyncEvent(operation_id=op.operation_id, user_id=user.id, entity_id=op.entity_id, status="failed", message=message))
            results.append({"operation_id": op.operation_id, "status": "failed", "message": message})
            continue
        existing = db.get(Inspection, op.entity_id)
        if existing and existing.version != op.base_version:
            conflict = Conflict(inspection_id=op.entity_id, operation_id=op.operation_id, staff_id=user.id, incoming_data=data)
            db.add(conflict)
            db.add(SyncEvent(operation_id=op.operation_id, user_id=user.id, entity_id=op.entity_id, status="conflict", message="A newer server version exists"))
            results.append({"operation_id": op.operation_id, "status": "conflict", "message": "A newer server version exists"})
            continue
        photo_data = data.get("photo_data")
        photo_name = save_inspection_photo(photo_data) if photo_data else ""
        if existing:
            existing.notes = data.get("notes", "")
            existing.checklist = data.get("checklist", {})
            existing.status = data.get("status", "submitted")
            existing.photo_name = "" if data.get("clear_photo") else photo_name or existing.photo_name
            existing.version += 1
            existing.updated_at = datetime.now(timezone.utc)
        else:
            db.add(Inspection(id=op.entity_id, assignment_id=assignment.id, staff_id=user.id, notes=data.get("notes", ""), checklist=data.get("checklist", {}), status=data.get("status", "submitted"), photo_name=photo_name, version=1))
        assignment.status = "completed" if data.get("status", "submitted") == "submitted" else "in_progress"
        db.add(SyncEvent(operation_id=op.operation_id, user_id=user.id, entity_id=op.entity_id, status="synced", message="Saved"))
        results.append({"operation_id": op.operation_id, "status": "synced", "message": "Saved to PostgreSQL", "version": existing.version if existing else 1})
    db.commit()
    return {"results": results, "server_time": datetime.now(timezone.utc).isoformat()}

@app.get("/api/sync/pull")
def sync_pull(db: Session = Depends(get_db), user: User = Depends(current_user)):
    q = select(Assignment)
    if user.role == "staff": q = q.where(Assignment.staff_id == user.id, Assignment.status != "cancelled")
    assignments = db.scalars(q).all()
    return {"assignments": [{"id": a.id, "title": a.title, "site_id": a.site_id, "site_name": a.site.name, "location": a.site.location, "staff_id": a.staff_id, "due_date": a.due_date, "status": a.status} for a in assignments],
            "server_time": datetime.now(timezone.utc).isoformat()}

@app.get("/api/sync/status")
def sync_status(db: Session = Depends(get_db), user: User = Depends(current_user)):
    conflicts_query = select(func.count()).select_from(Conflict).where(Conflict.status == "open")
    if user.role == "staff": conflicts_query = conflicts_query.where(Conflict.staff_id == user.id)
    return {"open_conflicts": db.scalar(conflicts_query) or 0,
            "recent_events": [{"status": e.status, "message": e.message, "created_at": e.created_at.isoformat() if e.created_at else None} for e in db.scalars(select(SyncEvent).where(SyncEvent.user_id == user.id).order_by(SyncEvent.id.desc()).limit(10)).all()]}

@app.get("/api/conflicts")
def list_conflicts(db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    rows = db.scalars(select(Conflict).where(Conflict.status == "open")).all()
    return [{"id": c.id, "inspection_id": c.inspection_id, "operation_id": c.operation_id, "incoming_data": c.incoming_data, "created_at": c.created_at.isoformat() if c.created_at else None} for c in rows]

@app.post("/api/conflicts/{conflict_id}/resolve")
def resolve_conflict(conflict_id: str, body: ResolveConflict, db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    c = db.get(Conflict, conflict_id)
    if not c or c.status != "open": raise HTTPException(404, "Open conflict not found")
    inspection = db.get(Inspection, c.inspection_id)
    if body.resolution == "accept_incoming":
        d = c.incoming_data
        if inspection:
            inspection.notes = d.get("notes", inspection.notes)
            inspection.checklist = d.get("checklist", inspection.checklist)
            inspection.version += 1
            inspection.updated_at = datetime.now(timezone.utc)
    elif body.resolution != "keep_server":
        raise HTTPException(400, "resolution must be accept_incoming or keep_server")
    c.status = "resolved"; c.resolution_note = body.note
    db.commit()
    return {"status": "resolved"}

@app.get("/api/manager/activity")
def activity(db: Session = Depends(get_db), user: User = Depends(require_role("manager"))):
    events = db.scalars(select(SyncEvent).order_by(SyncEvent.id.desc()).limit(12)).all()
    return [{"id": e.id, "status": e.status, "message": e.message, "entity_id": e.entity_id, "created_at": e.created_at.isoformat() if e.created_at else None} for e in events]
