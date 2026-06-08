import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "./supabase";

const TOPICS = ["Onboarding", "Best Practices", "Weekly Knowledge", "Safety"];

function fmtDuration(s) {
  const m = Math.floor(s / 60), sec = s % 60;
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

function dueDateStatus(due) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(due);
  d.setHours(0, 0, 0, 0);
  const diff = Math.floor((d - today) / 86400000);
  if (diff < 0) return { label: `${Math.abs(diff)}d overdue`, color: "#E24B4A", bg: "#FCEBEB" };
  if (diff === 0) return { label: "Due today", color: "#BA7517", bg: "#FAEEDA" };
  if (diff <= 3) return { label: `Due in ${diff}d`, color: "#BA7517", bg: "#FAEEDA" };
  return { label: `Due ${new Date(due).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`, color: "#3B6D11", bg: "#EAF3DE" };
}

function addDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().split("T")[0];
}

export default function App() {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState("dashboard");
  const [videos, setVideos] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [activeVideo, setActiveVideo] = useState(null);
  const [filterTopic, setFilterTopic] = useState("All");
  const [adminTab, setAdminTab] = useState("overview");
  const [assignModal, setAssignModal] = useState(false);
  const [newAssign, setNewAssign] = useState({ userId: "", videoId: "", dueDate: addDays(7) });

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (session?.user) fetchProfile(session.user.id);
      else setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) fetchProfile(session.user.id);
      else { setProfile(null); setLoading(false); }
    });
    return () => subscription.unsubscribe();
  }, []);

  async function fetchProfile(userId) {
    const { data } = await supabase.from("users").select("*").eq("id", userId).single();
    setProfile(data);
    setLoading(false);
  }

  useEffect(() => {
    if (!profile) return;
    fetchVideos();
    fetchAssignments();
    if (profile.role === "admin") fetchAllUsers();
  }, [profile]);

  async function fetchVideos() {
    const { data } = await supabase.from("videos").select("*").order("created_at");
    setVideos(data || []);
  }

  async function fetchAssignments() {
    let query = supabase.from("assignments").select("*");
    if (profile.role !== "admin") query = query.eq("user_id", profile.id);
    const { data } = await query;
    setAssignments(data || []);
  }

  async function fetchAllUsers() {
    const { data } = await supabase.from("users").select("*").eq("role", "employee");
    setAllUsers(data || []);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    setView("dashboard");
    setAssignments([]);
    setVideos([]);
    setAllUsers([]);
  }

  async function updateProgress(assignmentId, watchedSeconds, duration) {
    const progress = Math.min(100, Math.round((watchedSeconds / duration) * 100));
    const completed = progress >= 90;
    await supabase.from("assignments").update({ watched_seconds: watchedSeconds, progress, completed }).eq("id", assignmentId);
    setAssignments(prev => prev.map(a =>
      a.id === assignmentId ? { ...a, watched_seconds: watchedSeconds, progress, completed } : a
    ));
  }

  async function addAssignment() {
    if (!newAssign.userId || !newAssign.videoId) return;
    const { error } = await supabase.from("assignments").insert({
      user_id: newAssign.userId,
      video_id: newAssign.videoId,
      due_date: newAssign.dueDate,
      assigned_by: profile.id,
      progress: 0,
      watched_seconds: 0,
      completed: false,
    });
    if (!error) {
      setAssignModal(false);
      setNewAssign({ userId: "", videoId: "", dueDate: addDays(7) });
      fetchAssignments();
    }
  }

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F5F5F5" }}>
        <div style={{ fontSize: 14, color: "#666" }}>Loading...</div>
      </div>
    );
  }

  if (!user || !profile) return <LoginScreen />;

  const myAssignments = profile.role === "admin" ? assignments : assignments.filter(a => a.user_id === profile.id);
  const overdue = myAssignments.filter(a => !a.completed && new Date(a.due_date) < new Date());
  const pending = myAssignments.filter(a => !a.completed);
  const completed = myAssignments.filter(a => a.completed);

  return (
    <div style={{ minHeight: "100vh", background: "#F5F5F5", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      <Nav profile={profile} view={view} setView={setView} onLogout={handleLogout} overdueCount={overdue.length} />
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "1.5rem 1rem 4rem" }}>
        {view === "dashboard" && profile.role === "employee" && (
          <EmployeeDashboard profile={profile} myAssignments={myAssignments} videos={videos} overdue={overdue} pending={pending} completed={completed} onOpen={setActiveVideo} />
        )}
        {view === "dashboard" && profile.role === "admin" && (
          <AdminDashboard allUsers={allUsers} assignments={assignments} videos={videos} adminTab={adminTab} setAdminTab={setAdminTab} onAssign={() => setAssignModal(true)} onRefresh={fetchAssignments} />
        )}
        {view === "library" && (
          <Library videos={videos} assignments={myAssignments} filterTopic={filterTopic} setFilterTopic={setFilterTopic} onOpen={setActiveVideo} isAdmin={profile.role === "admin"} />
        )}
      </div>
      {activeVideo && (
        <VideoPlayer av={activeVideo} onClose={() => setActiveVideo(null)} onProgress={updateProgress} />
      )}
      {assignModal && (
        <AssignModal users={allUsers} videos={videos} val={newAssign} setVal={setNewAssign} onSave={addAssignment} onClose={() => setAssignModal(false)} />
      )}
    </div>
  );
}

function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    setLoading(true);
    setErr("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setErr("Invalid email or password.");
    setLoading(false);
  }

  return (
    <div style={{ minHeight: "100vh", background: "#F5F5F5", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      <div style={{ width: "100%", maxWidth: 400 }}>
        <div style={{ textAlign: "center", marginBottom: "2rem" }}>
          <div style={{ width: 56, height: 56, borderRadius: "50%", background: "#1D9E75", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1rem", fontSize: 24 }}>🌿</div>
          <h1 style={{ fontSize: 22, fontWeight: 500, margin: "0 0 4px", color: "#1a1a1a" }}>Rivendell Learning</h1>
          <p style={{ fontSize: 14, color: "#666", margin: 0 }}>Sign in to your training portal</p>
        </div>
        <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 12, padding: "1.5rem" }}>
          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 13, color: "#555", display: "block", marginBottom: 6 }}>Email</label>
            <input value={email} onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === "Enter" && handleLogin()} placeholder="you@rivendell.com" style={{ width: "100%", boxSizing: "border-box", padding: "8px 12px", border: "1px solid #ddd", borderRadius: 8, fontSize: 14, outline: "none" }} />
          </div>
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 13, color: "#555", display: "block", marginBottom: 6 }}>Password</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === "Enter" && handleLogin()} placeholder="••••••••" style={{ width: "100%", boxSizing: "border-box", padding: "8px 12px", border: "1px solid #ddd", borderRadius: 8, fontSize: 14, outline: "none" }} />
          </div>
          {err && <p style={{ fontSize: 13, color: "#E24B4A", margin: "0 0 12px" }}>{err}</p>}
          <button onClick={handleLogin} disabled={loading} style={{ width: "100%", padding: "10px", background: "#1D9E75", color: "#fff", border: "none", borderRadius: 8, cursor: loading ? "default" : "pointer", fontSize: 15, fontWeight: 500, opacity: loading ? 0.7 : 1 }}>
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </div>
        <p style={{ textAlign: "center", fontSize: 12, color: "#999", marginTop: 16 }}>
          Rivendell Estate Care · Training Portal
        </p>
      </div>
    </div>
  );
}

function Nav({ profile, view, setView, onLogout, overdueCount }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const initials = profile.avatar || profile.name?.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase() || "?";
  return (
    <nav style={{ background: "#fff", borderBottom: "1px solid #e5e5e5", position: "sticky", top: 0, zIndex: 100 }}>
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "0 1rem", display: "flex", alignItems: "center", height: 56, gap: 8, position: "relative" }}>
        <span style={{ fontSize: 20, marginRight: 4 }}>🌿</span>
        <span style={{ fontWeight: 500, fontSize: 15, color: "#1a1a1a", flex: 1 }}>Rivendell Learning</span>
        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          {["dashboard", "library"].map(v => (
            <button key={v} onClick={() => setView(v)} style={{ padding: "6px 12px", fontSize: 13, background: view === v ? "#f0f0f0" : "transparent", border: "1px solid " + (view === v ? "#ddd" : "transparent"), borderRadius: 8, cursor: "pointer", color: "#1a1a1a", textTransform: "capitalize", position: "relative" }}>
              {v}
              {v === "dashboard" && overdueCount > 0 && <span style={{ position: "absolute", top: 2, right: 2, width: 8, height: 8, borderRadius: "50%", background: "#E24B4A" }} />}
            </button>
          ))}
          <div style={{ width: 32, height: 32, borderRadius: "50%", background: "#1D9E75", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 600, color: "#fff", marginLeft: 8, cursor: "pointer", flexShrink: 0 }} onClick={() => setMenuOpen(!menuOpen)}>
            {initials}
          </div>
        </div>
        {menuOpen && (
          <div style={{ position: "absolute", top: 56, right: 16, background: "#fff", border: "1px solid #e5e5e5", borderRadius: 8, padding: "8px 0", minWidth: 160, zIndex: 200, boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }}>
            <div style={{ padding: "6px 16px", fontSize: 13, color: "#666" }}>{profile.name}</div>
            <div style={{ borderTop: "1px solid #e5e5e5", margin: "4px 0" }} />
            <button onClick={() => { onLogout(); setMenuOpen(false); }} style={{ width: "100%", textAlign: "left", padding: "8px 16px", fontSize: 13, background: "transparent", border: "none", cursor: "pointer", color: "#1a1a1a" }}>Sign out</button>
          </div>
        )}
      </div>
    </nav>
  );
}

function EmployeeDashboard({ profile, myAssignments, videos, overdue, pending, completed, onOpen }) {
  const nextUp = [...pending].sort((a, b) => new Date(a.due_date) - new Date(b.due_date)).slice(0, 4);
  return (
    <div>
      <div style={{ marginBottom: "1.5rem" }}>
        <h2 style={{ margin: "0 0 4px", fontWeight: 500, fontSize: 20, color: "#1a1a1a" }}>Hey, {profile.name?.split(" ")[0]} 👋</h2>
        <p style={{ margin: 0, fontSize: 14, color: "#666" }}>Here's your training progress</p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: "1.5rem" }}>
        {[
          { label: "Completed", val: completed.length, color: "#1D9E75" },
          { label: "In Progress", val: pending.filter(a => a.progress > 0).length, color: "#BA7517" },
          { label: "Overdue", val: overdue.length, color: "#E24B4A" },
        ].map(s => (
          <div key={s.label} style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 10, padding: "1rem", textAlign: "center" }}>
            <div style={{ fontSize: 24, fontWeight: 500, color: s.color }}>{s.val}</div>
            <div style={{ fontSize: 12, color: "#666", marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>
      <h3 style={{ fontSize: 15, fontWeight: 500, margin: "0 0 12px", color: "#1a1a1a" }}>Up next</h3>
      {nextUp.length === 0 ? (
        <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 12, padding: "2rem", textAlign: "center" }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>🎉</div>
          <p style={{ margin: 0, color: "#666", fontSize: 14 }}>All caught up! No pending videos.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {nextUp.map(a => {
            const vid = videos.find(v => v.id === a.video_id);
            if (!vid) return null;
            const status = dueDateStatus(a.due_date);
            return <VideoCard key={a.id} vid={vid} assignment={a} status={status} onOpen={() => onOpen({ assignment: a, video: vid })} />;
          })}
        </div>
      )}
      {completed.length > 0 && (
        <>
          <h3 style={{ fontSize: 15, fontWeight: 500, margin: "1.5rem 0 12px", color: "#1a1a1a" }}>Completed</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {completed.map(a => {
              const vid = videos.find(v => v.id === a.video_id);
              if (!vid) return null;
              return <VideoCard key={a.id} vid={vid} assignment={a} status={{ label: "Completed", color: "#1D9E75", bg: "#E1F5EE" }} onOpen={() => onOpen({ assignment: a, video: vid })} />;
            })}
          </div>
        </>
      )}
    </div>
  );
}

function VideoCard({ vid, assignment, status, onOpen }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 12, padding: "1rem 1.25rem", display: "flex", gap: 14, alignItems: "center", cursor: "pointer", minHeight: 44 }} onClick={onOpen}>
      <div style={{ width: 52, height: 38, borderRadius: 6, background: "#1a1a1a", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <span style={{ fontSize: 16, color: "#fff" }}>▶</span>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: "#1a1a1a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{vid.title}</div>
        <div style={{ fontSize: 12, color: "#666", marginTop: 2 }}>{vid.topic} · {fmtDuration(vid.duration_seconds)}</div>
        {assignment.progress > 0 && !assignment.completed && (
          <div style={{ marginTop: 6, height: 4, background: "#f0f0f0", borderRadius: 2, overflow: "hidden" }}>
            <div style={{ width: `${assignment.progress}%`, height: "100%", background: "#1D9E75", borderRadius: 2 }} />
          </div>
        )}
      </div>
      <span style={{ fontSize: 11, fontWeight: 500, padding: "3px 8px", borderRadius: 6, background: status.bg, color: status.color, flexShrink: 0, whiteSpace: "nowrap" }}>{status.label}</span>
    </div>
  );
}

function Library({ videos, assignments, filterTopic, setFilterTopic, onOpen, isAdmin }) {
  const filtered = filterTopic === "All" ? videos : videos.filter(v => v.topic === filterTopic);
  return (
    <div>
      <h2 style={{ margin: "0 0 1rem", fontWeight: 500, fontSize: 20, color: "#1a1a1a" }}>Video Library</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: "1.5rem" }}>
        {["All", ...TOPICS].map(t => (
          <button key={t} onClick={() => setFilterTopic(t)} style={{ padding: "6px 14px", fontSize: 13, background: filterTopic === t ? "#1D9E75" : "#fff", color: filterTopic === t ? "#fff" : "#1a1a1a", border: "1px solid " + (filterTopic === t ? "#1D9E75" : "#ddd"), borderRadius: 20, cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center" }}>{t}</button>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {filtered.map(vid => {
          const a = assignments.find(a => a.video_id === vid.id);
          return (
            <div key={vid.id} style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 12, padding: "1rem 1.25rem", display: "flex", gap: 14, alignItems: "center" }}>
              <div style={{ width: 52, height: 38, borderRadius: 6, background: "#1a1a1a", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <span style={{ fontSize: 16, color: "#fff" }}>▶</span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 500, color: "#1a1a1a" }}>{vid.title}</div>
                <div style={{ fontSize: 12, color: "#666", marginTop: 2 }}>{vid.topic} · {fmtDuration(vid.duration_seconds)}</div>
                <div style={{ fontSize: 12, color: "#999", marginTop: 2 }}>{vid.description}</div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end", flexShrink: 0 }}>
                {a ? (
                  <span style={{ fontSize: 11, fontWeight: 500, padding: "3px 8px", borderRadius: 6, background: a.completed ? "#E1F5EE" : "#FAEEDA", color: a.completed ? "#0F6E56" : "#854F0B" }}>
                    {a.completed ? "Completed" : `${a.progress}% watched`}
                  </span>
                ) : (
                  <span style={{ fontSize: 11, color: "#999" }}>Not assigned</span>
                )}
                {a && (
                  <button onClick={() => onOpen({ assignment: a, video: vid })} style={{ fontSize: 12, padding: "6px 10px", cursor: "pointer", borderRadius: 6, border: "1px solid #ddd", background: "#fff", minHeight: 44, display: "flex", alignItems: "center" }}>
                    {a.completed ? "Rewatch" : a.progress > 0 ? "Resume" : "Start"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AdminDashboard({ allUsers, assignments, videos, adminTab, setAdminTab, onAssign }) {
  const totalAssigned = assignments.length;
  const totalCompleted = assignments.filter(a => a.completed).length;
  const overdue = assignments.filter(a => !a.completed && new Date(a.due_date) < new Date());
  const compRate = totalAssigned ? Math.round((totalCompleted / totalAssigned) * 100) : 0;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.5rem", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ margin: "0 0 4px", fontWeight: 500, fontSize: 20, color: "#1a1a1a" }}>Admin Dashboard</h2>
          <p style={{ margin: 0, fontSize: 14, color: "#666" }}>Training overview for Rivendell</p>
        </div>
        <button onClick={onAssign} style={{ padding: "8px 16px", background: "#1D9E75", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 500, display: "flex", alignItems: "center", gap: 6, minHeight: 44 }}>
          + Assign video
        </button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 12, marginBottom: "1.5rem" }}>
        {[
          { label: "Total assigned", val: totalAssigned },
          { label: "Completed", val: totalCompleted },
          { label: "Completion rate", val: compRate + "%" },
          { label: "Overdue", val: overdue.length },
        ].map(s => (
          <div key={s.label} style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 10, padding: "1rem" }}>
            <div style={{ fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}>{s.val}</div>
            <div style={{ fontSize: 12, color: "#666", marginTop: 2 }}>{s.label}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: "1.25rem", borderBottom: "1px solid #e5e5e5" }}>
        {["overview", "by employee", "overdue"].map(tab => (
          <button key={tab} onClick={() => setAdminTab(tab)} style={{ padding: "8px 14px", fontSize: 13, background: "transparent", border: "none", borderBottom: adminTab === tab ? "2px solid #1D9E75" : "2px solid transparent", cursor: "pointer", color: adminTab === tab ? "#1D9E75" : "#666", textTransform: "capitalize", marginBottom: -1, minHeight: 44 }}>
            {tab}
          </button>
        ))}
      </div>
      {adminTab === "overview" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {allUsers.map(emp => {
            const empA = assignments.filter(a => a.user_id === emp.id);
            const done = empA.filter(a => a.completed).length;
            const od = empA.filter(a => !a.completed && new Date(a.due_date) < new Date()).length;
            const pct = empA.length ? Math.round((done / empA.length) * 100) : 0;
            const initials = emp.avatar || emp.name?.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();
            return (
              <div key={emp.id} style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 12, padding: "1rem 1.25rem" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
                  <div style={{ width: 36, height: 36, borderRadius: "50%", background: "#1D9E75", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 600, color: "#fff", flexShrink: 0 }}>{initials}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 500, color: "#1a1a1a" }}>{emp.name}</div>
                    <div style={{ fontSize: 12, color: "#666" }}>{done}/{empA.length} videos completed{od > 0 && <span style={{ color: "#E24B4A" }}> · {od} overdue</span>}</div>
                  </div>
                  <span style={{ fontSize: 14, fontWeight: 500, color: pct === 100 ? "#1D9E75" : "#1a1a1a" }}>{pct}%</span>
                </div>
                <div style={{ height: 6, background: "#f0f0f0", borderRadius: 3, overflow: "hidden" }}>
                  <div style={{ width: `${pct}%`, height: "100%", background: "#1D9E75", borderRadius: 3, transition: "width 0.4s" }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {adminTab === "by employee" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {allUsers.map(emp => {
            const empA = assignments.filter(a => a.user_id === emp.id);
            const initials = emp.avatar || emp.name?.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();
            return (
              <div key={emp.id} style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 12, padding: "1rem 1.25rem" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                  <div style={{ width: 32, height: 32, borderRadius: "50%", background: "#1D9E75", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 600, color: "#fff" }}>{initials}</div>
                  <span style={{ fontSize: 15, fontWeight: 500, color: "#1a1a1a" }}>{emp.name}</span>
                </div>
                {empA.length === 0 ? (
                  <p style={{ fontSize: 13, color: "#999", margin: 0 }}>No videos assigned.</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {empA.map(a => {
                      const vid = videos.find(v => v.id === a.video_id);
                      const status = a.completed ? { label: "Completed", color: "#0F6E56", bg: "#E1F5EE" } : dueDateStatus(a.due_date);
                      return (
                        <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid #f0f0f0" }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 13, color: "#1a1a1a" }}>{vid?.title}</div>
                            <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>{vid?.topic} · {a.progress}% watched</div>
                          </div>
                          <span style={{ fontSize: 11, fontWeight: 500, padding: "3px 8px", borderRadius: 6, background: status.bg, color: status.color, flexShrink: 0 }}>{status.label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {adminTab === "overdue" && (
        <div>
          {overdue.length === 0 ? (
            <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 12, padding: "2rem", textAlign: "center" }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>✅</div>
              <p style={{ margin: 0, fontSize: 14, color: "#666" }}>No overdue assignments.</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {overdue.map(a => {
                const emp = allUsers.find(u => u.id === a.user_id);
                const vid = videos.find(v => v.id === a.video_id);
                const status = dueDateStatus(a.due_date);
                return (
                  <div key={a.id} style={{ background: "#fff", border: "1px solid #F7C1C1", borderRadius: 12, padding: "1rem 1.25rem", display: "flex", gap: 12, alignItems: "center" }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 500, color: "#1a1a1a" }}>{vid?.title}</div>
                      <div style={{ fontSize: 12, color: "#666", marginTop: 2 }}>{emp?.name} · {a.progress}% watched</div>
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 500, padding: "3px 8px", borderRadius: 6, background: status.bg, color: status.color, flexShrink: 0 }}>{status.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function VideoPlayer({ av, onClose, onProgress }) {
  const { assignment, video } = av;
  const playerRef = useRef(null);
  const playerInstanceRef = useRef(null);
  const intervalRef = useRef(null);
  const [currentTime, setCurrentTime] = useState(assignment.watched_seconds || 0);

  const pct = Math.min(100, Math.round((currentTime / video.duration_seconds) * 100));

  const startTracking = useCallback(() => {
    clearInterval(intervalRef.current);
    intervalRef.current = setInterval(() => {
      if (playerInstanceRef.current && playerInstanceRef.current.getCurrentTime) {
        const t = Math.floor(playerInstanceRef.current.getCurrentTime());
        setCurrentTime(prev => {
          const newTime = Math.max(prev, t);
          onProgress(assignment.id, newTime, video.duration_seconds);
          return newTime;
        });
      }
    }, 5000);
  }, [assignment.id, video.duration_seconds, onProgress]);

  const stopTracking = useCallback(() => {
    clearInterval(intervalRef.current);
  }, []);

  useEffect(() => {
    const existingTag = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existingTag) {
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(tag);
    }

    const initPlayer = () => {
      if (!playerRef.current) return;
      playerInstanceRef.current = new window.YT.Player(playerRef.current, {
        videoId: video.youtube_id,
        playerVars: {
          start: Math.floor(assignment.watched_seconds || 0),
          rel: 0,
          modestbranding: 1,
        },
        events: {
          onStateChange: (e) => {
            if (e.data === window.YT.PlayerState.PLAYING) startTracking();
            else stopTracking();
          },
        },
      });
    };

    if (window.YT && window.YT.Player) {
      initPlayer();
    } else {
      window.onYouTubeIframeAPIReady = initPlayer;
    }

    return () => {
      stopTracking();
      if (playerInstanceRef.current && playerInstanceRef.current.destroy) {
        playerInstanceRef.current.destroy();
      }
    };
  }, []);

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 500, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "1rem" }} onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{ width: "100%", maxWidth: 700, background: "#111", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ background: "#000", aspectRatio: "16/9", position: "relative" }}>
          <div ref={playerRef} style={{ width: "100%", height: "100%", position: "absolute", inset: 0 }} />
        </div>
        <div style={{ padding: "1rem 1.25rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 500, color: "#fff" }}>{video.title}</div>
              <div style={{ fontSize: 12, color: "#888", marginTop: 2 }}>{video.topic}</div>
            </div>
            <button onClick={onClose} style={{ background: "transparent", border: "none", color: "#888", cursor: "pointer", fontSize: 20, lineHeight: 1, minWidth: 44, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>✕</button>
          </div>
          <div style={{ height: 4, background: "#333", borderRadius: 2, marginBottom: 8 }}>
            <div style={{ width: `${pct}%`, height: "100%", background: "#1D9E75", borderRadius: 2, transition: "width 0.5s" }} />
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 12, color: "#888" }}>{fmtDuration(currentTime)} / {fmtDuration(video.duration_seconds)}</span>
            <span style={{ fontSize: 11, fontWeight: 500, padding: "3px 8px", borderRadius: 6, background: pct >= 90 ? "#E1F5EE" : "#333", color: pct >= 90 ? "#0F6E56" : "#aaa" }}>
              {pct >= 90 ? "✓ Completed" : `${pct}% watched`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function AssignModal({ users, videos, val, setVal, onSave, onClose }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 600, display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem" }}>
      <div style={{ background: "#fff", borderRadius: 12, padding: "1.5rem", width: "100%", maxWidth: 400, fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
          <h3 style={{ margin: 0, fontWeight: 500, fontSize: 17, color: "#1a1a1a" }}>Assign video</h3>
          <button onClick={onClose} style={{ background: "transparent", border: "none", cursor: "pointer", fontSize: 18, color: "#666", minWidth: 44, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>✕</button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ fontSize: 13, color: "#555", display: "block", marginBottom: 6 }}>Employee</label>
            <select value={val.userId} onChange={e => setVal({ ...val, userId: e.target.value })} style={{ width: "100%", padding: "8px 12px", border: "1px solid #ddd", borderRadius: 8, fontSize: 14 }}>
              <option value="">Select employee…</option>
              {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 13, color: "#555", display: "block", marginBottom: 6 }}>Video</label>
            <select value={val.videoId} onChange={e => setVal({ ...val, videoId: e.target.value })} style={{ width: "100%", padding: "8px 12px", border: "1px solid #ddd", borderRadius: 8, fontSize: 14 }}>
              <option value="">Select video…</option>
              {videos.map(v => <option key={v.id} value={v.id}>[{v.topic}] {v.title}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 13, color: "#555", display: "block", marginBottom: 6 }}>Due date</label>
            <input type="date" value={val.dueDate} onChange={e => setVal({ ...val, dueDate: e.target.value })} style={{ width: "100%", boxSizing: "border-box", padding: "8px 12px", border: "1px solid #ddd", borderRadius: 8, fontSize: 14 }} />
          </div>
          <button onClick={onSave} style={{ padding: "10px", background: "#1D9E75", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 500, marginTop: 4, minHeight: 44 }}>
            Assign video
          </button>
        </div>
      </div>
    </div>
  );
}
