// View templates for the app shell. Each render function returns an HTML
// string injected into <main id="view">. Interactivity is wired centrally in
// app.js via delegated data-action handlers. Copy is taken from the final
// Figma prototype (polish-cause-11757856.figma.site).
//
// TRI-6 built the shell (home/progress/profile/setup, nav, guest state).
// TRI-11 adds the drill library, the workout builder, drill details, and the
// workout review with add / remove / reorder.

import {
  DRILLS,
  PRESET_NAME,
  PRESET_DRILLS,
  RECOMMENDED_REASON,
  getDrill,
  formatDuration,
  computeTotals,
  configureDrill,
  targetLabel,
  durationOptions,
  restOptions,
  fitsSpace,
  SPACE_LABELS,
  TARGET_MIN,
  TARGET_MAX,
} from "./drills.js";
import { drillDiagram } from "./diagram.js";
import {
  getCustom,
  getActive,
  getSource,
  getRemoved,
  isInCustom,
  getConfig,
  getActiveDrills,
  isOriginalOrder,
} from "./workout.js";
import { renderSession } from "./sessionviews.js";
import {
  getPrefs,
  GOALS,
  GOAL_LABELS,
  GOAL_TO_FOCUS,
  SKILL_LEVELS,
  SKILL_LABELS,
  SPACE_LEVELS,
} from "./prefs.js";
import { audioEnabled, speechSupported } from "./feedback.js";
import { trackingAvailable } from "./tracking.js";
import { getProgress, recommend, FOCUSES } from "./history.js";

// Escape untrusted text (e.g. the guest-chosen display name) before it is
// interpolated into markup, for both element content and attribute values.
function esc(s) {
  return String(s == null ? "" : s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

// Segmented control — a group of mutually-exclusive preference buttons. The
// chosen value shows an icon tick + "is-on" class, so it reads without colour.
function segmented(pref, value, opts, label) {
  const buttons = opts
    .map(
      ([v, l]) => `
      <button type="button" class="seg-btn ${v === value ? "is-on" : ""}" data-action="set-pref" data-pref="${pref}" data-value="${v}" aria-pressed="${v === value}">
        <span class="seg-tick" aria-hidden="true">${v === value ? "✓ " : ""}</span>${l}
      </button>`
    )
    .join("");
  return `<div class="seg" role="group" aria-label="${esc(label)}">${buttons}</div>`;
}

// On/off switch. The visible word ("On"/"Off") carries the state so meaning is
// never colour-only; aria-pressed exposes it to assistive tech.
function switchCtrl(pref, on, label, { action = "toggle-pref" } = {}) {
  const prefAttr = pref ? `data-pref="${pref}"` : "";
  return `
    <button type="button" class="switch ${on ? "is-on" : ""}" data-action="${action}" ${prefAttr} aria-pressed="${on}" aria-label="${esc(label)}">
      <span class="switch__track" aria-hidden="true"><span class="switch__thumb"></span></span>
      <span class="switch__state">${on ? "On" : "Off"}</span>
    </button>`;
}

// Inline SVG icons (aria-hidden; always paired with visible text).
const icon = {
  check: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M7.6 13.3 4.3 10l-1.1 1.1 4.4 4.4 9-9-1.1-1.1z"/></svg>',
  clock: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm1 8V5H9v6h5v-2Z"/></svg>',
  info: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm1 12H9V9h2Zm0-7H9V5h2Z"/></svg>',
  sample: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 17V3h2v12h12v2Zm4-3V8h2v6Zm4 0V5h2v9Zm4 0v-3h-2v3Z"/></svg>',
  target: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 3a5 5 0 1 0 0 10A5 5 0 0 0 10 5Zm0 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"/></svg>',
};

// Status pill — meaning via icon + text, never colour alone.
function pill(kind, label) {
  return `<span class="pill pill--${kind}">${icon[kind] || icon.info}<span>${label}</span></span>`;
}

// Figma-style tag chip (blue by default, orange accent).
function tag(label, tone = "blue") {
  return `<span class="tag tag--${tone}">${label}</span>`;
}

// --- Home ----------------------------------------------------------------

function home() {
  const presetTotals = computeTotals(PRESET_DRILLS);
  const benefits = [
    ["01", "Browse first", "Review drills and workouts before signing up."],
    ["02", "Guided training", "Run a guided workout with large touch controls and optional hands-free voice."],
    ["03", "See your progress", "After each session, progress saves on this device and recommendations come from your own history."],
  ]
    .map(
      ([n, t, d]) => `
      <li>
        <span class="num" aria-hidden="true">${n}</span>
        <h3>${t}</h3>
        <p>${d}</p>
      </li>`
    )
    .join("");

  return `
    <section class="view view--home" aria-labelledby="home-title">
      <div class="welcome-grid">
        <div class="welcome-copy">
          ${tag("Hockey training, made clear", "orange")}
          <h1 id="home-title">Smarter hockey training</h1>
          <p class="lead">
            Guided hockey workouts that help you practice puck control, hand speed,
            and keeping your eyes up.
          </p>

          <div class="cta-row">
            <a class="btn btn--primary" href="#/training">Explore Training <span aria-hidden="true">→</span></a>
            <a class="btn btn--secondary" href="#/setup">Set Up Now <span aria-hidden="true">→</span></a>
            <a class="btn btn--quiet" href="#/profile#settings">Settings <span aria-hidden="true">→</span></a>
          </div>

          <p class="account-note">
            <b>No account needed to explore.</b>
            <span>Your workouts, preferences, and progress already save on this device. Accounts for cross-device sync arrive in a later update.</span>
          </p>
        </div>

        <div class="welcome-visual">
          <div class="hero-rink" aria-hidden="true">
            <i class="hero-rink__line hero-rink__line--blue"></i>
            <i class="hero-rink__line hero-rink__line--red"></i>
            <i class="hero-rink__dot hero-rink__dot--one"></i>
            <i class="hero-rink__dot hero-rink__dot--two"></i>
            <span class="hero-rink__puck"></span>
            <svg viewBox="0 0 300 170" preserveAspectRatio="none" focusable="false">
              <path d="M28 123 C83 27, 152 151, 263 46" fill="none" stroke="#ff9e1b" stroke-width="4" stroke-dasharray="7 7" />
              <path d="M254 41 l11 7 -9 8" fill="none" stroke="#ff9e1b" stroke-width="4" />
            </svg>
          </div>
          <button type="button" class="welcome-stat" data-action="review-preset">
            <small>Preset workout</small>
            <b>${PRESET_NAME}</b>
            <span>${formatDuration(presetTotals.total)} total · ${PRESET_DRILLS.length} drills</span>
            <em>Review preset <span aria-hidden="true">→</span></em>
          </button>
        </div>
      </div>

      <ul class="benefit-row" aria-label="Ways to get started">${benefits}</ul>

      <p class="note">
        <b>Timers, navigation, guided sessions, optional voice, and saved progress all work in this demo.</b>
        <span>${
          trackingAvailable()
            ? "Camera tracking warns you when your head drops and estimates your reps live during a drill — turn it on in Profile or on any workout screen. Rep estimates aren’t saved to Progress yet."
            : "Camera coaching and live rep estimates need the full app running on your computer (see the README). This version runs timer-only, and the app labels it wherever it matters."
        }</span>
      </p>
    </section>`;
}

// --- Workout builder (Training) ------------------------------------------

function undoBanner(source) {
  const removed = getRemoved();
  if (!removed || removed.source !== source) return "";
  return `
    <div class="undo-banner" role="status">
      <span><b>${removed.name}</b> removed.</span>
      <button type="button" class="undo-btn" data-action="undo">Undo</button>
    </div>`;
}

// Space needed for a drill, checked against the player's "Available space"
// setting (Setup / Profile). Text carries the meaning, not colour.
function spaceFact(drill) {
  const space = getPrefs().space;
  const need = SPACE_LABELS[drill.space || "small"];
  return fitsSpace(drill, space)
    ? `<span class="space-fact">${icon.check} Space: ${need} · fits your space</span>`
    : `<span class="space-fact space-fact--warn">${icon.info} Needs ${need.toLowerCase()} space · more than your ${SPACE_LABELS[space].toLowerCase()} setting</span>`;
}

function builderDrillCard(drill, index) {
  const added = isInCustom(drill.name);
  const tone = index === 1 ? "orange" : "blue";
  const factTarget =
    drill.measurement === "repetitions"
      ? `Suggested target: ${targetLabel(drill)}`
      : "Suggested goal: complete the full interval";

  return `
    <article class="drill ${added ? "drill--selected" : ""}">
      <button type="button" class="drill-preview" data-action="open-drill" data-slug="${drill.slug}" aria-label="Open ${drill.name} details">
        ${drillDiagram(drill, { compact: true })}
        <span class="drill-preview__link">View drill diagram</span>
      </button>
      ${tag(drill.focus.toUpperCase(), tone)}
      <h3 class="drill__title">${drill.name}</h3>
      <p class="drill__goal">${drill.goal}</p>
      <div class="drill-facts">
        <span>${icon.clock} Default: ${drill.time}</span>
        <span>${icon.target} ${factTarget}</span>
        ${spaceFact(drill)}
      </div>
      <div class="drill-actions">
        <button type="button" class="details-link" data-action="open-drill" data-slug="${drill.slug}">View details</button>
        <button type="button" class="add-drill ${added ? "added" : ""}" data-action="add" data-name="${drill.name}" ${added ? "disabled" : ""}>
          ${added ? "✓ Already added" : "+ Add drill"}
        </button>
      </div>
    </article>`;
}

function yourWorkoutPanel() {
  const custom = getCustom();
  const config = getConfig("custom");
  const totals = computeTotals(custom, config);

  const listMarkup =
    custom.length === 0
      ? `<div class="empty-workout">
           <b>Your workout is empty.</b>
           <p>Add at least one drill to review or begin training.</p>
         </div>`
      : `<ol class="builder-workout-list">
           ${custom
             .map((name, i) => {
               const d = configureDrill(getDrill(name), config[name]);
               return `
             <li class="builder-workout-row">
               <span class="order-number">${i + 1}</span>
               <div class="builder-workout-row__info">
                 <b>${name}</b>
                 <small>Selected: ${formatDuration(d.activeSeconds)} · Goal: ${targetLabel(d)}</small>
               </div>
               <button type="button" class="row-remove" data-action="remove-custom" data-name="${name}" aria-label="Remove ${name}">Remove</button>
             </li>`;
             })
             .join("")}
         </ol>`;

  const options = DRILLS.map((d) => {
    const added = isInCustom(d.name);
    return `
      <button type="button" class="dropdown-option" data-action="add" data-name="${d.name}" data-search="${d.name.toLowerCase()} ${d.focus.toLowerCase()}" ${added ? "disabled" : ""}>
        <span><b>${d.name}</b><small>${d.focus} · Default: ${d.time}</small></span>
        <em>${added ? "Already added" : "Add"}</em>
      </button>`;
  }).join("");

  return `
    <section class="builder-section your-workout">
      <div class="builder-heading">
        ${tag("YOUR WORKOUT", "orange")}
        <h2>Your Workout</h2>
        <strong class="selected-count">${custom.length} ${custom.length === 1 ? "drill" : "drills"} selected</strong>
        <p>Your current session in training order.</p>
      </div>

      <div class="add-dropdown" data-dropdown>
        <label for="add-drill-search">Add a drill</label>
        <input id="add-drill-search" type="text" placeholder="Search drills" autocomplete="off" aria-expanded="false" aria-controls="drill-dropdown-menu" data-dropdown-input />
        <div class="dropdown-menu" id="drill-dropdown-menu" hidden>
          ${options}
          <p class="dropdown-empty" hidden>No drills match your search.</p>
          <button type="button" class="close-dropdown" data-action="close-dropdown">Close drill list</button>
        </div>
      </div>

      ${listMarkup}

      <div class="builder-total">
        <span><b>${formatDuration(totals.total)}</b> planned</span>
        <span>${formatDuration(totals.active)} active · ${formatDuration(totals.rest)} rest</span>
      </div>

      ${
        custom.length > 0
          ? `<button type="button" class="btn btn--primary builder-review-primary" data-action="review-custom">Review Workout <span aria-hidden="true">→</span></button>`
          : `<p class="empty-note">Add at least one drill to continue.</p>`
      }
    </section>`;
}

function training() {
  const presetTotals = computeTotals(PRESET_DRILLS);

  return `
    <section class="view view--builder" aria-labelledby="builder-title">
      <p class="eyebrow">Training <span aria-hidden="true">•</span> Workout Builder</p>
      <h1 id="builder-title">Build today’s <em>workout.</em></h1>
      <p class="lead">A drill is one exercise. A workout is the ordered sequence of drills you will complete in one session.</p>

      <section class="panel" id="database-workouts"></section>
      ${undoBanner("custom")}

      <div class="workout-builder">
        <section class="builder-section available-section">
          <div class="builder-heading">
            ${tag("AVAILABLE DRILLS")}
            <h2>Choose individual exercises</h2>
            <p>Browse details or add each drill once.</p>
          </div>
          <div class="drill-grid builder-drill-grid">
            ${DRILLS.map((d, i) => builderDrillCard(d, i)).join("")}
          </div>
        </section>

        ${yourWorkoutPanel()}
      </div>

      <section class="workout-strip preset-section">
        <div>
          ${tag("PRESET WORKOUTS")}
          <h2>${PRESET_NAME}</h2>
          <p>A ready-made sequence kept separate from your custom workout · ${PRESET_DRILLS.length} drills · ${formatDuration(presetTotals.total)} total</p>
        </div>
        <button type="button" class="btn btn--secondary" data-action="review-preset">Review Preset Workout <span aria-hidden="true">→</span></button>
      </section>

      <section class="workout-strip recommended-section">
        <div>
          ${tag("RECOMMENDED FOR YOU", "orange")}
          <h2>${PRESET_NAME}</h2>
          <p>${RECOMMENDED_REASON}</p>
          <div class="workout-meta">
            <span>${icon.clock} ${formatDuration(presetTotals.total)} total</span>
            <span>${icon.sample} ${PRESET_DRILLS.length} drills</span>
            <span>◈ Intermediate</span>
          </div>
        </div>
        <button type="button" class="btn btn--secondary" data-action="review-recommended">Review Recommended Workout <span aria-hidden="true">→</span></button>
      </section>

      <p class="note"><span>${pill("sample", "Sample data")} The recommended workout is a labeled demonstration until you have real saved progress.</span></p>
    </section>`;
}

// --- Drill detail --------------------------------------------------------

function drillDetail(slug) {
  const drill = getDrill(slug);
  if (!drill) return notFound();

  const added = isInCustom(drill.name);
  const custom = getCustom();

  const measurement =
    drill.measurement === "timed"
      ? "Complete the full interval with controlled technique"
      : drill.reps;

  const repBlock = drill.repDefinition
    ? `<div class="rep-definition">
         <b>What counts as one repetition?</b>
         <p>${drill.repDefinition}</p>
       </div>`
    : `<div class="rep-definition">
         <b>Timed drill</b>
         <p>No repetition count is used. Maintain the technique cue for the full ${drill.time} interval.</p>
       </div>`;

  return `
    <section class="view view--detail" aria-labelledby="detail-title">
      <button type="button" class="back-link" data-action="back-training"><span aria-hidden="true">←</span> Back to Workout Builder</button>

      <p class="eyebrow">Drill details <span aria-hidden="true">•</span> ${drill.focus.toUpperCase()}</p>

      <div class="heading-row">
        <div>
          <h1 id="detail-title">${drill.name}.</h1>
          <p class="lead">${drill.goal}</p>
        </div>
        <button type="button" class="add-drill large ${added ? "added" : ""}" data-action="add" data-name="${drill.name}" ${added ? "disabled" : ""}>
          ${added ? "✓ Already added" : "+ Add to workout"}
        </button>
      </div>

      <div class="drill-detail">
        <section class="demo">
          ${drillDiagram(drill)}
          <button type="button" class="demo-play" data-action="toggle-animate" aria-pressed="false">▶ Animate movement path</button>
          <div class="marker-guide">
            <b>Marker placement</b>
            <p>${drill.placement}</p>
          </div>
        </section>

        <section class="panel instruction-panel">
          <h3>How to perform it</h3>
          <ol class="how-to">
            ${drill.instructions.map((step) => `<li>${step}</li>`).join("")}
          </ol>
          <div class="detail-grid">
            <p><b>Default training goal</b>${drill.goal}</p>
            <p><b>Equipment</b>${drill.equipment}</p>
            <p><b>Environment</b>${drill.environment}</p>
            <p><b>Measurement</b>${measurement}</p>
            <p><b>Default work interval</b>${drill.time}</p>
            <p><b>Rest</b>${drill.restSeconds} seconds between drills</p>
            <p><b>Space needed</b>${SPACE_LABELS[drill.space || "small"]}${fitsSpace(drill, getPrefs().space) ? " · fits your space" : ` · more than your ${SPACE_LABELS[getPrefs().space].toLowerCase()} space setting`}</p>
          </div>
          ${repBlock}
          <div class="technique-cue">
            <b>Technique cue</b>
            <p>${drill.cue}</p>
          </div>
        </section>
      </div>

      <div class="page-actions">
        <button type="button" class="btn btn--secondary" data-action="back-training">Back to Workout Builder</button>
        ${
          custom.length > 0
            ? `<button type="button" class="btn btn--primary" data-action="review-custom">Review Workout · ${custom.length} <span aria-hidden="true">→</span></button>`
            : ""
        }
      </div>
    </section>`;
}

// --- Workout review (reorder) --------------------------------------------

// Per-drill settings on the review screen (TRI-5 / Figma "drill-settings"):
// duration, goal (rep drills), and rest after (every drill but the last).
function drillSettings(d, i, isLast) {
  const id = `${d.slug}-${i}`;
  const durations = durationOptions(d)
    .map((v) => `<option value="${v}" ${v === d.activeSeconds ? "selected" : ""}>${formatDuration(v)}</option>`)
    .join("");
  const rests = restOptions(d)
    .map((v) => `<option value="${v}" ${v === d.restSeconds ? "selected" : ""}>${v} sec</option>`)
    .join("");
  const goal =
    d.measurement === "repetitions"
      ? `<label class="drill-setting" for="goal-${id}">
           <span>Goal</span>
           <span class="drill-setting__goal">
             <input id="goal-${id}" type="number" inputmode="numeric" min="${TARGET_MIN}" max="${TARGET_MAX}" step="1" value="${d.targetCount}" data-drill-setting="targetCount" data-name="${d.name}" />
             <small>${d.targetUnit}</small>
           </span>
         </label>`
      : `<p class="drill-setting drill-setting--static"><span>Goal</span><b>Full interval</b></p>`;
  const rest = isLast
    ? `<p class="drill-setting drill-setting--static"><span>Rest after</span><b>None · last drill</b></p>`
    : `<label class="drill-setting" for="rest-${id}">
         <span>Rest after</span>
         <select id="rest-${id}" data-drill-setting="restSeconds" data-name="${d.name}">${rests}</select>
       </label>`;
  return `
    <div class="drill-settings" role="group" aria-label="${d.name} settings">
      <label class="drill-setting" for="dur-${id}">
        <span>Duration</span>
        <select id="dur-${id}" data-drill-setting="activeSeconds" data-name="${d.name}">${durations}</select>
      </label>
      ${goal}
      ${rest}
    </div>`;
}

function review() {
  const source = getSource();
  const drills = getActiveDrills();
  const list = drills.map((d) => d.name);
  const totals = computeTotals(list, getConfig());
  const title = source === "custom" ? "Custom Workout" : PRESET_NAME;
  const p = getPrefs();

  const orderList = drills
    .map((d, i) => {
      const name = d.name;
      const isLast = i === drills.length - 1;
      const restText = isLast ? "no rest after" : `${d.restSeconds} sec rest after`;
      return `
      <li class="reorder-row" draggable="true" data-index="${i}">
        <span class="drag-handle" aria-hidden="true">⋮⋮</span>
        <span class="order-number">${i + 1}</span>
        <button type="button" class="reorder-info" data-action="open-drill" data-slug="${d.slug}">
          <b>${name}</b>
          <small>Selected: ${formatDuration(d.activeSeconds)} active · ${targetLabel(d)} · ${restText}</small>
        </button>
        <div class="move-controls">
          <button type="button" data-action="move-up" data-index="${i}" aria-label="Move ${name} up" ${i === 0 ? "disabled" : ""}>↑<small>Up</small></button>
          <button type="button" data-action="move-down" data-index="${i}" aria-label="Move ${name} down" ${isLast ? "disabled" : ""}>↓<small>Down</small></button>
          <button type="button" class="remove-ctrl" data-action="remove-active" data-name="${name}" aria-label="Remove ${name}">×<small>Remove</small></button>
        </div>
        ${drillSettings(d, i, isLast)}
      </li>`;
    })
    .join("");

  const listMarkup =
    list.length === 0
      ? `<div class="empty-workout">
           <b>Your workout is empty.</b>
           <p>At least one drill is required. Return to the builder to continue.</p>
         </div>`
      : `<ol class="reorder-list-items">${orderList}</ol>
         <div class="editor-actions">
           <button type="button" class="btn btn--secondary btn--sm" data-action="restore-order" ${isOriginalOrder() ? "disabled" : ""}>↺ Restore original order</button>
           <span>Restores order only; settings and removed drills stay unchanged.</span>
         </div>`;

  return `
    <section class="view view--review" aria-labelledby="review-title">
      <button type="button" class="back-link" data-action="back-training"><span aria-hidden="true">←</span> Back to Workout Builder</button>

      <p class="eyebrow">${source.toUpperCase()} Workout <span aria-hidden="true">•</span> Review</p>

      <div class="heading-row">
        <div>
          <h1 id="review-title">${title}, <em>your plan.</em></h1>
          <p class="lead">Set the order, duration, goal, and rest. Every training screen uses exactly this plan.</p>
        </div>
        ${
          list.length > 0
            ? `<button type="button" class="btn btn--primary" data-action="choose-mode">Choose Training Mode <span aria-hidden="true">→</span></button>`
            : ""
        }
      </div>

      ${undoBanner(source)}

      <div class="review-layout">
        <section class="panel reorder-list">
          <div class="panel-top">
            <h3>${list.length} ${list.length === 1 ? "drill" : "drills"} selected</h3>
            <button type="button" class="text-link" data-action="back-training">Edit Workout</button>
          </div>
          <p class="reorder-hint"><span>${icon.info} Drag a row, or use the ↑ ↓ controls, to set the training order.</span></p>
          ${listMarkup}
        </section>

        <aside class="panel review-summary">
          <p class="section-label">PLANNED SESSION</p>
          <div class="summary-total">
            <b>${formatDuration(totals.total)}</b>
            <span>total</span>
          </div>
          <ul class="summary-breakdown">
            <li><span>Active work</span><b>${formatDuration(totals.active)}</b></li>
            <li><span>Rest between drills</span><b>${formatDuration(totals.rest)}</b></li>
            <li><span>Drills</span><b>${list.length}</b></li>
          </ul>
          <div class="setting setting--inline auto-next">
            <div class="setting__label"><b>Automatically start the next drill after rest</b><small>${
              p.autoNext
                ? "On: a three-second countdown starts when rest ends."
                : "Off: the next drill waits on the Ready screen."
            }</small></div>
            ${switchCtrl("autoNext", p.autoNext, "Automatically start the next drill after rest")}
          </div>
          <p class="note"><span>${icon.info} This plan drives the guided timer session. Changes to a preset stay on this review and never alter your custom workout.</span></p>
        </aside>
      </div>
    </section>`;
}

// --- Progress ------------------------------------------------------------

// Short date like "Mon, Nov 17".
function formatDate(ts) {
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

// Focus-balance bars from real completed-drill counts (icon + text + count,
// never colour alone).
function focusBars(byFocus) {
  const max = Math.max(1, ...FOCUSES.map((f) => byFocus[f] || 0));
  return FOCUSES.map((f) => {
    const n = byFocus[f] || 0;
    const pct = Math.round((n / max) * 100);
    return `
      <li class="focus-bar">
        <span class="focus-bar__label">${f}</span>
        <span class="focus-bar__track" aria-hidden="true"><span class="focus-bar__fill" style="width:${pct}%"></span></span>
        <span class="focus-bar__count">${n} drill${n === 1 ? "" : "s"}</span>
      </li>`;
  }).join("");
}

// A single, evidence-citing recommendation.
function recCard(r) {
  return `
    <li class="rec">
      <div class="rec__body">
        <b>${r.title}</b>
        <p>${r.text}</p>
        <p class="rec__evidence"><span class="coach-glyph" aria-hidden="true">${icon.info}</span><span>Because: ${r.evidence}</span></p>
      </div>
      ${
        r.drill
          ? `<button type="button" class="btn btn--secondary btn--sm" data-action="open-drill" data-slug="${r.drill.slug}">View ${r.drill.name} <span aria-hidden="true">→</span></button>`
          : `<a class="btn btn--secondary btn--sm" href="#/training">Build a workout <span aria-hidden="true">→</span></a>`
      }
    </li>`;
}

// Trend line vs the previous week — distinguishes "no prior data" from "zero".
function weekTrend(cur, prev) {
  if (prev.count === 0) {
    return cur.count === 0
      ? "No sessions logged last week either."
      : "No sessions last week to compare against yet.";
  }
  const diff = cur.count - prev.count;
  if (diff === 0) return `Same as last week (${prev.count}).`;
  return `${diff > 0 ? "▲" : "▼"} ${Math.abs(diff)} vs last week (${prev.count}).`;
}

function progressEmpty() {
  return `
    <section class="view view--progress" aria-labelledby="progress-title">
      <p class="eyebrow">Progress <span aria-hidden="true">•</span> Saved on this device</p>
      <h1 id="progress-title">Your <em>progress.</em></h1>
      <p class="lead">Your saved workouts and recommendations appear here.</p>
      <section class="panel" id="database-progress"></section>

      <div class="panel">
        <p class="section-label">GET STARTED</p>
        <h2>No saved workouts yet</h2>
        <p class="muted">Finish a guided session and it saves <b>on this device</b> — elapsed active time, which drills you completed, and your focus balance. Recommendations then come from your own history.</p>
        <p class="note"><span>${icon.info} Repetition counts aren’t measured in timer-only mode, so they won’t appear here — they’re not recorded as zero.</span></p>
        <div class="cta-row">
          <a class="btn btn--primary" href="#/training">Build a workout</a>
        </div>
      </div>

      <section class="panel" aria-label="Example of what Progress will show">
        <p class="section-label">EXAMPLE</p>
        <p>${pill("sample", "Example — not your data")} A preview of the focus balance you’ll see once you’ve trained.</p>
        <ul class="focus-list" aria-hidden="true">
          ${focusBars({ "Puck control": 4, Speed: 2, Coordination: 3, Awareness: 1 })}
        </ul>
      </section>
    </section>`;
}

function progress() {
  const prog = getProgress();
  if (!prog.all.length) return progressEmpty();

  const p = getPrefs();
  const recs = recommend({ goalFocus: GOAL_TO_FOCUS[p.primaryGoal] });
  const L = prog.latest;
  const w = prog.week;
  const m = prog.month;
  const at = prog.allTime;

  const skippedNote = L.skippedCount ? ` · ${L.skippedCount} skipped` : "";
  const latestStatus = L.endedEarly
    ? (L.partial ? "Ended early · 1 drill partial" : "Ended early") + skippedNote
    : L.skippedCount
    ? `Workout finished${skippedNote}`
    : "Full workout complete";

  const recList =
    recs.length > 0
      ? `<ul class="rec-list">${recs.map(recCard).join("")}</ul>`
      : `<p class="muted">Keep training — balanced, varied sessions mean no single suggestion stands out right now.</p>`;

  return `
    <section class="view view--progress" aria-labelledby="progress-title">
      <p class="eyebrow">Progress <span aria-hidden="true">•</span> Saved on this device</p>
      <h1 id="progress-title">Your <em>progress.</em></h1>
      <p class="lead">Built from your saved guided sessions.${prog.streak > 1 ? ` <b>${prog.streak}-day streak.</b>` : ""}</p>
      <section class="panel" id="database-progress"></section>
      <p>${pill("info", "Saved on this device")} Guest progress lives in this browser until accounts ship.</p>

      <section class="panel" aria-labelledby="latest-title">
        <p class="section-label">LATEST WORKOUT · ${formatDate(L.ts)}</p>
        <h2 id="latest-title">${latestStatus}</h2>
        <div class="summary-metrics">
          <div class="metric">
            <small>DRILLS COMPLETED</small>
            <b>${L.completedCount} of ${L.plannedCount}</b>
            <span>${L.source === "custom" ? "Custom workout" : "Preset workout"}${L.skippedCount ? ` · ${L.skippedCount} skipped` : ""}</span>
          </div>
          <div class="metric">
            <small>ACTIVE TIME</small>
            <b>${formatDuration(L.activeSeconds)}</b>
            <span>${formatDuration(L.restSeconds)} rest</span>
          </div>
          <div class="metric">
            <small>REPETITIONS</small>
            <b>Not measured</b>
            <span>Timer-only mode</span>
          </div>
        </div>
      </section>

      <div class="progress-cols">
        <section class="panel" aria-labelledby="week-title">
          <p class="section-label">THIS WEEK</p>
          <h3 id="week-title">${w.current.count} session${w.current.count === 1 ? "" : "s"}</h3>
          <ul class="summary-breakdown">
            <li><span>Active time</span><b>${formatDuration(w.current.activeSeconds)}</b></li>
            <li><span>Drills completed</span><b>${w.current.drillsCompleted}</b></li>
            <li><span>Full completions</span><b>${w.current.fullCompletions}</b></li>
          </ul>
          <p class="trend">${weekTrend(w.current, w.previous)}</p>
        </section>

        <section class="panel" aria-labelledby="month-title">
          <p class="section-label">LAST 30 DAYS</p>
          <h3 id="month-title">${m.count} session${m.count === 1 ? "" : "s"}</h3>
          <ul class="summary-breakdown">
            <li><span>Active time</span><b>${formatDuration(m.activeSeconds)}</b></li>
            <li><span>Drills completed</span><b>${m.drillsCompleted}</b></li>
            <li><span>Saved all-time</span><b>${at.count} session${at.count === 1 ? "" : "s"}</b></li>
          </ul>
        </section>
      </div>

      <section class="panel" aria-labelledby="focus-title">
        <p class="section-label">FOCUS BALANCE · ALL TIME</p>
        <h3 id="focus-title">Completed drills by focus</h3>
        <ul class="focus-list">${focusBars(at.byFocus)}</ul>
      </section>

      <section class="panel" aria-labelledby="recs-title">
        <p class="section-label">RECOMMENDED FOR YOU</p>
        <h3 id="recs-title">Based on your saved history</h3>
        <p class="muted">Simple, explainable rules — each suggestion shows the activity it’s based on. No hidden AI, nothing simulated.</p>
        ${recList}
      </section>

      <p class="note"><span>${icon.info} These are real metrics from your guided sessions: elapsed time and drill completion. Camera tracking’s head-down warnings show on each workout’s summary; live rep estimates show during camera drills but aren’t saved here yet.</span></p>
    </section>`;
}

// --- Profile -------------------------------------------------------------

function profile() {
  const p = getPrefs();
  const name = p.displayName.trim();
  const audioSupported = speechSupported();
  const audioOn = audioEnabled();

  return `
    <section class="view view--profile" aria-labelledby="profile-title">
      <p class="eyebrow">Profile <span aria-hidden="true">•</span> Guest &amp; settings</p>
      <h1 id="profile-title">Your <em>profile.</em></h1>
      <p class="lead">Set training preferences and accessibility options. Everything here works without an account.</p>

      <section class="panel profile-identity" aria-labelledby="identity-title">
        <p class="section-label">ACCOUNT</p>
        <h2 id="identity-title">${name ? `Training as ${esc(name)}` : "You’re training as a Guest"}</h2>
        <p>${pill("info", name ? `Guest · ${esc(name)}` : "Guest")} Browse drills, build workouts, train, and adjust settings with no account.</p>

        <div class="field">
          <label for="display-name">Display name <span class="field-opt">(optional)</span></label>
          <input id="display-name" type="text" maxlength="40" value="${esc(name)}" placeholder="Add a name for this device" autocomplete="name" data-pref="displayName" />
          <p class="field-hint">Shown on your profile. Stored only on this device.</p>
        </div>

        <div class="limits">
          <p class="limits__title">${icon.info} Guest vs. account</p>
          <ul>
            <li><b>As a guest (now):</b> workouts, preferences, and saved progress are kept <b>on this device</b> in your browser.</li>
            <li><b>With an account (a later update):</b> your data will sync and back up across devices.</li>
          </ul>
          <button class="btn btn--secondary" data-action="reset-guest">Reset guest data</button>
          <p class="muted">Local API mode also saves sessions and explicitly saved workouts in MySQL. Reset revokes database access; historical database rows are retained.</p>
          <p class="muted">Clearing your browser data removes guest progress. Account sign-in isn’t built yet, so there’s no sign-in button to click.</p>
        </div>
      </section>

      <section class="panel" id="settings" aria-labelledby="settings-title">
        <p class="section-label">SETTINGS</p>
        <h2 id="settings-title">Preferences</h2>
        <p class="note"><span>${icon.info} Settings live inside Profile (per the final Figma). Changes save instantly on this device.</span></p>

        <ul class="setting-list">
          <li class="setting">
            <div class="setting__label"><b>Training environment</b><small>Tailors drill guidance and optional weather tips.</small></div>
            ${segmented("environment", p.environment, [["indoor", "Indoor"], ["outdoor", "Outdoor"]], "Training environment")}
          </li>
          <li class="setting">
            <div class="setting__label"><b>Skill level</b><small>Frames how recommendations are worded.</small></div>
            ${segmented("skillLevel", p.skillLevel, SKILL_LEVELS.map((s) => [s, SKILL_LABELS[s]]), "Skill level")}
          </li>
          <li class="setting">
            <div class="setting__label"><b>Primary goal</b><small>Drives your drill recommendations on Progress.</small></div>
            ${segmented("primaryGoal", p.primaryGoal, GOALS.map((g) => [g, GOAL_LABELS[g]]), "Primary goal")}
          </li>
          <li class="setting">
            <div class="setting__label"><b>Available space</b><small>Drills that need more room are flagged in Training.</small></div>
            ${segmented("space", p.space, SPACE_LEVELS.map((v) => [v, SPACE_LABELS[v]]), "Available space")}
          </li>
        </ul>

        <p class="section-label settings-group">ACCESSIBILITY</p>
        <ul class="setting-list">
          <li class="setting">
            <div class="setting__label"><b>Large workout text</b><small>Bigger timers and workout text, easier to read at a distance.</small></div>
            ${switchCtrl("largeText", p.largeText, "Large workout text")}
          </li>
          <li class="setting">
            <div class="setting__label"><b>Reduced motion</b><small>Turns off diagram and interface animations.</small></div>
            ${switchCtrl("reducedMotion", p.reducedMotion, "Reduced motion")}
          </li>
        </ul>

        <p class="section-label settings-group">WORKOUT CUES</p>
        <ul class="setting-list">
          <li class="setting">
            <div class="setting__label"><b>Audio prompts</b><small>Spoken heads-up and “ten seconds left” cues during a session. Visual cues always show.</small></div>
            ${
              audioSupported
                ? switchCtrl(null, audioOn, "Audio prompts", { action: "toggle-audio-pref" })
                : `<span class="setting-off">${icon.info}<span>Not available in this browser</span></span>`
            }
          </li>
          <li class="setting">
            <div class="setting__label"><b>Automatically start next drill</b><small>Runs a three-second countdown when each between-drill rest ends. Off: the next drill waits on its Ready screen.</small></div>
            ${switchCtrl("autoNext", p.autoNext, "Automatically start next drill")}
          </li>
          <li class="setting">
            ${trainingModeSetting(p)}
          </li>
        </ul>

        <p class="section-label settings-group">OPTIONAL</p>
        <ul class="setting-list">
          <li class="setting">
            <div class="setting__label"><b>Location for outdoor weather tips</b><small>Optional. Used only for outdoor sessions. Declining never blocks indoor training.</small></div>
            ${switchCtrl("locationWeather", p.locationWeather, "Location for outdoor weather tips")}
          </li>
        </ul>
        ${
          p.locationWeather
            ? `<p class="note"><span>${icon.info} Location sharing is on. Outdoor weather tips arrive with outdoor mode in a later update; nothing is sent anywhere yet.</span></p>`
            : ""
        }

        <div class="settings-foot">
          <button type="button" class="btn btn--secondary btn--sm" data-action="reset-prefs">Reset to defaults</button>
        </div>
      </section>
    </section>`;
}

// Camera tracking is offered only when the local backend has Kem's vision
// engine built (GET /tracking/status) and the browser can open a camera.
function trainingModeSetting(p) {
  const available = trackingAvailable();
  if (available) {
    return `
            <div class="setting__label"><b>Camera tracking</b><small>Your camera watches your head, and the coach tells you when it drops toward the puck. Frames go to the local StickSmart server only and aren’t saved. Off: timer-only mode.</small></div>
            ${switchCtrl("cameraTracking", p.cameraTracking, "Camera tracking")}`;
  }
  return `
            <div class="setting__label"><b>Training mode</b><small>The working mode today.</small></div>
            <span class="setting-static"><b>Timer-only</b><small>${
              available === null ? "Checking for camera tracking…" : "Camera tracking needs the local StickSmart server with the vision engine built."
            }</small></span>`;
}

// --- Setup (training-mode handoff) ---------------------------------------

function setup() {
  const list = getActive();
  const source = getSource();
  const title = source === "custom" ? "your custom workout" : `the ${PRESET_NAME}`;

  const queued =
    list.length > 0
      ? `<div class="panel queued-panel">
           <p class="section-label">READY TO TRAIN</p>
           <h2>${list.length} ${list.length === 1 ? "drill" : "drills"} queued from ${title}</h2>
           <p class="muted">Your chosen order below is exactly what the guided session screens will run.</p>
           <ol class="queued-order">
             ${list
               .map((name) => `<li><span class="order-number">${getDrillIndex(list, name)}</span>${name}</li>`)
               .join("")}
           </ol>
           <p class="note"><span>${icon.info} This order feeds the guided timer session. Choose a mode from the workout review.</span></p>
         </div>`
      : `<p class="note"><span>${icon.info} Build or pick a workout first, then choose a training mode here.</span></p>`;

  const p = getPrefs();
  const audioSupported = speechSupported();

  return `
    <section class="view view--setup" aria-labelledby="setup-title">
      <p class="eyebrow">Setup <span aria-hidden="true">•</span> Optional</p>
      <h1 id="setup-title">Set up your <em>training.</em></h1>
      <p class="lead">A quick, optional setup tailors drills to you. You can skip it and start training right away — indoor training never requires any of these.</p>

      ${queued}

      <section class="panel setup-step" aria-labelledby="setup-env-title">
        <p class="section-label">1 · ENVIRONMENT</p>
        <h2 id="setup-env-title">Where will you train?</h2>
        <p class="muted">Indoor works with no extra setup. Outdoor can add weather tips if you choose to share your location.</p>
        ${segmented("environment", p.environment, [["indoor", "Indoor"], ["outdoor", "Outdoor"]], "Training environment")}
        ${
          p.environment === "outdoor"
            ? `<div class="setting setting--inline">
                 <div class="setting__label"><b>Location for weather tips</b><small>Optional. Declining never blocks training.</small></div>
                 ${switchCtrl("locationWeather", p.locationWeather, "Location for outdoor weather tips")}
               </div>`
            : ""
        }
      </section>

      <section class="panel setup-step" aria-labelledby="setup-profile-title">
        <p class="section-label">2 · PROFILE</p>
        <h2 id="setup-profile-title">Training level, space &amp; goal</h2>
        <div class="setup-field"><span>Skill level</span>${segmented("skillLevel", p.skillLevel, SKILL_LEVELS.map((s) => [s, SKILL_LABELS[s]]), "Skill level")}</div>
        <div class="setup-field"><span>Available space</span>${segmented("space", p.space, SPACE_LEVELS.map((v) => [v, SPACE_LABELS[v]]), "Available space")}<small class="field-hint">Small fits a hallway or garage corner; drills that need more room are flagged.</small></div>
        <div class="setup-field"><span>Primary goal</span>${segmented("primaryGoal", p.primaryGoal, GOALS.map((g) => [g, GOAL_LABELS[g]]), "Primary goal")}</div>
      </section>

      <section class="panel setup-step" aria-labelledby="setup-mode-title">
        <p class="section-label">3 · MODE</p>
        <h2 id="setup-mode-title">Training mode</h2>
        <p><b>Timer-only</b> is available now, with large glove-friendly touch controls${audioSupported ? " and optional spoken prompts" : ""}.</p>
        <p class="muted"><span>${icon.info}</span> ${
          trackingAvailable()
            ? "Camera tracking is available too: turn it on in Profile, or with the switch on any workout screen. Your camera’s frames stay on this computer and aren’t saved."
            : "Camera tracking needs the local StickSmart server with the vision engine built. Nothing here simulates camera measurements."
        }</p>
      </section>

      <div class="cta-row">
        ${
          list.length > 0
            ? `<button type="button" class="btn btn--primary" data-action="setup-continue">Save &amp; review workout <span aria-hidden="true">→</span></button>`
            : `<a class="btn btn--primary" href="#/training" data-action="setup-done">Save &amp; build a workout <span aria-hidden="true">→</span></a>`
        }
        <a class="btn btn--secondary" href="#/training">Skip — start without setup</a>
      </div>
      <p class="note"><span>${pill("info", p.setupComplete ? "Setup saved" : "Setup optional")} Your choices save automatically on this device. Change them anytime in Profile → Settings.</span></p>
    </section>`;
}

// 1-based position of a name within the list (defensive helper for setup).
function getDrillIndex(list, name) {
  return list.indexOf(name) + 1;
}

function notFound() {
  return `
    <section class="view" aria-labelledby="nf-title">
      <h1 id="nf-title">Page not found</h1>
      <p class="lead">That screen doesn't exist yet.</p>
      <div class="cta-row"><a class="btn btn--primary" href="#/home">Back to Home</a></div>
    </section>`;
}

const TITLES = {
  home: "Home",
  training: "Workout Builder",
  drill: "Drill Details",
  review: "Workout Review",
  session: "Guided Session",
  progress: "Progress",
  profile: "Profile",
  setup: "Set Up",
};

// Returns { html, title } for a route key. `param` carries the drill slug for
// the detail route.
export function renderView(route, param) {
  switch (route) {
    case "home":
      return { html: home(), title: TITLES.home };
    case "training":
      return { html: training(), title: TITLES.training };
    case "drill":
      return { html: drillDetail(param), title: TITLES.drill };
    case "review":
      return { html: review(), title: TITLES.review };
    case "session":
      return { html: renderSession(), title: TITLES.session };
    case "progress":
      return { html: progress(), title: TITLES.progress };
    case "profile":
      return { html: profile(), title: TITLES.profile };
    case "setup":
      return { html: setup(), title: TITLES.setup };
    default:
      return { html: notFound(), title: "Not found" };
  }
}
