import { useEffect, useState } from "react";
import { Authenticated, Unauthenticated, useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";

const TABS: Record<string, string[]> = {
  Dashboard: ["admin", "security", "report"], Passcodes: ["admin", "security", "staff"], "Gate check": ["admin", "security"],
  "Audit log": ["admin", "security", "report"], Departments: ["admin"], Users: ["admin"], Settings: ["admin"],
};
const fmt = (t: number) => new Date(t).toLocaleString([], { dateStyle: "short", timeStyle: "short" });
type Res = { ok: boolean; error?: string };
const useBranding = () => useQuery(api.settings.get);

function SignIn() {
  const { signIn } = useAuthActions();
  const brand = useBranding();
  const [step, setStep] = useState<"signIn" | "signUp" | "forgot" | { verify: string } | { reset: string }>("signIn");
  const [err, setErr] = useState(""), [info, setInfo] = useState("");
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setErr(""); setInfo("");
    const fd = new FormData(e.currentTarget), email = String(fd.get("email") ?? "");
    try {
      if (step === "signIn" || step === "signUp") {
        fd.set("flow", step); const r = await signIn("password", fd);
        if (!r.signingIn && step === "signUp") { setStep({ verify: email }); setInfo("We emailed you a code."); }
      } else if (step === "forgot") { await signIn("password", { email, flow: "reset" }); setStep({ reset: email }); setInfo("We emailed you a reset code."); }
      else if ("verify" in step) await signIn("password", { email: step.verify, code: String(fd.get("code")), flow: "email-verification" });
      else await signIn("password", { email: step.reset, code: String(fd.get("code")), newPassword: String(fd.get("newPassword")), flow: "reset-verification" });
    } catch { setErr(step === "signIn" ? "Wrong email or password." : step === "signUp" ? "Could not create the account. Use a password of 8+ characters." : "That code is wrong or expired. Request a new one."); }
  };
  const isObj = typeof step === "object";
  return (
    <form className="card auth" onSubmit={submit}>
      <h1>{brand?.orgName ?? "TFsecure"}</h1>
      {step === "signUp" && <input name="name" placeholder="Full name" required autoComplete="name" />}
      {!isObj && <input name="email" type="email" placeholder="Email" required autoComplete="email" />}
      {(step === "signIn" || step === "signUp") && <input name="password" type="password" placeholder="Password (8+ characters)" required minLength={8} autoComplete={step === "signIn" ? "current-password" : "new-password"} />}
      {isObj && <input name="code" placeholder="8-digit code from your email" inputMode="numeric" required />}
      {isObj && "reset" in step && <input name="newPassword" type="password" placeholder="New password (8+ characters)" required minLength={8} autoComplete="new-password" />}
      <button className="pri">{step === "signIn" ? "Sign in" : step === "signUp" ? "Create account" : step === "forgot" ? "Send reset code" : isObj && "verify" in step ? "Verify email" : "Set new password"}</button>
      {step === "signIn" && <><button type="button" onClick={() => setStep("signUp")}>Need an account? Sign up</button><button type="button" onClick={() => setStep("forgot")}>Forgot password?</button></>}
      {step !== "signIn" && <button type="button" onClick={() => setStep("signIn")}>Back to sign in</button>}
      <p className="ok">{info}</p><p className="err" role="alert">{err}</p>
    </form>
  );
}

function Dashboard() {
  const m = useQuery(api.metrics.overview);
  if (!m) return <section className="card"><p className="mute">Loading…</p></section>;
  const max = Math.max(1, ...Object.values(m.byKind));
  const tiles: [string, number][] = [["Active passcodes", m.active], ["Issued (24h)", m.issued24h], ["Entries granted (24h)", m.granted24h], ["Gate rejections (24h)", m.rejected24h], ["Denied actions (24h)", m.denied24h]];
  return (
    <section className="card"><h2>Last 24 hours</h2>
      <div className="tiles">{tiles.map(([l, n]) => <div className="tile" key={l}><b>{n}</b><span>{l}</span></div>)}</div>
      <h2>Passcodes issued by type</h2>
      {Object.entries(m.byKind).map(([k, n]) => <div className="bar" key={k}><span>{k}</span><i style={{ width: `${(n / max) * 100}%` }} /><b>{n}</b></div>)}
    </section>
  );
}

function Passcodes({ role }: { role: string }) {
  const rows = useQuery(api.passcodes.list) ?? [], depts = useQuery(api.departments.list) ?? [], brand = useBranding();
  const issue = useMutation(api.passcodes.issue), revoke = useMutation(api.passcodes.revoke);
  const [f, setF] = useState({ name: "", company: "", kind: "visitor" as "visitor" | "contractor" | "supplier", hours: 0, dept: "" }), [msg, setMsg] = useState("");
  const hours = f.hours || brand?.defaultHours || 4;
  const dn = (id?: string) => depts.find(d => d._id === id)?.name ?? "";
  const status = (p: (typeof rows)[number]) => p.revokedAt ? "Revoked" : p.usedAt ? "Used" : p.expiresAt < Date.now() ? "Expired" : "Active";
  return (
    <section className="card"><h2>Issue a passcode</h2>
      <div className="row">
        <input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Name" />
        <input value={f.company} onChange={e => setF({ ...f, company: e.target.value })} placeholder="Company (optional)" />
        <select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as any })}><option value="visitor">Visitor</option><option value="contractor">Contractor</option><option value="supplier">Supplier</option></select>
        <select value={f.dept} onChange={e => setF({ ...f, dept: e.target.value })}><option value="">Visiting: any department</option>{depts.map(d => <option key={d._id} value={d._id}>{d.name}</option>)}</select>
        <select value={hours} onChange={e => setF({ ...f, hours: +e.target.value })}>{[1, 4, 8, 24, 72].filter(h => h <= (brand?.maxHours ?? 72)).map(h => <option key={h} value={h}>Valid {h}h</option>)}</select>
        <button className="pri" onClick={async () => { const r = await issue({ visitorName: f.name, kind: f.kind, hours, company: f.company, hostDepartmentId: (f.dept || undefined) as Id<"departments"> | undefined }); setMsg(r.ok ? `Passcode ${r.code}. It is shown once, so share it now.` : r.error); if (r.ok) setF({ ...f, name: "", company: "" }); }}>Generate</button>
      </div>
      <p className="code-msg" aria-live="polite">{msg}</p>
      <div className="scroll"><table><thead><tr><th>Name</th><th>Company</th><th>Type</th><th>Visiting</th><th>Expires</th><th>Status</th><th /></tr></thead><tbody>
        {rows.map(p => <tr key={p._id}><td>{p.visitorName}</td><td>{p.company}</td><td>{p.kind}</td><td>{dn(p.hostDepartmentId)}</td><td>{fmt(p.expiresAt)}</td><td>{status(p)}</td>
          <td>{status(p) === "Active" && role !== "staff" && <button onClick={async () => { const r: Res = await revoke({ id: p._id }); if (!r.ok) setMsg(r.error!); }}>Revoke</button>}</td></tr>)}
      </tbody></table></div>
      {rows.length === 0 && <p className="mute">No passcodes yet. Enter a name above and generate one.</p>}
    </section>
  );
}

function Gate() {
  const validate = useMutation(api.passcodes.validate);
  const [code, setCode] = useState(""), [out, setOut] = useState<{ good: boolean; text: string } | null>(null);
  const T: Record<string, string> = { unknown: "Unknown passcode.", expired: "Passcode expired.", already_used: "Passcode already used.", revoked: "Passcode was revoked.", locked: "Gate locked for 10 minutes after repeated wrong codes. Contact a security admin." };
  return (
    <section className="card"><h2>Gate check</h2>
      <div className="row"><input value={code} onChange={e => setCode(e.target.value)} inputMode="numeric" maxLength={6} placeholder="6-digit passcode" />
        <button className="pri" onClick={async () => { const r = await validate({ code }); setOut(!r.ok ? { good: false, text: r.error } : r.result === "granted" ? { good: true, text: `Open gate for ${r.visitor}.` } : { good: false, text: T[r.result] ?? r.result }); setCode(""); }}>Check</button></div>
      {out && <p className={out.good ? "ok" : "err"} aria-live="polite">{out.text}</p>}
    </section>
  );
}

function Audit() {
  const rows = useQuery(api.audit.recent) ?? [];
  return (<section className="card"><h2>Audit log</h2><div className="scroll"><table><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Detail</th><th>Result</th></tr></thead><tbody>
    {rows.map(a => <tr key={a._id}><td>{fmt(a.at)}</td><td>{a.name}</td><td>{a.action}</td><td>{a.detail}</td><td className={a.ok ? "ok" : "err"}>{a.ok ? "Allowed" : "Denied"}</td></tr>)}
  </tbody></table></div>{rows.length === 0 && <p className="mute">Nothing recorded yet.</p>}</section>);
}

function Departments() {
  const rows = useQuery(api.departments.list) ?? [], add = useMutation(api.departments.add), remove = useMutation(api.departments.remove);
  const [name, setName] = useState(""), [msg, setMsg] = useState("");
  return (<section className="card"><h2>Departments</h2>
    <div className="row"><input value={name} onChange={e => setName(e.target.value)} placeholder="New department" /><button className="pri" onClick={async () => { const r: Res = await add({ name }); setMsg(r.ok ? "" : r.error!); if (r.ok) setName(""); }}>Add department</button></div>
    <p className="err">{msg}</p>
    {rows.map(d => <div className="line" key={d._id}><span>{d.name}</span><button onClick={() => confirm(`Remove ${d.name}? Staff assigned to it become unassigned.`) && remove({ id: d._id })}>Remove</button></div>)}
    {rows.length === 0 && <p className="mute">No departments yet. Add one so visitors can be linked to where they are going.</p>}
  </section>);
}

function Users({ meId }: { meId: string }) {
  const rows = useQuery(api.users.list) ?? [], depts = useQuery(api.departments.list) ?? [];
  const setRole = useMutation(api.users.setRole), setActive = useMutation(api.users.setActive), setDept = useMutation(api.users.setDepartment);
  const [msg, setMsg] = useState("");
  const run = async (p: Promise<Res>) => { const r = await p; setMsg(r.ok ? "" : r.error!); };
  return (<section className="card"><h2>Users and roles</h2><p className="err">{msg}</p><div className="scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Department</th><th>Status</th></tr></thead><tbody>
    {rows.map(u => { const self = u._id === meId; return <tr key={u._id}><td>{u.name}</td><td>{u.email}</td>
      <td><select disabled={self} value={u.role} onChange={e => run(setRole({ profileId: u._id, role: e.target.value as any }))}>{["admin", "security", "staff", "report"].map(r => <option key={r}>{r}</option>)}</select></td>
      <td><select disabled={self} value={u.departmentId ?? ""} onChange={e => run(setDept({ profileId: u._id, departmentId: (e.target.value || undefined) as any }))}><option value="">None</option>{depts.map(d => <option key={d._id} value={d._id}>{d.name}</option>)}</select></td>
      <td><button disabled={self} onClick={() => run(setActive({ profileId: u._id, active: u.active === false }))}>{u.active === false ? "Activate" : "Deactivate"}</button></td></tr>; })}
  </tbody></table></div></section>);
}

function Settings() {
  const s = useBranding(), save = useMutation(api.settings.update);
  const [f, setF] = useState<any>(null), [msg, setMsg] = useState("");
  useEffect(() => { if (s && !f) setF(s); }, [s]);
  if (!f) return null;
  return (<section className="card"><h2>Branding and defaults</h2><div className="stack">
    <label>Organisation name<input value={f.orgName} onChange={e => setF({ ...f, orgName: e.target.value })} /></label>
    <label>Accent colour<input type="color" value={f.accent} onChange={e => setF({ ...f, accent: e.target.value })} /></label>
    <label>Default passcode validity (hours)<input type="number" min={1} value={f.defaultHours} onChange={e => setF({ ...f, defaultHours: +e.target.value })} /></label>
    <label>Maximum validity (hours)<input type="number" min={1} max={168} value={f.maxHours} onChange={e => setF({ ...f, maxHours: +e.target.value })} /></label>
    <button className="pri" onClick={async () => { const r: Res = await save(f); setMsg(r.ok ? "Saved." : r.error!); }}>Save settings</button><p className="ok" aria-live="polite">{msg}</p></div></section>);
}

function Bell() {
  const items = useQuery(api.notifications.mine) ?? [], markAll = useMutation(api.notifications.markAllRead), [open, setOpen] = useState(false);
  const unread = items.filter(n => !n.read).length;
  return (<div className="bell"><button aria-label={`Notifications, ${unread} unread`} onClick={() => { setOpen(!open); if (!open && unread) markAll(); }}>Alerts{unread > 0 && <span className="badge">{unread}</span>}</button>
    {open && <div className="pop">{items.length === 0 ? <p className="mute">No alerts.</p> : items.map(n => <p key={n._id} className={n.kind === "security" ? "err" : ""}>{n.message}<small> {fmt(n.at)}</small></p>)}</div>}</div>);
}

function Shell() {
  const { signOut } = useAuthActions(), me = useQuery(api.users.me), brand = useBranding(), ensure = useMutation(api.users.ensureProfile), [tab, setTab] = useState("");
  useEffect(() => { if (me === null) ensure(); }, [me]);
  useEffect(() => { if (brand) document.documentElement.style.setProperty("--sig", brand.accent); }, [brand]);
  if (!me) return <p className="mute pad">Loading…</p>;
  if (me.active === false) return <div className="card auth"><h1>Account deactivated</h1><p>Ask your administrator to reactivate your account.</p><button onClick={() => signOut()}>Sign out</button></div>;
  const tabs = Object.keys(TABS).filter(t => TABS[t].includes(me.role)), active = tabs.includes(tab) ? tab : tabs[0];
  return (
    <div className="wrap">
      <header><h1>{brand?.orgName}</h1><span>{me.name} · {me.role}</span><Bell /><button onClick={() => signOut()}>Sign out</button></header>
      <nav>{tabs.map(t => <button key={t} aria-selected={t === active} onClick={() => setTab(t)}>{t}</button>)}</nav>
      {active === "Dashboard" && <Dashboard />}{active === "Passcodes" && <Passcodes role={me.role} />}{active === "Gate check" && <Gate />}{active === "Audit log" && <Audit />}
      {active === "Departments" && <Departments />}{active === "Users" && <Users meId={me._id} />}{active === "Settings" && <Settings />}
      {tabs.length === 0 && <p className="mute">Your role has no screens yet.</p>}
    </div>
  );
}
export default function App() { return <><Unauthenticated><SignIn /></Unauthenticated><Authenticated><Shell /></Authenticated></>; }
