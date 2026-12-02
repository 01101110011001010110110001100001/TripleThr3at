import { backendEnabled, getGuest, request, getDrills, getHistory, getSummary, resetGuest } from "./api.js";
import { getCustom, getConfig, replaceCustom } from "./workout.js";
import { getDrill, configureDrill } from "./drills.js";
import { clearHistory } from "./history.js";
import { resetPrefs } from "./prefs.js";

function add(parent, tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}

function button(parent, label, action) {
  const el = add(parent, "button", label);
  el.type = "button";
  el.className = "btn btn--secondary";
  el.onclick = async () => {
    el.disabled = true;
    try { await action(); }
    catch (error) { alert(error.message); }
    finally { el.disabled = false; }
  };
  return el;
}

// Explicit save/update keeps the existing offline builder independent.
async function saveCustom(id = null, title = "Custom Workout") {
  const names = getCustom();
  if (!names.length) throw new Error("Add at least one drill first.");
  await getGuest();
  const drills = await getDrills();
  const config = getConfig("custom");
  const steps = names.map(name => {
    const local = configureDrill(getDrill(name), config[name]); // durations chosen on Review
    const drill = drills.find(d => d.name === local?.name);
    if (!drill) throw new Error("Unknown drill: " + name);
    return { drill_id: drill.drill_id, target_seconds: local.activeSeconds };
  });
  await request(id ? `/workouts/${id}` : "/workouts", id ? "PUT" : "POST", { title, steps });
}

// Load the same theme on every page that uses the database controls.
const theme = document.createElement("style");
theme.id = "sticksmart-database-theme";
theme.textContent = "/* Database panels use the existing StickSmart colors. */\n.db-panel { padding: clamp(16px, 3vw, 28px); border-top: 3px solid var(--blue); }\n.db-panel[hidden] { display: none; }\n.db-head, .db-toolbar, .db-row { display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap; }\n.db-panel .db-kicker { color:var(--blue-strong); font-size:11px; font-weight:800; letter-spacing:.12em; margin:0 0 5px; }\n.db-panel .db-title { margin:0; font-size:clamp(22px,3vw,28px); }\n.db-badge,.db-tag { display:inline-flex; align-items:center; gap:7px; border-radius:99px; padding:5px 11px; font-size:12px; font-weight:700; background:#eef1f4; color:var(--muted); }\n.db-badge:before { content:\"\"; width:8px; height:8px; border-radius:50%; background:currentColor; }\n.db-badge.db-online,.db-tag { background:#e8f5ee; color:#226443; }\n.db-tag.db-early { background:#fff2df; color:#854c08; }\n.db-panel .db-description { color:var(--muted); margin:12px 0 20px; }\n.db-periods { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr)); gap:12px; }\n.db-period { background:var(--navy); color:white; border-radius:12px; padding:18px; border-left:3px solid var(--orange); min-width:0; }\n.db-period .db-period-title { color:#fff; font-size:14px; margin:0 0 14px; }\n.db-stats { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }\n.db-stat { display:flex; flex-direction:column; gap:5px; }\n.db-number { font-size:clamp(18px,2.5vw,26px); font-weight:800; line-height:1.15; overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }\n.db-label { display:block; color:var(--muted); font-size:12px; }\n.db-period .db-label { color:#c4d5e5; }\n.db-panel .db-note { font-size:12px; color:var(--muted); margin:12px 0 22px; }\n.db-panel .db-subtitle { font-size:17px; margin:0 0 12px; }\n.db-list { display:grid; gap:10px; }\n.db-row { padding:14px; border:1px solid var(--line); border-radius:10px; background:var(--paper); }\n.db-row-info { display:grid; gap:5px; flex:1 1 170px; min-width:0; }\n.db-row-title { overflow-wrap:anywhere; }\n.db-track { height:5px; border-radius:99px; background:#dce5ed; max-width:220px; overflow:hidden; }\n.db-fill { height:100%; background:var(--blue); border-radius:99px; }\n.db-toolbar { margin-bottom:16px; }\n.db-actions { display:flex; flex-wrap:wrap; gap:8px; }\n.db-actions .btn { font-size:13px; padding:9px 12px; }\n.db-panel .db-primary { background:var(--blue); color:white; border:1px solid var(--blue); }\n.db-panel .db-primary:hover { background:var(--blue-strong); }\n.db-panel .db-empty { padding:20px; border:1px dashed var(--line); border-radius:10px; text-align:center; color:var(--muted); margin:0; }\n[data-action=\"reset-guest\"] { color:var(--danger); border-color:#d9b8b8; }\n[data-action=\"reset-guest\"]:hover { background:#fff0f0; }\n@media(max-width:480px) { .db-actions { width:100%; } .db-actions .btn { flex:1 1 auto; } }\n";
theme.textContent += "\n.db-actions .db-delete { color:#b42318; border-color:#e7b9b5; } .db-actions .db-delete:hover { background:#fff0ef; }";
if (!document.getElementById(theme.id)) document.head.append(theme);

function block(parent, tag, cls, text = "") {
  const el = add(parent, tag, text);
  el.className = cls;
  return el;
}

function duration(seconds) {
  const n = Number(seconds) || 0;
  return n >= 60 ? `${Math.floor(n / 60)}m ${Math.floor(n % 60)}s` : `${n.toFixed(1)}s`;
}

export async function refreshDatabasePanel(root) {
  const panel = root.querySelector("#database-progress, #database-workouts");
  if (!panel) return;
  panel.replaceChildren();
  if (!backendEnabled) { panel.hidden = true; return; }
  panel.classList.add("db-panel");
  const progress = panel.id === "database-progress";
  const head = block(panel, "div", "db-head");
  const intro = block(head, "div", "db-intro");
  block(intro, "p", "db-kicker", progress ? "TRAINING INSIGHTS" : "YOUR LIBRARY");
  block(intro, "h2", "db-title", progress ? "Training overview" : "Saved workouts");
  const badge = block(head, "span", "db-badge", "Connecting…");
  const status = block(panel, "p", "db-description", "Loading your saved data…");
  status.setAttribute("role", "status");
  try {
    await getGuest();
    if (progress) {
      const [history, week, month] = await Promise.all([getHistory(), getSummary("week"), getSummary("month")]);
      if (!panel.isConnected) return;
      badge.textContent = "Database connected";
      badge.classList.add("db-online");
      status.textContent = "Your overall training activity.";
      const grid = block(panel, "div", "db-periods");
      for (const result of [week, month]) {
        const card = block(grid, "section", "db-period");
        block(card, "h3", "db-period-title", result.period === "week" ? "This week" : "This month");
        const stats = block(card, "div", "db-stats");
        for (const [value, label] of [[result.summary.total_workouts, "Sessions"], [result.summary.completed_drills, "Drills completed"], [duration(result.summary.total_seconds), "Unpaused time"]]) {
          const stat = block(stats, "div", "db-stat");
          block(stat, "strong", "db-number", String(value));
          block(stat, "span", "db-label", label);
        }
      }
      block(panel, "p", "db-note", "UTC calendar · Time includes rest and preparation. Demo timers are accelerated.");
      block(panel, "h3", "db-subtitle", "Recent sessions");
      const list = block(panel, "div", "db-list");
      if (!history.history.length) block(list, "p", "db-empty", "No sessions yet. Finish a guided workout to see your results here.");
      for (const row of history.history) {
        const line = block(list, "div", "db-row");
        const info = block(line, "div", "db-row-info");
        block(info, "strong", "db-row-title", row.title);
        block(info, "span", "db-label", `${row.completed_count} of ${row.planned_count} drills · ${duration(row.active_seconds)}`);
        const track = block(info, "div", "db-track");
        const fill = block(track, "div", "db-fill");
        fill.style.width = `${Math.min(100, Math.max(0, 100 * row.completed_count / (row.planned_count || 1)))}%`;
        block(line, "span", row.ended_early || row.status !== "completed" ? "db-tag db-early" : "db-tag", row.ended_early ? "Ended early" : row.status === "completed" ? "Completed" : row.status);
      }
    } else {
      const workouts = await request("/workouts");
      if (!panel.isConnected) return;
      badge.textContent = "Database connected";
      badge.classList.add("db-online");
      status.textContent = "Keep your favorite custom routines ready for your next training session.";
      const toolbar = block(panel, "div", "db-toolbar");
      const save = button(toolbar, "+ Save new custom workout", async () => { await saveCustom(); await refreshDatabasePanel(root); });
      save.className = "btn db-primary";
      const saved = workouts.filter(w => w.workout_type === "custom" && (w.title === "Custom Workout" || w.notes?.includes("sticksmart.saved")));
      block(toolbar, "span", "db-label", `${saved.length} saved · Presets stay separate`);
      const list = block(panel, "div", "db-list");
      if (!saved.length) block(list, "p", "db-empty", "Build a workout below, then save it here for next time.");
      for (const row of saved) {
        const line = block(list, "div", "db-row");
        const info = block(line, "div", "db-row-info");
        block(info, "span", "db-kicker", "CUSTOM ROUTINE");
        block(info, "strong", "db-row-title", row.title === "Custom Workout" ? `${row.title} #${row.workout_id}` : row.title);
        const actions = block(line, "div", "db-actions");
        button(actions, "Load workout", async () => {
          const detail = await request(`/workouts/${row.workout_id}`);
          const names = detail.steps.map(s => getDrill(s.drill_name)?.name);
          if (names.some(n => !n)) throw new Error("Workout contains an unsupported drill.");
          replaceCustom(names);
        });
        button(actions, "Update from builder", async () => { await saveCustom(row.workout_id, row.title); await refreshDatabasePanel(root); });
        button(actions, "Rename", async () => {
          const name = prompt("Enter a new workout name:", row.title);
          if (name === null) return;
          if (!name.trim() || name.trim().length > 150) throw new Error("Enter a name between 1 and 150 characters.");
          await request(`/workouts/${row.workout_id}`, "PATCH", { title: name.trim() });
          await refreshDatabasePanel(root);
        });
        const remove = button(actions, "Delete", async () => {
          if (!confirm(`Delete ${row.title}? Previous training results will be kept.`)) return;
          await request(`/workouts/${row.workout_id}`, "DELETE");
          await refreshDatabasePanel(root);
        });
        remove.classList.add("db-delete");
      }
    }
  } catch (error) {
    badge.textContent = "Offline";
    badge.classList.remove("db-online");
    status.textContent = "Database unavailable. Local features still work.";
    console.warn("Database panel:", error);
  }
}

export async function resetGuestData(trigger) {
  if (!confirm("Reset guest workouts, progress and preferences? Database access will be revoked, not physically deleted.")) return;
  trigger.disabled = true;
  try {
    await resetGuest();
    replaceCustom([]);
    clearHistory();
    resetPrefs();
    alert("Guest data reset.");
  } catch (error) {
    alert("Reset failed; data was not cleared: " + error.message);
  } finally { trigger.disabled = false; }
}
