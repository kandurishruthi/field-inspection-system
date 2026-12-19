import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate, NavLink, useLocation } from "react-router-dom";
import { Activity, AlertCircle, ArrowDownToLine, ArrowUpRight, Building2, Check, CheckCircle2, ChevronDown, ClipboardCheck, Cloud, CloudOff, Eye, EyeOff, FileText, LayoutDashboard, LogOut, MapPin, Menu, PanelLeftClose, PanelLeftOpen, Plus, RefreshCw, Search, ShieldCheck, Users, Wifi, WifiOff, X } from "lucide-react";
import { api } from "./api";
import { localDB, cacheAssignments } from "./db";
import { syncNow } from "./sync";
import "./style.css";

function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("fieldops_user") || "null"));
  const [online, setOnline] = useState(navigator.onLine);
  const [syncState, setSyncState] = useState("idle");
  const [queueCount, setQueueCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();

  const refreshQueue = async () => {
    if (!user?.id) { setQueueCount(0); return; }
    const count = await localDB.outbox.where("owner_id").equals(user.id)
      .filter(item => ["pending", "failed", "conflict"].includes(item.status)).count();
    setQueueCount(count);
  };
  const runSync = async (retryFailed = false) => {
    await syncNow(setSyncState, { retryFailed });
    await refreshQueue();
  };

  useEffect(() => {
    const onOnline = () => { setOnline(true); runSync(); };
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const timer = setInterval(() => { if (navigator.onLine) runSync(); }, 20000);
    refreshQueue();
    return () => { window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); clearInterval(timer); };
  }, [user]);

  useEffect(() => { if (user && online) runSync(); }, [user, online]);

  const login = async (email, password) => {
    const { data } = await api.post("/api/auth/login", { email, password });
    localStorage.setItem("fieldops_token", data.access_token);
    localStorage.setItem("fieldops_user", JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  };
  const logout = () => {
    localStorage.removeItem("fieldops_token"); localStorage.removeItem("fieldops_user");
    setUser(null); setMenuOpen(false);
  };
  const pageTitle = {
    "/": "Overview",
    "/sites": "Sites",
    "/staff": "Team members",
    "/assignments": user?.role === "manager" ? "Assignments" : "My assignments",
    "/inspections": "Inspections",
    "/sync": "Sync activity",
    "/conflicts": "Conflicts"
  }[location.pathname] || "Overview";

  if (!user) return <Login onLogin={login} />;
  return <div className="app-shell">
    <aside className={`sidebar ${menuOpen ? "open" : ""} ${sidebarCollapsed ? "collapsed" : ""}`}>
      <div className="sidebar-brand-row">
        <div className="brand"><div className="brand-mark">F</div><div><b>FieldOps</b><small>INSPECTION CLOUD</small></div></div>
        <button className="sidebar-toggle icon-btn" onClick={()=>setSidebarCollapsed(value=>!value)} aria-label={sidebarCollapsed?"Expand sidebar":"Collapse sidebar"} title={sidebarCollapsed?"Expand sidebar":"Collapse sidebar"}>{sidebarCollapsed?<PanelLeftOpen size={17}/>:<PanelLeftClose size={17}/>}</button>
      </div>
      <div className="workspace-label">WORKSPACE</div>
      <nav>
        <NavLink title="Dashboard" to="/" end onClick={() => setMenuOpen(false)} className={({isActive}) => `nav-item ${isActive ? "active" : ""}`}><LayoutDashboard size={18}/><span>Dashboard</span></NavLink>
        <NavLink title="Sites" to="/sites" onClick={() => setMenuOpen(false)} className={({isActive}) => `nav-item ${isActive ? "active" : ""}`}><MapPin size={18}/><span>Sites</span></NavLink>
        {user.role === "manager" && <NavLink title="Staff management" to="/staff" onClick={() => setMenuOpen(false)} className={({isActive}) => `nav-item ${isActive ? "active" : ""}`}><Users size={18}/><span>Staff management</span></NavLink>}
        <NavLink title={user.role === "manager" ? "Assignments" : "My assignments"} to="/assignments" onClick={() => setMenuOpen(false)} className={({isActive}) => `nav-item ${isActive ? "active" : ""}`}><ClipboardCheck size={18}/><span>{user.role === "manager" ? "Assignments" : "My assignments"}</span></NavLink>
        <NavLink title="Inspections" to="/inspections" onClick={() => setMenuOpen(false)} className={({isActive}) => `nav-item ${isActive ? "active" : ""}`}><FileText size={18}/><span>Inspections</span></NavLink>
        <NavLink title="Synchronization" to="/sync" onClick={() => setMenuOpen(false)} className={({isActive}) => `nav-item ${isActive ? "active" : ""}`}><Activity size={18}/><span>Synchronization</span></NavLink>
        {user.role === "manager" && <NavLink title="Conflict management" to="/conflicts" onClick={() => setMenuOpen(false)} className={({isActive}) => `nav-item ${isActive ? "active" : ""}`}><AlertCircle size={18}/><span>Conflict management</span></NavLink>}
      </nav>
      <div className="sidebar-bottom">
        <div className="help-card"><ShieldCheck size={18}/><b>Offline protected</b><p>Your work is saved on this device until it can sync securely.</p></div>
        <div className="profile"><div className="avatar">{user.name?.slice(0,1)}</div><div className="profile-text"><b>{user.name}</b><small>{user.role}</small></div><button className="icon-btn" onClick={logout} title="Sign out" aria-label="Sign out"><LogOut size={17}/></button></div>
      </div>
    </aside>
    {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)}/>}
    <main className={`main-area ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      <header className="topbar">
        <button className="mobile-menu icon-btn" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen?"Close navigation menu":"Open navigation menu"} title={menuOpen?"Close navigation menu":"Open navigation menu"}><Menu/></button>
        <div className="crumb"><span className="crumb-root">Workspace</span><span className="crumb-separator">/</span><strong>{pageTitle}</strong></div>
        <div className="top-actions">
          <div className={`connection ${online ? "is-online" : "is-offline"}`}>{online ? <Wifi size={14}/> : <WifiOff size={14}/>} {online ? "Online" : "Offline"}</div>
          {user.role==="staff"?<button className="sync-button" onClick={()=>runSync(true)} disabled={!online||syncState==="syncing"}><RefreshCw size={15} className={syncState === "syncing" ? "spin" : ""}/> {syncState === "syncing" ? "Syncing" : syncState==="error"?"Retry failed sync":"Sync now"}</button>:<NavLink className="sync-button manager-sync-link" to="/sync"><Activity size={15}/> Sync activity</NavLink>}
          <details className="profile-menu">
            <summary aria-label="Open account menu"><div className="avatar">{user.name?.slice(0,1)}</div><span className="profile-menu-text"><b>{user.name}</b><small>{user.role}</small></span><ChevronDown size={15}/></summary>
            <div className="profile-dropdown"><div className="profile-dropdown-heading"><b>{user.name}</b><small>{user.role} account</small></div><button onClick={logout}><LogOut size={15}/> Sign out</button></div>
          </details>
        </div>
      </header>
      {!online && <div className="offline-banner"><CloudOff size={17}/><div><b>You’re offline</b><span>Changes are saved on this device and will sync automatically when you reconnect.</span></div><span className="banner-count">{queueCount} queued</span></div>}
      {online && queueCount > 0 && <div className="sync-banner"><Cloud size={17}/><span>{queueCount} change(s) need synchronization or review.</span><button onClick={()=>runSync(true)}>Sync now / retry failed</button></div>}
      <Routes>
        <Route path="/" element={user.role === "manager" ? <ManagerDashboard refreshQueue={refreshQueue}/> : <StaffDashboard refreshQueue={refreshQueue} online={online} queueCount={queueCount} userId={user.id}/>}/>
        <Route path="/sites" element={<SitesPage user={user}/>}/>
        <Route path="/staff" element={<ManagerOnly user={user}><StaffPage/></ManagerOnly>}/>
        <Route path="/assignments" element={<AssignmentsPage user={user}/>}/>
        <Route path="/inspections" element={<InspectionsPage/>}/>
        <Route path="/sync" element={<SyncPage onSync={()=>runSync(true)} syncState={syncState} userId={user.id}/>}/>
        <Route path="/conflicts" element={<ManagerOnly user={user}><ConflictsPage/></ManagerOnly>}/>
        <Route path="*" element={<Navigate to="/" replace/>}/>
      </Routes>
      <footer>FieldOps <span>•</span> Offline-first field inspection platform <span>•</span> {syncState === "syncing" ? "Synchronizing…" : syncState === "synced" ? "All changes synced" : "Local data protected"}</footer>
    </main>
  </div>;
}

function Login({ onLogin }) {
  const [email, setEmail] = useState("manager@example.com");
  const [password, setPassword] = useState("Manager@123");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
 async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);

    try {
        await onLogin(email, password);
    } catch (err) {
        const detail = err.response?.data?.detail;

        if (Array.isArray(detail)) {
            setError(
                detail.map(item => item.msg).join(", ")
            );
        } else if (typeof detail === "string") {
            setError(detail);
        } else {
            setError("Login failed. Please try again.");
        }
    } finally {
        setBusy(false);
    }
}
  return <div className="login-page">
    <div className="login-art"><div className="art-grid"/><div className="art-content"><div className="brand brand-light"><div className="brand-mark">F</div><div><b>FieldOps</b><small>INSPECTION CLOUD</small></div></div><div className="art-copy"><div className="eyebrow">FIELD OPERATIONS, SIMPLIFIED</div><h1>Reliable inspections.<br/><em>Even offline.</em></h1><p>Keep field teams connected to their work, wherever the job takes them. Your progress is saved locally and synchronized securely.</p><div className="art-points"><span><CheckCircle2/> Offline-ready workflows</span><span><CheckCircle2/> Secure team access</span><span><CheckCircle2/> Automatic synchronization</span></div></div><div className="art-foot">BUILT FOR TEAMS IN THE FIELD</div></div></div>
    <div className="login-panel"><form className="login-form" onSubmit={submit}><div className="mobile-brand"><div className="brand-mark">F</div><b>FieldOps</b></div><div className="eyebrow">WELCOME BACK</div><h2>Sign in to your workspace</h2><p className="muted">Enter your account details to continue.</p><label htmlFor="login-email">Email address</label><input id="login-email" type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required/><label htmlFor="login-password">Password</label><div className="password-field"><input id="login-password" type={showPassword?"text":"password"} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/><button type="button" className="password-toggle" onClick={()=>setShowPassword(value=>!value)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div><div className="role-hint"><ShieldCheck size={15}/> Role access is assigned by your account.</div>{error && <div className="error-box"><AlertCircle size={16}/>{error}</div>}<button className="primary-btn full" disabled={busy}>{busy ? "Signing in…" : "Sign in"} <ArrowUpRight size={17}/></button><div className="demo-box"><b>Demo access</b><div><button type="button" onClick={()=>{setEmail("manager@example.com");setPassword("Manager@123")}}>Manager</button><button type="button" onClick={()=>{setEmail("staff@example.com");setPassword("Staff@123")}}>Staff</button></div><small>Manager: manager@example.com · Staff: staff@example.com</small></div><small className="login-legal">By continuing, you agree to your organization's access and data policies.</small></form></div>
  </div>;
}

function StatCard({ label, value, detail, icon: Icon, tone }) {
  return <div className="stat-card"><div className={`stat-icon ${tone}`}><Icon size={19}/></div><div className="stat-label">{label}</div><div className="stat-value">{value ?? "—"}</div><div className="stat-detail">{detail}</div></div>;
}

const CHECKLIST_ITEMS = [
  "Site is safe and accessible",
  "Equipment is in good condition",
  "Safety signage is visible",
  "No immediate hazards observed"
];

function ManagerDashboard() {
  const [stats, setStats] = useState(null), [assignments, setAssignments] = useState([]), [staff, setStaff] = useState([]), [sites, setSites] = useState([]), [conflicts, setConflicts] = useState([]), [activity, setActivity] = useState([]);
  const [showAssign, setShowAssign] = useState(false), [showSite, setShowSite] = useState(false), [showStaff, setShowStaff] = useState(false);
  const [loading, setLoading] = useState(true), [error, setError] = useState("");
  const load = async () => {
    try {
      setError("");
      const [s,a,t,si,c,events] = await Promise.all([api.get("/api/manager/dashboard"),api.get("/api/assignments"),api.get("/api/staff"),api.get("/api/sites"),api.get("/api/conflicts"),api.get("/api/manager/activity")]);
      setStats(s.data); setAssignments(a.data); setStaff(t.data); setSites(si.data); setConflicts(c.data); setActivity(events.data);
    } catch(e) { setError(e.response?.data?.detail || "Unable to load dashboard."); } finally { setLoading(false); }
  };
  useEffect(()=>{load();},[]);
  const resolve = async (id, resolution) => { await api.post(`/api/conflicts/${id}/resolve`,{resolution,note:"Reviewed in Manager dashboard"}); load(); };
  const completedAssignments=assignments.filter(a=>a.status==="completed").length;
  const assignmentProgress=assignments.length?Math.round(completedAssignments/assignments.length*100):0;
  return <div className="page-content">
    <div className="page-heading"><div><div className="eyebrow">MANAGER WORKSPACE</div><h1>Good morning. <span>Here’s your overview.</span></h1><p>Monitor field activity, assignments and synchronization health.</p></div><div className="heading-actions"><button className="outline-btn" onClick={()=>setShowSite(true)}><Plus size={16}/> Add site</button><button className="primary-btn" onClick={()=>setShowAssign(true)}><Plus size={16}/> New assignment</button></div></div>
    {error && <div className="error-box">{error}</div>}
    <div className="section-title"><div><h3>Operational snapshot</h3><p>Live overview of your inspection operations</p></div><span className="live-dot">LIVE DATA</span></div>
    <div className="stats-grid">
      <StatCard label="Total staff" value={stats?.staff} detail="Active field staff" icon={Users} tone="sage"/>
      <StatCard label="Total sites" value={stats?.sites} detail="Registered locations" icon={MapPin} tone="sage"/>
      <StatCard label="Total assignments" value={stats?.assignments} detail="Tasks across your team" icon={ClipboardCheck} tone="gold"/>
      <StatCard label="Completed inspections" value={stats?.completed_inspections} detail="Submitted reports" icon={FileText} tone="green"/>
      <StatCard label="Pending inspections" value={stats?.pending_inspections} detail="Assignments not completed" icon={ClipboardCheck} tone="gold"/>
      <StatCard label="Open conflicts" value={stats?.pending_conflicts} detail="Awaiting review" icon={AlertCircle} tone="red"/>
    </div>
    <div className="content-grid">
      <section className="panel wide-panel"><div className="panel-head"><div><h3>Recent assignments</h3><p>Track work allocated to your team</p></div><button className="text-btn" onClick={load}>Refresh <RefreshCw size={14}/></button></div>
        <div className="table-wrap"><table><thead><tr><th>INSPECTION</th><th>ASSIGNED TO</th><th>SITE</th><th>DUE DATE</th><th>STATUS</th></tr></thead><tbody>{assignments.map(a=><tr key={a.id}><td><b>{a.title}</b><small className="cell-sub">{a.id.slice(0,8)}</small></td><td>{a.staff_name}</td><td>{a.site_name}</td><td>{a.due_date || "—"}</td><td><span className={`status-pill ${a.status==="completed"?"green":"amber"}`}>{a.status}</span></td></tr>)}{!assignments.length && <tr><td colSpan="5" className="empty">No assignments yet. Create your first assignment.</td></tr>}</tbody></table></div>
      </section>
      <section className="panel"><div className="panel-head"><div><h3>Synchronization health</h3><p>Device and server activity</p></div><Cloud size={19} className="muted-icon"/></div><div className="health-number">{stats?.pending_conflicts ?? 0}<span> open conflicts</span></div><div className="health-row"><span>Awaiting manager review</span><span className="status-pill amber">{stats?.pending_conflicts ?? 0}</span></div><div className="health-row"><span>Failed sync events</span><span className="status-pill red">{stats?.pending_sync ?? 0}</span></div><div className="health-note"><ShieldCheck size={16}/> Incoming changes are checked for duplicate operations and version conflicts.</div></section>
      <section className="panel"><div className="panel-head"><div><h3>Inspection progress</h3><p>Completed assignments across your team</p></div><ClipboardCheck size={19} className="muted-icon"/></div><div className="progress-chart"><div className="progress-ring" style={{"--progress":`${assignmentProgress}%`}} role="img" aria-label={`${assignmentProgress}% of assignments completed`}><div><b>{assignmentProgress}%</b><span>complete</span></div></div><div className="progress-legend"><div><span className="legend-dot completed-dot"/><span>Completed</span><b>{completedAssignments}</b></div><div><span className="legend-dot pending-dot"/><span>Remaining</span><b>{Math.max(assignments.length-completedAssignments,0)}</b></div></div></div><div className="health-row"><span>Total assignments</span><b>{assignments.length}</b></div></section>
    </div>
    <div className="section-title section-spaced"><div><h3>Recent activity</h3><p>Latest synchronization events across your team</p></div></div>
    <section className="panel">{activity.length?activity.map(event=><div className="team-row" key={event.id}><span className={`status-pill ${event.status==="synced"?"green":event.status==="failed"?"red":"amber"}`}>{event.status}</span><div className="team-info"><b>{event.message}</b><small>{event.entity_id?.slice(0,8)||"—"} · {event.created_at?new Date(event.created_at).toLocaleString():"—"}</small></div></div>):<div className="empty-state"><Activity size={24}/><b>No activity yet</b><span>Sync events will appear here.</span></div>}</section>
    <div className="section-title section-spaced"><div><h3>Team & conflict review</h3><p>Manage your field team and resolve synchronization conflicts</p></div><button className="outline-btn" onClick={()=>setShowStaff(true)}><Plus size={15}/> Add staff</button></div>
    <div className="content-grid">
      <section className="panel"><div className="panel-head"><div><h3>Field team</h3><p>{staff.length} staff accounts</p></div><Users size={18} className="muted-icon"/></div>{staff.map(s=><div className="team-row" key={s.id}><div className="avatar">{s.name.slice(0,1)}</div><div className="team-info"><b>{s.name}</b><small>{s.email}</small></div><span className={`status-pill ${s.active?"green":"red"}`}>{s.active?"Active":"Inactive"}</span></div>)}</section>
      <section className="panel"><div className="panel-head"><div><h3>Needs your attention</h3><p>Version conflicts from offline devices</p></div><AlertCircle size={18} className="muted-icon"/></div>{conflicts.length ? conflicts.map(c=><div className="conflict-item" key={c.id}><b>Inspection {c.inspection_id.slice(0,8)}</b><p>{c.incoming_data?.notes || "Conflicting inspection update"}</p><div className="conflict-actions"><button className="outline-btn small" onClick={()=>resolve(c.id,"keep_server")}>Keep server</button><button className="primary-btn small" onClick={()=>resolve(c.id,"accept_incoming")}>Accept update</button></div></div>) : <div className="empty-state"><CheckCircle2 size={25}/><b>All clear</b><span>No open conflicts to review.</span></div>}</section>
    </div>
    {showAssign && <Modal title="Create assignment" onClose={()=>setShowAssign(false)}><AssignmentForm staff={staff} sites={sites} onDone={()=>{setShowAssign(false);load();}}/></Modal>}
    {showSite && <Modal title="Add inspection site" onClose={()=>setShowSite(false)}><SiteForm onDone={()=>{setShowSite(false);load();}}/></Modal>}
    {showStaff && <Modal title="Add staff member" onClose={()=>setShowStaff(false)}><StaffForm onDone={()=>{setShowStaff(false);load();}}/></Modal>}
  </div>;
}

function AssignmentForm({staff,sites,onDone,assignment}) {
  const [form,setForm]=useState(()=>({title:assignment?.title||"",site_id:assignment?.site_id||sites[0]?.id||"",staff_id:assignment?.staff_id||staff[0]?.id||"",due_date:assignment?.due_date||"",status:assignment?.status||"assigned"}));
  const [error,setError]=useState("");
  useEffect(()=>{if(!form.site_id&&sites[0])setForm(f=>({...f,site_id:sites[0].id}));if(!form.staff_id&&staff[0])setForm(f=>({...f,staff_id:staff[0].id}));},[sites,staff]);
  async function submit(e){e.preventDefault();if(assignment&&form.status==="cancelled"&&assignment.status!=="cancelled"&&!window.confirm(`Cancel assignment "${assignment.title}"?`))return;try{if(assignment)await api.put(`/api/assignments/${assignment.id}`,form);else await api.post("/api/assignments",form);onDone();}catch(x){setError(x.response?.data?.detail||"Could not save assignment");}}
  return <form className="modal-form" onSubmit={submit}><label>Assignment title</label><input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="e.g. Monthly safety inspection"/><label>Inspection site</label><select required value={form.site_id} onChange={e=>setForm({...form,site_id:e.target.value})}>{sites.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select><label>Assign to staff</label><select required value={form.staff_id} onChange={e=>setForm({...form,staff_id:e.target.value})}>{staff.filter(s=>s.active).map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select><label>Due date</label><input type="date" value={form.due_date} onChange={e=>setForm({...form,due_date:e.target.value})}/>{assignment&&<><label>Status</label><select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="assigned">Assigned</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></>}{error&&<div className="error-box">{error}</div>}<button className="primary-btn full">{assignment?"Save changes":"Create assignment"}</button></form>;
}
function SiteForm({onDone,site}) {
  const [form,setForm]=useState(()=>({name:site?.name||"",location:site?.location||"",description:site?.description||""})),[error,setError]=useState("");
  async function submit(e){e.preventDefault();try{if(site)await api.put(`/api/sites/${site.id}`,form);else await api.post("/api/sites",form);onDone();}catch(x){setError(x.response?.data?.detail||"Could not save site");}}
  return <form className="modal-form" onSubmit={submit}><label>Site name</label><input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/><label>Location</label><input value={form.location} onChange={e=>setForm({...form,location:e.target.value})}/><label>Description</label><textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/>{error&&<div className="error-box">{error}</div>}<button className="primary-btn full">{site?"Save changes":"Save site"}</button></form>;
}
function StaffForm({onDone,staff}) {
  const [form,setForm]=useState(()=>({name:staff?.name||"",email:staff?.email||"",password:""})),[error,setError]=useState("");
  async function submit(e){e.preventDefault();try{if(staff){const payload={name:form.name};if(form.email.toLowerCase()!==staff.email.toLowerCase())payload.email=form.email;if(form.password)payload.password=form.password;await api.put(`/api/staff/${staff.id}`,payload);}else await api.post("/api/staff",{...form,role:"staff"});onDone();}catch(x){setError(x.response?.data?.detail||"Could not save staff account");}}
  return <form className="modal-form" onSubmit={submit}><label>Full name</label><input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/><label>Email</label><input type="email" required value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/><label>{staff?"New password (optional)":"Initial password"}</label><input type="password" autoComplete="new-password" minLength="8" required={!staff} value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/>{error&&<div className="error-box">{error}</div>}<button className="primary-btn full">{staff?"Save changes":"Create staff account"}</button></form>;
}
function Modal({title,children,onClose}) { return <div className="modal-backdrop" onMouseDown={onClose}><div className="modal" onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose}><X/></button></div>{children}</div></div>; }

function ManagerOnly({user,children}) {
  return user.role === "manager" ? children : <Navigate to="/" replace/>;
}

function ResourcePage({title,description,endpoint,columns,searchKeys=[],actions,onCreate,createLabel,refreshKey=0,filterKey,filterOptions=[],externalError=""}) {
  const [rows,setRows]=useState([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("");
  const load=async()=>{
    setLoading(true);setError("");
    try { const response=await api.get(endpoint);setRows(response.data); }
    catch(e) { setError(e.response?.data?.detail||`Unable to load ${title.toLowerCase()}.`); }
    finally { setLoading(false); }
  };
  useEffect(()=>{load();},[endpoint,refreshKey]);
  const visibleRows=rows.filter(row=>{
    const matchesQuery=!query||searchKeys.some(key=>String(row[key]??"").toLowerCase().includes(query.toLowerCase()));
    return matchesQuery&&(!filter||row[filterKey]===filter);
  });
  return <div className="page-content">
    <div className="page-heading"><div><div className="eyebrow">FIELDOPS WORKSPACE</div><h1>{title}</h1><p>{description}</p></div><div className="heading-actions">{searchKeys.length>0&&<input className="resource-search" type="search" aria-label={`Search ${title}`} placeholder={`Search ${title.toLowerCase()}`} value={query} onChange={e=>setQuery(e.target.value)}/>}{filterOptions.length>0&&<select className="resource-filter" aria-label={`Filter ${title}`} value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All statuses</option>{filterOptions.map(option=><option value={option.value} key={option.value}>{option.label}</option>)}</select>}{onCreate&&<button className="primary-btn" onClick={onCreate}><Plus size={15}/>{createLabel}</button>}<button className="outline-btn" onClick={load} disabled={loading}><RefreshCw size={15}/> Refresh</button></div></div>
    {(error||externalError)&&<div className="error-box">{error||externalError}</div>}
    <section className="panel table-wrap"><table><thead><tr>{columns.map(column=><th key={column.key}>{column.label}</th>)}{actions&&<th>ACTIONS</th>}</tr></thead><tbody>
      {visibleRows.map((row,index)=><tr key={row.id||index}>{columns.map(column=><td key={column.key}>{formatCell(row[column.key],column.key)}</td>)}{actions&&<td><div className="row-actions">{actions(row)}</div></td>}</tr>)}
      {!loading&&!visibleRows.length&&<tr><td className="empty" colSpan={columns.length+(actions?1:0)}>No records found.</td></tr>}
      {loading&&<tr><td className="empty" colSpan={columns.length+(actions?1:0)}>Loading…</td></tr>}
    </tbody></table></section>
  </div>;
}

function formatCell(value,key) {
  if(value===null||value===undefined||value==="")return "—";
  if(typeof value==="boolean")return value?"Active":"Inactive";
  if(typeof value==="object")return JSON.stringify(value);
  if(key.endsWith("_at"))return new Date(value).toLocaleString();
  return String(value);
}

function SitesPage({user}) {
  const [site,setSite]=useState(null),[formOpen,setFormOpen]=useState(false),[refreshKey,setRefreshKey]=useState(0),[error,setError]=useState("");
  const manager=user.role==="manager";
  const save=()=>{setFormOpen(false);setRefreshKey(key=>key+1);};
  const remove=async(item)=>{
    if(!window.confirm(`Delete site "${item.name}"? Sites with assignments cannot be deleted.`))return;
    setError("");
    try { await api.delete(`/api/sites/${item.id}`);setRefreshKey(key=>key+1); }
    catch(e) { setError(e.response?.data?.detail||"Could not delete site."); }
  };
  return <>
    <ResourcePage title="Sites" description="Inspection locations available to your account." endpoint="/api/sites" columns={[
      {key:"name",label:"SITE"},{key:"location",label:"LOCATION"},{key:"description",label:"DESCRIPTION"}
    ]} searchKeys={["name","location","description"]} refreshKey={refreshKey} externalError={error}
    onCreate={manager?()=>{setSite(null);setFormOpen(true);}:undefined} createLabel="Add site"
    actions={manager?(item=><><button className="text-btn" onClick={()=>{setSite(item);setFormOpen(true);}}>Edit</button><button className="text-btn danger-text" onClick={()=>remove(item)}>Delete</button></>):undefined}/>
    {formOpen&&<Modal title={site?"Edit inspection site":"Add inspection site"} onClose={()=>setFormOpen(false)}><SiteForm site={site} onDone={save}/></Modal>}
  </>;
}

function StaffPage() {
  const [staff,setStaff]=useState(null),[viewing,setViewing]=useState(null),[formOpen,setFormOpen]=useState(false),[refreshKey,setRefreshKey]=useState(0),[error,setError]=useState("");
  const save=()=>{setFormOpen(false);setRefreshKey(key=>key+1);};
  const toggleActive=async(item)=>{
    const action=item.active?"deactivate":"reactivate";
    if(item.active&&!window.confirm(`Deactivate ${item.name}? They will no longer be able to sign in.`))return;
    setError("");
    try {
      if(item.active)await api.delete(`/api/staff/${item.id}`);
      else await api.put(`/api/staff/${item.id}`,{active:true});
      setRefreshKey(key=>key+1);
    } catch(e) { setError(e.response?.data?.detail||`Could not ${action} staff member.`); }
  };
  return <>
    <ResourcePage title="Team members" description="Manage staff accounts and access." endpoint="/api/staff" columns={[
      {key:"name",label:"NAME"},{key:"email",label:"EMAIL"},{key:"active",label:"STATUS"}
    ]} searchKeys={["name","email"]} refreshKey={refreshKey} externalError={error} onCreate={()=>{setStaff(null);setFormOpen(true);}} createLabel="Add staff"
    actions={item=><><button className="text-btn" onClick={()=>setViewing(item)}>Assignments</button><button className="text-btn" onClick={()=>{setStaff(item);setFormOpen(true);}}>Edit</button><button className="text-btn" onClick={()=>toggleActive(item)}>{item.active?"Deactivate":"Activate"}</button></>}/>
    {formOpen&&<Modal title={staff?"Edit staff member":"Add staff member"} onClose={()=>setFormOpen(false)}><StaffForm staff={staff} onDone={save}/></Modal>}
    {viewing&&<Modal title={`${viewing.name} — assignments`} onClose={()=>setViewing(null)}><StaffAssignments staff={viewing}/></Modal>}
  </>;
}

function StaffAssignments({staff}) {
  const [assignments,setAssignments]=useState([]);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    api.get(`/api/staff/${staff.id}/assignments`).then(response=>setAssignments(response.data))
      .catch(e=>setError(e.response?.data?.detail||"Unable to load staff assignments."))
      .finally(()=>setLoading(false));
  },[staff.id]);
  if(error)return <div className="error-box">{error}</div>;
  if(loading)return <div className="empty">Loading assignments…</div>;
  if(!assignments.length)return <div className="empty-state"><ClipboardCheck size={24}/><b>No assignments</b><span>This staff member has no assignment history.</span></div>;
  return <div className="table-wrap"><table><thead><tr><th>ASSIGNMENT</th><th>SITE</th><th>DUE DATE</th><th>STATUS</th><th>CREATED</th></tr></thead><tbody>{assignments.map(assignment=><tr key={assignment.id}><td>{assignment.title}</td><td>{assignment.site_name}</td><td>{assignment.due_date||"—"}</td><td>{assignment.status}</td><td>{formatCell(assignment.created_at,"created_at")}</td></tr>)}</tbody></table></div>;
}

function AssignmentsPage({user}) {
  const [staff,setStaff]=useState([]),[sites,setSites]=useState([]),[assignment,setAssignment]=useState(null),[formOpen,setFormOpen]=useState(false),[refreshKey,setRefreshKey]=useState(0),[error,setError]=useState("");
  const manager=user.role==="manager";
  useEffect(()=>{
    if(!manager)return;
    Promise.all([api.get("/api/staff"),api.get("/api/sites")]).then(([staffResponse,siteResponse])=>{
      setStaff(staffResponse.data);setSites(siteResponse.data);
    }).catch(e=>setError(e.response?.data?.detail||"Unable to load assignment options."));
  },[manager]);
  const save=()=>{setFormOpen(false);setRefreshKey(key=>key+1);};
  const cancel=async(item)=>{
    if(!window.confirm(`Cancel assignment "${item.title}"?`))return;
    setError("");
    try { await api.delete(`/api/assignments/${item.id}`);setRefreshKey(key=>key+1); }
    catch(e) { setError(e.response?.data?.detail||"Could not cancel assignment."); }
  };
  return <>
    <ResourcePage title={manager?"Assignments":"My assignments"} description="Assignments visible to your account." endpoint="/api/assignments" columns={[
      {key:"title",label:"ASSIGNMENT"},{key:"site_name",label:"SITE"},{key:"staff_name",label:"ASSIGNED TO"},{key:"due_date",label:"DUE DATE"},{key:"status",label:"STATUS"}
    ]} searchKeys={["title","site_name","staff_name","status"]} filterKey="status" filterOptions={[
      {value:"assigned",label:"Assigned"},{value:"in_progress",label:"In progress"},{value:"completed",label:"Completed"},{value:"cancelled",label:"Cancelled"}
    ]} refreshKey={refreshKey} externalError={error}
    onCreate={manager?()=>{setAssignment(null);setFormOpen(true);}:undefined} createLabel="New assignment"
    actions={manager?(item=><>{item.status!=="cancelled"&&<button className="text-btn" onClick={()=>{setAssignment(item);setFormOpen(true);}}>Edit</button>}{item.status!=="completed"&&item.status!=="cancelled"&&<button className="text-btn danger-text" onClick={()=>cancel(item)}>Cancel</button>}</>):undefined}/>
    {formOpen&&<Modal title={assignment?"Edit assignment":"Create assignment"} onClose={()=>setFormOpen(false)}><AssignmentForm assignment={assignment} staff={staff} sites={sites} onDone={save}/></Modal>}
  </>;
}

function InspectionsPage() {
  const [selected,setSelected]=useState(null);
  return <>
    <ResourcePage title="Inspections" description="Inspection reports available to your account." endpoint="/api/inspections" columns={[
      {key:"assignment_title",label:"INSPECTION"},{key:"staff_name",label:"STAFF"},{key:"status",label:"STATUS"},{key:"notes",label:"NOTES"},{key:"updated_at",label:"LAST UPDATED"}
    ]} searchKeys={["assignment_title","staff_name","status","notes"]}
    actions={inspection=><button className="text-btn" onClick={()=>setSelected(inspection)}>View report</button>}/>
    {selected&&<Modal title={selected.assignment_title||"Inspection report"} onClose={()=>setSelected(null)}><InspectionDetails inspectionId={selected.id}/></Modal>}
  </>;
}

function InspectionDetails({inspectionId}) {
  const [inspection,setInspection]=useState(null);
  const [photoUrl,setPhotoUrl]=useState("");
  const [error,setError]=useState("");
  const [photoError,setPhotoError]=useState("");
  useEffect(()=>{
    let cancelled=false;
    let objectUrl="";
    api.get(`/api/inspections/${inspectionId}`).then(response=>{
      if(!cancelled)setInspection(response.data);
      if(response.data.photo_url) {
        return api.get(`${api.defaults.baseURL}${response.data.photo_url}`,{responseType:"blob"}).then(photo=>{
          objectUrl=URL.createObjectURL(photo.data);
          if(cancelled)URL.revokeObjectURL(objectUrl);else setPhotoUrl(objectUrl);
        }).catch(e=>{if(!cancelled)setPhotoError(e.response?.data?.detail||"Unable to load inspection photo.");});
      }
    }).catch(e=>{if(!cancelled)setError(e.response?.data?.detail||"Unable to load inspection report.");});
    return ()=>{cancelled=true;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[inspectionId]);
  if(error)return <div className="error-box">{error}</div>;
  if(!inspection)return <div className="empty">Loading inspection…</div>;
  return <div className="inspection-details">
    <div className="site-summary"><FileText size={17}/><div><b>{inspection.site_name||inspection.assignment_title}</b><small>{inspection.location||"Location not specified"} · {inspection.staff_name}</small></div></div>
    <div className="health-row"><span>Status</span><span className={`status-pill ${inspection.status==="submitted"?"green":"amber"}`}>{inspection.status}</span></div>
    <div className="health-row"><span>Last updated</span><span>{formatCell(inspection.updated_at,"updated_at")}</span></div>
    <h4>Checklist responses</h4>
    {Object.keys(inspection.checklist||{}).length?<div className="checklist-summary">{Object.entries(inspection.checklist).map(([key,value])=><div className="health-row" key={key}><span>{CHECKLIST_ITEMS[Number(key)]||`Checklist item ${key}`}</span><b>{value===true?"Yes":value===false?"No":"—"}</b></div>)}</div>:<p className="muted">No checklist responses saved.</p>}
    <h4>Observations</h4><p className="inspection-notes">{inspection.notes||"No observations recorded."}</p>
    {inspection.photo_url&&<><h4>Photograph</h4>{photoError?<div className="error-box">{photoError}</div>:photoUrl?<img className="inspection-photo" src={photoUrl} alt={`Inspection photograph for ${inspection.assignment_title}`}/>:<div className="empty">Loading photo…</div>}</>}
  </div>;
}

function SyncPage({onSync,syncState,userId}) {
  const [status,setStatus]=useState(null);
  const [lastServerContact,setLastServerContact]=useState(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const load=async()=>{
    setLoading(true);setError("");
    try {
      const [response,lastContact]=await Promise.all([api.get("/api/sync/status"),localDB.sync_meta.get(`last_server_contact_at:${userId}`)]);
      setStatus(response.data);setLastServerContact(lastContact?.value||null);
    }
    catch(e) { setError(e.response?.data?.detail||"Unable to load synchronization status."); }
    finally { setLoading(false); }
  };
  useEffect(()=>{load();},[syncState,userId]);
  return <div className="page-content">
    <div className="page-heading"><div><div className="eyebrow">FIELDOPS WORKSPACE</div><h1>Sync activity</h1><p>Review recent synchronization events and manually retry pending work.</p></div><div className="heading-actions"><button className="outline-btn" onClick={load} disabled={loading}><RefreshCw size={15}/> Refresh</button><button className="primary-btn" onClick={onSync} disabled={!navigator.onLine||syncState==="syncing"}><RefreshCw size={15} className={syncState==="syncing"?"spin":""}/> {syncState==="error"?"Retry failed sync":"Sync now"}</button></div></div>
    {error&&<div className="error-box">{error}</div>}
    <section className="panel"><div className="panel-head"><div><h3>Synchronization overview</h3><p>Server-reported status for this account</p></div><Cloud size={19} className="muted-icon"/></div><div className="health-number">{status?.open_conflicts??"—"}<span> open conflicts</span></div><div className="health-row"><span>Last server contact</span><span>{formatCell(lastServerContact,"created_at")}</span></div></section>
    <div className="section-title"><div><h3>Recent events</h3><p>Latest server synchronization results</p></div></div>
    <section className="panel table-wrap"><table><thead><tr><th>STATUS</th><th>DETAILS</th><th>TIME</th></tr></thead><tbody>
      {(status?.recent_events||[]).map((event,index)=><tr key={`${event.created_at}-${index}`}><td>{formatCell(event.status,"status")}</td><td>{formatCell(event.message,"message")}</td><td>{formatCell(event.created_at,"created_at")}</td></tr>)}
      {!loading&&!(status?.recent_events||[]).length&&<tr><td className="empty" colSpan="3">No synchronization events yet.</td></tr>}
      {loading&&<tr><td className="empty" colSpan="3">Loading…</td></tr>}
    </tbody></table></section>
  </div>;
}

function ConflictsPage() {
  const [conflicts,setConflicts]=useState([]);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const load=async()=>{
    setLoading(true);setError("");
    try { const response=await api.get("/api/conflicts");setConflicts(response.data); }
    catch(e) { setError(e.response?.data?.detail||"Unable to load conflicts."); }
    finally { setLoading(false); }
  };
  useEffect(()=>{load();},[]);
  const resolve=async(id,resolution)=>{
    setError("");
    try { await api.post(`/api/conflicts/${id}/resolve`,{resolution,note:"Reviewed in Conflict management"});await load(); }
    catch(e) { setError(e.response?.data?.detail||"Unable to resolve conflict."); }
  };
  return <div className="page-content">
    <div className="page-heading"><div><div className="eyebrow">MANAGER WORKSPACE</div><h1>Conflict management</h1><p>Review offline inspection updates that conflict with server versions.</p></div><button className="outline-btn" onClick={load} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
    {error&&<div className="error-box">{error}</div>}
    <section className="panel">{loading?<div className="empty">Loading…</div>:conflicts.length?conflicts.map(conflict=><div className="conflict-item" key={conflict.id}><b>Inspection {conflict.inspection_id.slice(0,8)}</b><p>{conflict.incoming_data?.notes||"Conflicting inspection update"}</p><div className="conflict-actions"><button className="outline-btn small" onClick={()=>resolve(conflict.id,"keep_server")}>Keep server</button><button className="primary-btn small" onClick={()=>resolve(conflict.id,"accept_incoming")}>Accept update</button></div></div>):<div className="empty-state"><CheckCircle2 size={25}/><b>All clear</b><span>No open conflicts to review.</span></div>}</section>
  </div>;
}

function calculateStaffStats(assignments,inspections) {
  const inspected=new Set(inspections.map(inspection=>inspection.assignment_id));
  const completed=assignments.filter(assignment=>assignment.status==="completed"||inspected.has(assignment.id));
  const pending=assignments.filter(assignment=>!completed.includes(assignment));
  const today=new Date().toISOString().slice(0,10);
  return {
    assigned:assignments.length,
    completed:completed.length,
    pending:pending.length,
    overdue:pending.filter(assignment=>assignment.due_date&&assignment.due_date<today).length
  };
}

function StaffDashboard({refreshQueue,online,queueCount,userId}) {
  const [assignments,setAssignments]=useState([]),[inspections,setInspections]=useState([]),[selected,setSelected]=useState(null),[notes,setNotes]=useState(""),[checks,setChecks]=useState({}),[photo,setPhoto]=useState(""),[clearPhoto,setClearPhoto]=useState(false),[error,setError]=useState(""),[saving,setSaving]=useState(false);
  const [stats,setStats]=useState(null);
  const load = async () => {
    try {
      if(navigator.onLine) {
        const [a,i,d] = await Promise.all([api.get("/api/assignments"),api.get("/api/inspections"),api.get("/api/staff/dashboard")]);
        await cacheAssignments(a.data,userId); setAssignments(a.data);
        const cachedInspections=await localDB.inspections.where("owner_id").equals(userId).toArray();
        const localById=new Map(cachedInspections.map(inspection=>[inspection.id,inspection]));
        const remoteInspections=i.data.map(inspection=>({...inspection,owner_id:userId,sync_status:"synced"}));
        const preserved= cachedInspections.filter(inspection=>inspection.sync_status!=="synced");
        const preservedIds=new Set(preserved.map(inspection=>inspection.id));
        await localDB.inspections.bulkPut(remoteInspections.filter(inspection=>!localById.has(inspection.id)||localById.get(inspection.id).sync_status==="synced"));
        setInspections([...remoteInspections.filter(inspection=>!preservedIds.has(inspection.id)),...preserved]);
        setStats(d.data);
      } else {
        const cachedAssignments=await localDB.assignments.where("owner_id").equals(userId).toArray();
        const cachedInspections=await localDB.inspections.where("owner_id").equals(userId).toArray();
        setAssignments(cachedAssignments); setInspections(cachedInspections);
        setStats(calculateStaffStats(cachedAssignments,cachedInspections));
      }
    } catch {
      const cachedAssignments=await localDB.assignments.where("owner_id").equals(userId).toArray();
      const cachedInspections=await localDB.inspections.where("owner_id").equals(userId).toArray();
      setAssignments(cachedAssignments); setInspections(cachedInspections);
      setStats(calculateStaffStats(cachedAssignments,cachedInspections));
    }
  };
  useEffect(()=>{load();},[online,userId]);
  const open = async (a) => {
    setSelected(a);
    const old = await localDB.inspections.where("[owner_id+assignment_id]").equals([userId,a.id]).first();
    setNotes(old?.notes || ""); setChecks(old?.checklist || {}); setPhoto(old?.photo_data || ""); setClearPhoto(false);
    setError("");
  };
  const save = async (e) => {
    e.preventDefault(); if(!selected)return;
    const status=e.nativeEvent.submitter?.value||"submitted";
    if(status==="submitted"&&CHECKLIST_ITEMS.some((_,index)=>typeof checks[index]!=="boolean")) {
      setError("Answer every checklist item before submitting.");
      return;
    }
    setSaving(true);setError("");
    try {
      const existing = await localDB.inspections.where("[owner_id+assignment_id]").equals([userId,selected.id]).first();
      const id = existing?.id || crypto.randomUUID();
      const data = {assignment_id:selected.id,notes,checklist:checks,status,photo_data:photo,clear_photo:clearPhoto};
      const operation_id = crypto.randomUUID();
      await localDB.inspections.put({id,owner_id:userId,...data,sync_status:"pending",updated_at:new Date().toISOString()});
      await localDB.outbox.put({operation_id,entity_id:id,owner_id:userId,base_version:existing?.version||0,data,status:"pending",created_at:new Date().toISOString()});
      setSelected(null); await refreshQueue(); await load();
      if(navigator.onLine) window.dispatchEvent(new Event("online"));
    } catch(x) { setError("Could not save locally: "+x.message); }
    finally {setSaving(false);}
  };
  const completed = new Set(inspections.map(i=>i.assignment_id));
  const upcomingAssignments=assignments.filter(assignment=>assignment.status!=="completed"&&assignment.status!=="cancelled"&&!completed.has(assignment.id))
    .sort((a,b)=>(a.due_date||"9999-12-31").localeCompare(b.due_date||"9999-12-31")).slice(0,3);
  return <div className="page-content">
    <div className="page-heading"><div><div className="eyebrow">FIELD STAFF WORKSPACE</div><h1>Your fieldwork, <span>all in one place.</span></h1><p>Access assigned inspections, work offline and sync when you're back online.</p></div><div className="heading-actions"><span className={`connection ${online?"is-online":"is-offline"}`}>{online?<Wifi size={14}/>:<WifiOff size={14}/>} {online?"Connected":"Offline mode"}</span></div></div>
    <div className="staff-welcome"><div className="welcome-icon"><ClipboardCheck size={23}/></div><div><b>Ready for your next inspection?</b><span>Your assigned tasks are available here. Open a task to complete its checklist.</span></div><div className="welcome-tag"><Cloud size={15}/> Local-first</div></div>
    <div className="stats-grid">
      <StatCard label="Assigned inspections" value={stats?.assigned} detail="Tasks assigned to you" icon={ClipboardCheck} tone="blue"/>
      <StatCard label="Pending" value={stats?.pending} detail="Still to complete" icon={Activity} tone="amber"/>
      <StatCard label="Completed" value={stats?.completed} detail="Inspection reports saved" icon={CheckCircle2} tone="green"/>
      <StatCard label="Overdue" value={stats?.overdue} detail="Past due and incomplete" icon={AlertCircle} tone="violet"/>
    </div>
    <div className="health-note"><Cloud size={16}/> {queueCount} inspection change(s) waiting to sync. {online?"Online sync is available.":"They will sync when you reconnect."}</div>
    <div className="section-title"><div><h3>Upcoming assignments</h3><p>Your next scheduled field inspections</p></div><div className="section-actions"><button className="text-btn" onClick={load}>Refresh <RefreshCw size={14}/></button><NavLink className="text-btn" to="/assignments">View all <ArrowUpRight size={14}/></NavLink></div></div>
    <div className="assignment-grid">{upcomingAssignments.map(a=><div className="assignment-card" key={a.id}><div className="assignment-top"><span className="assignment-icon"><MapPin size={18}/></span><span className={`status-pill ${completed.has(a.id)?"green":"amber"}`}>{completed.has(a.id)?"Submitted":"Assigned"}</span></div><h3>{a.title}</h3><p><MapPin size={14}/> {a.site_name || "Inspection site"} · {a.location || "Location not specified"}</p><div className="assignment-meta"><span>Due {a.due_date || "Not set"}</span><span>Inspection task</span></div><button className="primary-btn full" onClick={()=>open(a)}>Open inspection <ArrowUpRight size={16}/></button></div>)}{!upcomingAssignments.length&&<div className="empty-state panel"><ClipboardCheck size={28}/><b>No upcoming assignments</b><span>New work from your manager will appear here.</span></div>}</div>
    {inspections.length>0&&<><div className="section-title section-spaced"><div><h3>Recent inspection activity</h3><p>Reports saved on this device or synchronized to the server</p></div><NavLink className="text-btn" to="/inspections">Inspection history <ArrowUpRight size={14}/></NavLink></div><div className="panel table-wrap"><table><thead><tr><th>REPORT</th><th>LAST UPDATED</th><th>SYNC STATUS</th></tr></thead><tbody>{[...inspections].sort((a,b)=>(b.updated_at||"").localeCompare(a.updated_at||"")).slice(0,5).map(i=><tr key={i.id}><td><b>{assignments.find(a=>a.id===i.assignment_id)?.title||i.assignment_title||"Inspection"}</b><small className="cell-sub">{i.notes||"No notes"}</small></td><td>{i.updated_at?new Date(i.updated_at).toLocaleString():"—"}</td><td><span className={`status-pill ${i.sync_status==="synced"?"green":i.sync_status==="conflict"?"red":"amber"}`}>{i.sync_status||"Saved locally"}</span></td></tr>)}</tbody></table></div></>}
    {selected&&<Modal title={selected.title} onClose={()=>setSelected(null)}><form className="modal-form inspection-form" onSubmit={save}><div className="site-summary"><MapPin size={17}/><div><b>{selected.site_name}</b><small>{selected.location}</small></div></div><label>Inspection checklist</label>{CHECKLIST_ITEMS.map((question,index)=><div className="check-question" key={index}><span>{question}</span><label><input type="radio" name={`checklist-${index}`} checked={checks[index]===true} onChange={()=>setChecks({...checks,[index]:true})}/> Yes</label><label><input type="radio" name={`checklist-${index}`} checked={checks[index]===false} onChange={()=>setChecks({...checks,[index]:false})}/> No</label></div>)}<label>Observations / notes</label><textarea rows="4" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Record observations, issues or corrective actions…"/><label>Attach photo (optional)</label><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f){if(f.size>3*1024*1024){setError("Photo must be smaller than 3 MB.");return;}const r=new FileReader();r.onload=()=>{setPhoto(r.result);setClearPhoto(false);};r.onerror=()=>setError("Could not read the selected photo.");r.readAsDataURL(f);}}}/>{photo&&<div className="photo-preview"><img src={photo} alt="Inspection attachment"/><button type="button" className="text-btn" onClick={()=>{setPhoto("");setClearPhoto(true);}}>Remove photo</button></div>}{clearPhoto&&<small className="muted">Photo will be removed when this change syncs.</small>}<div className="local-save-note"><CloudOff size={16}/> Drafts and submissions save offline and sync when connected.</div>{error&&<div className="error-box">{error}</div>}<div className="inspection-submit-actions"><button type="submit" name="status" value="draft" className="outline-btn" disabled={saving}>{saving?"Saving…":"Save draft"}</button><button type="submit" name="status" value="submitted" className="primary-btn" disabled={saving}>{saving?"Saving…":"Submit inspection"} <Check size={16}/></button></div></form></Modal>}
  </div>;
}

createRoot(document.getElementById("root")).render(<BrowserRouter><App/></BrowserRouter>);
