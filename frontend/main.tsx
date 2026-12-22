import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import {
  Activity,
  ArrowRight,
  CalendarDays,
  Clock3,
  Users,
  LogOut,
  HeartPulse,
  CheckCircle2,
  Plus,
  Radio,
  Stethoscope,
} from "lucide-react";
import { BarChart, Bar, XAxis, Tooltip, ResponsiveContainer } from "recharts";
import "./style.css";
const date = (v: string) =>
  new Date(v).toLocaleString([], {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
const label = (s: string) => s.toLowerCase().replaceAll("_", " ");
const brand = (
  <strong className="brand">
    <Activity />
    MediQueue
  </strong>
);
async function api(path: string, body?: any) {
  const res = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + sessionStorage.token,
    },
    body: JSON.stringify(body),
  });
  if (res.status === 401 && path != "/auth") {
    sessionStorage.clear();
    location.reload();
  }
  const data = await res
    .json()
    .catch(() => ({ error: "Too many attempts. Try again later." }));
  if (!res.ok) throw Error(data.error);
  return data;
}
function Login() {
  const [register, toggle] = useState(false),
    [error, set] = useState(""),
    [pending, wait] = useState(false);
  return (
    <main className="login">
      <article>
        {brand}
        <section>
          <div className="pulse">
            <HeartPulse size={76} />
          </div>
          <small>OUTPATIENT CARE</small>
          <h1>
            Less time waiting.
            <br />
            More time for care.
          </h1>
          <p>
            Book your visit, follow your place in line and see changes as they
            happen.
          </p>
        </section>
        <span>Patient & staff portal</span>
      </article>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          try {
            sessionStorage.token = (
              await api("/auth", {
                ...Object.fromEntries(new FormData(e.currentTarget)),
                register,
              })
            ).token;
            location.reload();
          } catch (e) {
            set(e.message);
            wait(false);
          }
        }}
      >
        <h2>{register ? "Create patient account" : "Welcome back"}</h2>
        <p>
          {register
            ? "Register to schedule your first visit."
            : "Sign in to your MediQueue account."}
        </p>
        {register && (
          <label>
            Full name
            <input name="name" required />
          </label>
        )}
        <label>
          Email address
          <input
            name="email"
            type="email"
            placeholder="you@example.com"
            required
          />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            placeholder="At least 10 characters"
            minLength={10}
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={pending}>
          {register ? "Create account" : "Sign in"}
          <ArrowRight />
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            toggle(!register);
            set("");
          }}
        >
          {register
            ? "Already registered? Sign in"
            : "New patient? Create an account"}
        </button>
      </form>
    </main>
  );
}
function Portal() {
  const [data, set] = useState<any>(),
    [message, notice] = useState(""),
    [selected, pick] = useState(""),
    [query, search] = useState(""),
    [panel, open] = useState(""),
    [busy, wait] = useState(false),
    [live, connect] = useState(false);
  useEffect(() => {
    let seq = 0,
      last = "";
    async function load() {
      const n = ++seq;
      try {
        const next = await api("/api/state");
        if (n !== seq) return;
        const snapshot = JSON.stringify(next.tokens);
        if (last && snapshot !== last) notice("Your queue has been updated.");
        last = snapshot;
        set(next);
      } catch (e) {
        notice(e.message);
      }
    }
    const socket = io({ auth: { token: sessionStorage.token } });
    socket
      .on("refresh", load)
      .on("connect", () => {
        connect(true);
        load();
      })
      .on("disconnect", () => connect(false));
    load();
    const timer = setInterval(load, 30000);
    return () => {
      socket.disconnect();
      clearInterval(timer);
    };
  }, []);
  if (!data)
    return <div className="p-10">{message || "Loading sessions…"}</div>;
  const { user, slots, doctors, tokens } = data,
    admin = user.role === "admin",
    patient = user.role === "patient";
  const doctor = (id: string) => doctors.find((d) => d.id === id);
  const byId = (id: string) => slots.find((s) => s.id === id);
  const available = slots
    .filter((s) => user.role !== "doctor" || user.doctor_id === s.doctor_id)
    .filter((s) => {
      const d = doctor(s.doctor_id);
      return (d.name + " " + d.specialization)
        .toLowerCase()
        .includes(query.toLowerCase());
    });
  const slot =
    available.find((s) => s.id === selected) ||
    available.find((s) => Date.parse(s.start_time) + 3600000 > Date.now()) ||
    available[0];
  const list = tokens.filter((t) => patient || t.slot_id === slot?.id);
  const current = list.find((t) => t.status === "CALLED");
  const active = list.filter((t) => t.status === "ACTIVE");
  const history = list.filter((t) =>
    ["COMPLETED", "CANCELLED"].includes(t.status),
  );
  const waiting = list.filter((t) => t.status === "WAITLISTED");
  async function act(action: string, fields: any = {}) {
    wait(true);
    notice("");
    try {
      const res = await api("/api/action", {
        slot_id: slot?.id,
        action,
        ...fields,
      });
      notice(res.status ? "Booking · " + label(res.status) : "Changes saved");
      open("");
      set(await api("/api/state"));
    } catch (e) {
      notice(e.message);
    } finally {
      wait(false);
    }
  }
  function row(t: any) {
    const s = byId(t.slot_id);
    return (
      <div key={t.id} className="row">
        <b className="number">#{String(t.number).padStart(3, "0")}</b>
        <div className="grow">
          <b>
            {patient
              ? "Dr. " + doctor(t.doctor_id).name
              : t.name || t.patient_id.replace(/^guest:/, "")}
          </b>
          <p>
            {patient ? date(s.start_time) : label(t.source)}
            {t.position
              ? " · Position " +
                t.position +
                " · ~" +
                (Math.max(
                  0,
                  Math.ceil((Date.parse(s.start_time) - Date.now()) / 60000),
                ) +
                  (t.position - 1) * 10) +
                " min"
              : ""}
          </p>
        </div>
        <small className={t.status}>
          {t.status === "CALLED" ? "Now serving" : label(t.status)}
        </small>
        {(admin || patient) && ["ACTIVE", "WAITLISTED"].includes(t.status) && (
          <button
            className="ghost"
            disabled={busy}
            onClick={() =>
              confirm("Cancel this visit?") &&
              act("cancel", { slot_id: t.slot_id, id: t.id })
            }
          >
            Cancel
          </button>
        )}
      </div>
    );
  }
  const d = slot && doctor(slot.doctor_id);
  const stats = [
    ["In queue", active.length, Users],
    ["Waitlisted", waiting.length, Clock3],
    [
      "Completed",
      history.filter((t) => t.status === "COMPLETED").length,
      CheckCircle2,
    ],
  ] as const;
  return (
    <>
      <header>
        {brand}
        <span className="grow" />
        <small>
          <Radio size={15} />
          {live ? "Live" : "Reconnecting"}
        </small>
        <b>{user.name}</b>
        <button
          className="ghost"
          aria-label="Sign out"
          onClick={() => {
            sessionStorage.clear();
            location.reload();
          }}
        >
          <LogOut size={18} />
        </button>
      </header>
      <main className="page">
        <div className="flex flex-wrap gap-3 items-center">
          <div className="grow">
            <p className="eyebrow">{user.role} workspace</p>
            <h2>
              {patient
                ? "My visits"
                : admin
                  ? "Clinic overview"
                  : "Consultations"}
            </h2>
          </div>
          {admin && (
            <>
              <button className="outline" onClick={() => open("doctor")}>
                <Plus />
                Doctor
              </button>
              <button onClick={() => open("schedule")}>
                <CalendarDays />
                New session
              </button>
            </>
          )}
        </div>
        {message && (
          <div className="toast" role="status">
            {message}
            <button className="ghost" onClick={() => notice("")}>
              Dismiss
            </button>
          </div>
        )}
        <section className="layout">
          <aside className="card">
            <h3>
              <Stethoscope />
              {patient ? "Find a doctor" : "Sessions"}
            </h3>
            {user.role !== "doctor" && (
              <input
                type="search"
                placeholder="Doctor or department"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            )}
            {available.length === 0 && <p>No matching sessions.</p>}
            <div className="scroll">
              {available.map((s) => {
                const doc = doctor(s.doctor_id);
                return (
                  <button
                    key={s.id}
                    className={"slot " + (slot === s ? "picked" : "")}
                    onClick={() => pick(s.id)}
                  >
                    <b>Dr. {doc.name}</b>
                    <p>
                      {doc.specialization} · {date(s.start_time)}
                    </p>
                    <span>
                      {label(s.doctor_status)} ·{" "}
                      {Math.max(0, s.effective_capacity - s.used)} open
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
          <div className="grid gap-5 min-w-0 content-start">
            {slot && (
              <article className="hero">
                <p className="eyebrow">
                  {d.specialization} · {label(slot.doctor_status)}
                </p>
                <h2>Dr. {d.name}</h2>
                <p>
                  {date(slot.start_time)} · {slot.used} of{" "}
                  {slot.effective_capacity} seats used
                </p>
                <div className="flex gap-2 flex-wrap mt-5">
                  {patient || admin ? (
                    <button
                      disabled={
                        busy ||
                        slot.doctor_status === "ABSENT" ||
                        Date.parse(slot.start_time) + 3600000 < Date.now()
                      }
                      onClick={() => (patient ? act("book") : open("book"))}
                    >
                      <Plus />
                      {admin
                        ? "Register walk-in"
                        : slot.used >= slot.effective_capacity
                          ? "Join waitlist"
                          : "Book visit"}
                    </button>
                  ) : null}
                  {!patient && (
                    <>
                      <button
                        disabled={busy || (!current && !active.length)}
                        onClick={() =>
                          current
                            ? act("complete", { id: current.id })
                            : act("call")
                        }
                      >
                        {current ? "Complete visit" : "Call next"}
                        <ArrowRight />
                      </button>
                      <button onClick={() => open("status")}>
                        Update session
                      </button>
                    </>
                  )}
                </div>
              </article>
            )}
            <div className="grid grid-cols-3 gap-3">
              {stats.map(([key, value, Icon]) => (
                <div className="card stat" key={key}>
                  <Icon />
                  <h2>{value}</h2>
                  <p>{key}</p>
                </div>
              ))}
            </div>
            <div className="card">
              <h3>
                <Users />
                {patient ? "My appointments" : "Patient queue"}
              </h3>
              {current && list.filter((t) => t.status === "CALLED").map(row)}
              {active.map(row)}
              {waiting.map(row)}
              {!current && !active.length && !waiting.length && (
                <p>No upcoming visits in this queue.</p>
              )}
            </div>
            {history.length > 0 && (
              <details className="card">
                <summary>Visit history ({history.length})</summary>
                {history.map(row)}
              </details>
            )}
            {admin && doctors.length > 0 && (
              <div className="card">
                <h3>Bookings by doctor</h3>
                <ResponsiveContainer width="100%" height={185}>
                  <BarChart
                    data={doctors.map((doc) => ({
                      name: doc.name,
                      visits: tokens.filter(
                        (t) =>
                          t.doctor_id === doc.id && t.status !== "CANCELLED",
                      ).length,
                    }))}
                  >
                    <XAxis dataKey="name" fontSize={11} />
                    <Tooltip />
                    <Bar
                      dataKey="visits"
                      fill="#087965"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>
      </main>
      {panel && (
        <div className="overlay">
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault();
              const b: any = Object.fromEntries(new FormData(e.currentTarget));
              if (b.capacity) b.capacity = +b.capacity;
              if (b.delay) b.delay = +b.delay;
              if (b.start) b.start = new Date(b.start).toISOString();
              act(panel, b);
            }}
          >
            <h3>
              {
                {
                  doctor: "Add doctor",
                  schedule: "New session",
                  status: "Update session",
                  book: "Register walk-in",
                }[panel]
              }
            </h3>
            {panel === "doctor" &&
              ["name", "specialization", "email", "password"].map((k) => (
                <label key={k}>
                  {k === "specialization" ? "Department" : k}
                  <input
                    name={k}
                    required
                    type={["email", "password"].includes(k) ? k : "text"}
                  />
                </label>
              ))}
            {panel === "schedule" && (
              <>
                <label>
                  Doctor
                  <select name="doctor_id" required>
                    {doctors.map((d) => (
                      <option value={d.id} key={d.id}>
                        {d.name} · {d.specialization}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Start time
                  <input name="start" type="datetime-local" required />
                </label>
              </>
            )}
            {panel === "status" && (
              <>
                <label>
                  Availability
                  <select name="status" defaultValue={slot.doctor_status}>
                    <option>AVAILABLE</option>
                    <option>DELAYED</option>
                    <option>ABSENT</option>
                  </select>
                </label>
                <label>
                  Delay in minutes
                  <input
                    type="number"
                    min="0"
                    defaultValue="0"
                    name="delay"
                    required
                  />
                </label>
              </>
            )}
            {admin && ["status", "schedule"].includes(panel) && (
              <label>
                Session capacity
                <input
                  type="number"
                  name="capacity"
                  min="1"
                  max="200"
                  defaultValue={panel === "status" ? slot.max_capacity : 10}
                  required
                />
              </label>
            )}
            {panel === "book" && (
              <>
                <label>
                  Patient name or reference
                  <input name="patient" required />
                </label>
                <label>
                  Priority
                  <select name="source">
                    {["WALK_IN", "FOLLOW_UP", "PAID", "EMERGENCY"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <div className="flex gap-2">
              <button disabled={busy}>Save</button>
              <button type="button" className="ghost" onClick={() => open("")}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  sessionStorage.token ? <Portal /> : <Login />,
);
