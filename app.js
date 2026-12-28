import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://xwacyqrwahwvklsdlpmz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_MEmQ6mCjEhXdPPb4sI4ecA_JA1AMLwv";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const SIGNED_URL_TTL_SEC = 60 * 60;

const TECHNIQUES = [
    "Normal",
    "Bi-set",
    "Drop-set",
    "Pirâmide",
    "Rest-pause",
    "Super-slow"
];

const TECHNIQUE_HINTS = {
    "Normal": "Execução controlada com descanso padrão.",
    "Bi-set": "Execute dois exercícios em sequência sem pausa entre eles.",
    "Drop-set": "Na última série, reduza a carga e continue até a falha técnica.",
    "Pirâmide": "Aumente a carga e reduza as repetições a cada série.",
    "Rest-pause": "Vá próximo da falha, pause 10–15s e faça mais curtas.",
    "Super-slow": "Fase excêntrica de 4s+ para máxima tensão."
};

const MODALITIES_OPTIONS = [
    "Musculação",
    "Jiu-Jitsu",
    "Muay Thai",
    "Corrida",
    "Mobilidade",
    "Boxe"
];

const DAY_NAMES = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const DOW_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function defaultPlanTemplate() {
    return {
        1: {
            name: "Push A",
            focus: "Peito, Ombros e Tríceps",
            exercises: [
                { sort_order: 1, name: "Supino inclinado com halteres", sets: 4, reps: "8-10", rest_text: "90s", technique: "Normal" },
                { sort_order: 2, name: "Desenvolvimento militar", sets: 3, reps: "8-12", rest_text: "90s", technique: "Pirâmide" },
                { sort_order: 3, name: "Elevação lateral", sets: 4, reps: "12-15", rest_text: "60s", technique: "Drop-set" },
                { sort_order: 4, name: "Tríceps corda", sets: 3, reps: "12-15", rest_text: "60s", technique: "Bi-set" }
            ]
        },
        3: {
            name: "Pull A",
            focus: "Costas e Bíceps",
            exercises: [
                { sort_order: 1, name: "Puxada alta pronada", sets: 4, reps: "8-12", rest_text: "90s", technique: "Normal" },
                { sort_order: 2, name: "Remada curvada barra", sets: 4, reps: "8-10", rest_text: "90s", technique: "Rest-pause" },
                { sort_order: 3, name: "Face pull", sets: 3, reps: "15", rest_text: "60s", technique: "Super-slow" },
                { sort_order: 4, name: "Rosca direta barra", sets: 3, reps: "10-12", rest_text: "60s", technique: "Normal" }
            ]
        },
        5: {
            name: "Legs",
            focus: "Quadríceps, Posterior e Panturrilha",
            exercises: [
                { sort_order: 1, name: "Agachamento livre", sets: 4, reps: "6-10", rest_text: "120s", technique: "Pirâmide" },
                { sort_order: 2, name: "Stiff com barra", sets: 3, reps: "8-12", rest_text: "90s", technique: "Normal" },
                { sort_order: 3, name: "Cadeira extensora", sets: 3, reps: "12-15", rest_text: "60s", technique: "Drop-set" },
                { sort_order: 4, name: "Panturrilha em pé", sets: 4, reps: "12-20", rest_text: "60s", technique: "Super-slow" }
            ]
        }
    };
}

const el = (id) => document.getElementById(id);

let sessionUser = null;
let selectedWorkoutDay = 1;
let editingPlanMode = false;
let tickerInterval = null;
let chatChannel = null;
const seenChatIds = new Set();

const state = {
    profile: null,
    avatarUrl: "",
    plans: {},        // day_of_week -> { id, name, focus, exercises: [] }
    defaultPlans: {}, // day_of_week -> { id, name, focus, exercises: [] }
    extraWorkouts: [],
    timers: {},       // timer_key -> { elapsed_sec, started_at, is_running, last_start_at }
    completedLog: [],
    measures: [],
    prs: [],
    progressPhotos: [], // [{ ..., signedUrl }]
    payments: []
};

function todayIso() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function nowTimeStr() {
    return new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function shortTimeStr(timeVal) {
    if (!timeVal) return "—";
    return String(timeVal).slice(0, 5);
}

function initials(name) {
    return (name || "AL")
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0].toUpperCase())
        .join("");
}

function formatDuration(seconds) {
    const s = Math.max(0, Math.floor(seconds || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, "0")}min`;
    return `${m}min ${String(sec).padStart(2, "0")}s`;
}

function formatWeeklyTotal(seconds) {
    const s = Math.max(0, Math.floor(seconds || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h}h ${String(m).padStart(2, "0")}min`;
}

function formatMoneyCents(cents) {
    return ((cents || 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

async function getSignedUrl(bucket, path) {
    if (!path) return "";
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, SIGNED_URL_TTL_SEC);
    if (error) return "";
    return data?.signedUrl || "";
}

function getTimerElapsed(key) {
    const t = state.timers[key];
    if (!t) return 0;
    let elapsed = Number(t.elapsed_sec || 0);
    if (t.is_running && t.last_start_at) {
        elapsed += Math.max(0, Math.floor((Date.now() - new Date(t.last_start_at).getTime()) / 1000));
    }
    return elapsed;
}

function playPauseSvg(running) {
    if (running) {
        return `<svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24"><polygon points="6,4 20,12 6,20"/></svg>`;
}

function switchTab(tabName) {
    document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
    document.querySelectorAll(".nav-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
    el("headerAvatar").classList.toggle("active", tabName === "profile");

    const page = el(`page-${tabName}`);
    if (page) page.classList.add("active");

    if (tabName === "home") renderHome();
    if (tabName === "workout") renderWorkoutTab();
    if (tabName === "profile") renderProfile();
    if (tabName === "chat") initChat();
}

/* ================= AUTH & SEED ================= */
async function ensureDefaultPlans(userId) {
    const { data: existing, error } = await supabase
        .from("workout_plans")
        .select("id, day_of_week, name, focus, is_default")
        .eq("profile_id", userId);

    if (error) throw error;
    if (existing && existing.length > 0) return;

    const tpl = defaultPlanTemplate();
    for (const isDefault of [false, true]) {
        for (const [dowStr, plan] of Object.entries(tpl)) {
            const { data: created, error: planErr } = await supabase
                .from("workout_plans")
                .insert({
                    profile_id: userId,
                    day_of_week: Number(dowStr),
                    name: plan.name,
                    focus: plan.focus,
                    is_default: isDefault
                })
                .select("id")
                .single();
            if (planErr) throw planErr;

            const rows = plan.exercises.map((ex) => ({
                plan_id: created.id,
                sort_order: ex.sort_order,
                name: ex.name,
                sets: ex.sets,
                reps: ex.reps,
                rest_text: ex.rest_text,
                technique: ex.technique
            }));
            const { error: exErr } = await supabase.from("workout_exercises").insert(rows);
            if (exErr) throw exErr;
        }
    }
}

async function loadAllData(user) {
    await ensureDefaultPlans(user.id);

    const [
        profRes,
        plansRes,
        extrasRes,
        timersRes,
        completedRes,
        measuresRes,
        prsRes,
        photosRes,
        paymentsRes
    ] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", user.id).single(),
        supabase.from("workout_plans").select("*, workout_exercises(*)").eq("profile_id", user.id),
        supabase.from("extra_workouts").select("*").eq("profile_id", user.id).order("day_of_week").order("start_time"),
        supabase.from("workout_timers").select("*").eq("profile_id", user.id),
        supabase.from("completed_workouts").select("*").eq("profile_id", user.id).order("created_at", { ascending: true }),
        supabase.from("body_measures").select("*").eq("profile_id", user.id).order("measured_at", { ascending: false }),
        supabase.from("personal_records").select("*").eq("profile_id", user.id).order("exercise"),
        supabase.from("progress_photos").select("*").eq("profile_id", user.id).order("taken_at", { ascending: false }),
        supabase.from("subscription_payments").select("*").eq("profile_id", user.id).order("paid_at", { ascending: false })
    ]);

    if (profRes.error) throw profRes.error;
    state.profile = profRes.data;
    state.avatarUrl = await getSignedUrl("avatars", state.profile.avatar_path);

    state.plans = {};
    state.defaultPlans = {};
    for (const p of plansRes.data || []) {
        const exercises = (p.workout_exercises || []).sort((a, b) => a.sort_order - b.sort_order);
        const entry = { id: p.id, name: p.name, focus: p.focus, exercises };
        if (p.is_default) state.defaultPlans[p.day_of_week] = entry;
        else state.plans[p.day_of_week] = entry;
    }

    state.extraWorkouts = extrasRes.data || [];
    state.timers = {};
    for (const t of timersRes.data || []) {
        state.timers[t.timer_key] = t;
    }
    state.completedLog = completedRes.data || [];
    state.measures = measuresRes.data || [];
    state.prs = prsRes.data || [];
    state.payments = paymentsRes.data || [];

    state.progressPhotos = await Promise.all(
        (photosRes.data || []).map(async (ph) => ({
            ...ph,
            signedUrl: await getSignedUrl("progress-photos", ph.storage_path)
        }))
    );
}

async function enterApp(user) {
    sessionUser = user;
    await loadAllData(user);

    const dow = new Date().getDay();
    selectedWorkoutDay = state.plans[dow] ? dow : 1;

    document.body.classList.add("is-authenticated");
    el("loginScreen").classList.add("hidden");
    el("dashboard").classList.add("active");

    renderHeader();
    renderHome();
    renderWorkoutTab();
    renderProfile();
    switchTab("home");

    clearInterval(tickerInterval);
    tickerInterval = setInterval(() => {
        const running = Object.values(state.timers).some((t) => t.is_running);
        if (running) {
            document.querySelectorAll("[data-timer-key]").forEach((node) => {
                node.textContent = formatDuration(getTimerElapsed(node.dataset.timerKey));
            });
        }
    }, 1000);
}

async function logout() {
    clearInterval(tickerInterval);
    if (chatChannel) {
        await supabase.removeChannel(chatChannel);
        chatChannel = null;
    }
    seenChatIds.clear();
    el("chatMessages").innerHTML = "";

    await supabase.auth.signOut();
    sessionUser = null;

    // Limpa estado em memória e resquícios visuais do perfil anterior
    state.profile = null;
    state.avatarUrl = "";
    state.plans = {};
    state.defaultPlans = {};
    state.extraWorkouts = [];
    state.timers = {};
    state.completedLog = [];
    state.measures = [];
    state.prs = [];
    state.progressPhotos = [];
    state.payments = [];

    el("headerAvatar").innerHTML = "";
    el("headerName").textContent = "Aluno";
    el("headerGoal").textContent = "Meta";
    el("profileAvatarPreview").innerHTML = "";
    el("profileDisplayName").textContent = "Aluno";
    el("profileGoalBadge").textContent = "Meta";
    el("profileSubtitle").textContent = "";
    el("profileModalitiesTags").innerHTML = "";
    el("loginForm").reset();
    el("loginError").textContent = "";

    document.body.classList.remove("is-authenticated");
    el("dashboard").classList.remove("active");
    el("loginScreen").classList.remove("hidden");
}

/* ================= HEADER & PERFIL ================= */
function renderHeader() {
    const p = state.profile;
    const avatar = el("headerAvatar");
    if (state.avatarUrl) {
        avatar.innerHTML = `<img src="${state.avatarUrl}" alt="${p.full_name}" />`;
    } else {
        avatar.textContent = initials(p.full_name);
    }
    el("headerName").textContent = p.full_name || "Aluno";
    el("headerGoal").textContent = p.goal || "Sem meta";
}

function renderProfile() {
    const p = state.profile;
    const preview = el("profileAvatarPreview");
    if (state.avatarUrl) {
        preview.innerHTML = `<img src="${state.avatarUrl}" alt="${p.full_name}" />`;
    } else {
        preview.textContent = initials(p.full_name);
    }

    el("profileDisplayName").textContent = p.full_name || "Aluno";
    el("profileGoalBadge").textContent = p.goal || "Sem meta";
    el("profileSubtitle").textContent = `${p.experience_level || "Iniciante"} • ${p.split_name || "Sem divisão"}`;

    const mods = p.modalities || [];
    el("profileModalitiesTags").innerHTML = mods.length
        ? mods.map((m) => `<span class="technique-badge">${m}</span>`).join("")
        : `<span class="muted-text">Nenhuma modalidade selecionada</span>`;

    const last = state.completedLog[state.completedLog.length - 1];
    el("statMonthCount").textContent = (p.month_base_count || 0) + state.completedLog.length;
    el("statStreakWeeks").textContent = `${p.streak_weeks || 0} sem`;
    el("statLastWorkout").textContent = last ? `${last.workout_name} (${last.workout_date})` : "Nenhum ainda";

    el("profName").value = p.full_name || "";
    el("profBirth").value = p.birth_date || "";
    el("profHeight").value = p.height_cm || "";
    el("profWeight").value = p.weight_kg || "";
    el("profGoal").value = p.goal || "Hipertrofia";
    el("profLevel").value = p.experience_level || "Iniciante";
    el("profFreq").value = p.weekly_frequency || 3;
    el("profSplit").value = p.split_name || "";
    el("profEquipment").value = p.preferred_equipment || "";
    el("profEmergency").value = p.emergency_contact || "";
    el("profConditions").value = p.medical_conditions || "";
    el("profInjuries").value = p.injuries || "";

    el("modalityChips").innerHTML = MODALITIES_OPTIONS.map((mod) => {
        const active = mods.includes(mod);
        return `<button type="button" class="chip-btn ${active ? "active" : ""}" data-mod="${mod}">${mod}</button>`;
    }).join("");

    el("measuresList").innerHTML = state.measures.length
        ? `<div class="list-stack">${state.measures.map((m) => `
        <div class="list-row">
          <span><strong>${m.weight_kg} kg</strong> — ${m.notes || "Sem medidas extras"}</span>
          <span class="muted-text">${m.measured_at}</span>
        </div>`).join("")}</div>`
        : `<div class="empty-state"><strong>Sem histórico de peso ou medidas</strong><span>Registre sua primeira pesagem acima.</span></div>`;

    el("prsList").innerHTML = state.prs.length
        ? `<div class="list-stack">${state.prs.map((r) => `
        <div class="list-row">
          <strong>${r.exercise}</strong>
          <span class="tag">${r.load_value} ${r.unit || p.unit_system || "kg"}</span>
        </div>`).join("")}</div>`
        : `<div class="empty-state"><strong>Nenhum recorde de carga</strong><span>Adicione seu PR principal.</span></div>`;

    el("progressPhotosGrid").innerHTML = state.progressPhotos.length
        ? `<div class="photos-grid">${state.progressPhotos.map((ph) => `
        <div class="photo-tile">
          <img src="${ph.signedUrl}" alt="${ph.caption || "Foto de progresso"}" data-zoom="true" />
          <div class="cap">${ph.caption || ph.taken_at} • ${ph.privacy}</div>
        </div>`).join("")}</div>`
        : `<div class="empty-state"><strong>Sem fotos de progresso</strong><span>Envie uma foto para o Storage.</span></div>`;

    el("planStatusText").textContent = `Plano ${p.plan_status || "Ativo"}`;
    el("planDueText").textContent = `Vencimento: ${p.plan_due_date || "A definir"}`;
    el("qrCodeValue").textContent = `CHK-${sessionUser.id.slice(0, 8).toUpperCase()}`;

    el("paymentsList").innerHTML = state.payments.length
        ? `<div class="list-stack">${state.payments.map((pay) => `
        <div class="list-row">
          <span>${pay.paid_at} — ${formatMoneyCents(pay.amount_cents)}</span>
          <span class="status-pill">${pay.status}</span>
        </div>`).join("")}</div>`
        : `<div class="empty-state"><strong>Sem pagamentos registrados</strong><span>Histórico financeiro aparecerá aqui.</span></div>`;

    el("prefUnit").value = p.unit_system || "kg";
    el("prefPrivacy").value = p.profile_privacy || "privado";
    el("prefNotifications").checked = Boolean(p.notifications_on);
}

/* ================= HOME ================= */
function renderHome() {
    const now = new Date();
    const dow = now.getDay();
    const mondayOffset = dow === 0 ? -6 : 1 - dow;
    const monday = new Date(now);
    monday.setDate(now.getDate() + mondayOffset);

    const todayStr = todayIso();
    const completedToday = state.completedLog.filter((c) => c.workout_date === todayStr);
    const doneKeysToday = new Set(completedToday.map((c) => c.timer_key));

    const calEl = el("weekCalendar");
    calEl.innerHTML = "";
    for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const hasLog = state.completedLog.some((c) => c.workout_date === iso);
        calEl.innerHTML += `
      <div class="day ${iso === todayStr ? "today" : ""}">
        <span class="dow">${DOW_SHORT[d.getDay()]}</span>
        <span class="num">${d.getDate()}</span>
        ${hasLog ? `<span class="dot-mark" aria-hidden="true"></span>` : ""}
      </div>
    `;
    }

    const planToday = state.plans[dow];
    if (planToday) {
        const key = `plan_${dow}`;
        el("homeTodayTitle").textContent = `${planToday.name} — ${planToday.focus}`;
        el("homeTodayTag").textContent = doneKeysToday.has(key) ? "Concluído" : "Planejado";
        el("homeTodayBody").innerHTML = `
      <p class="muted-text" style="margin-bottom:var(--sp-2);">${planToday.exercises.length} exercícios programados.</p>
      <div class="list-stack">
        ${planToday.exercises.slice(0, 3).map((ex) => `
          <div class="list-row"><span>${ex.name}</span><span class="technique-badge">${ex.sets}x ${ex.reps}</span></div>
        `).join("")}
      </div>
    `;
    } else {
        el("homeTodayTitle").textContent = "Dia de descanso / modalidade";
        el("homeTodayTag").textContent = "Livre";
        el("homeTodayBody").innerHTML = `<div class="empty-state"><strong>Sem ficha de musculação hoje</strong><span>Confira seus treinos adicionais na aba Treino.</span></div>`;
    }

    el("homeCompletedList").innerHTML = completedToday.length
        ? completedToday.map((item) => `
        <div class="completed-item">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <strong>${item.workout_name}</strong>
            <span class="status-pill">${item.workout_type === "plan" ? "Musculação" : "Modalidade"}</span>
          </div>
          <div class="completed-meta">
            <div><span>Início</span><strong>${shortTimeStr(item.start_time)}</strong></div>
            <div><span>Término</span><strong>${shortTimeStr(item.end_time)}</strong></div>
            <div><span>Duração</span><strong>${formatDuration(item.duration_sec)}</strong></div>
          </div>
        </div>
      `).join("")
        : `<div class="empty-state"><strong>Nenhum treino concluído hoje</strong><span>Use o cronômetro e "Concluir treino" na aba Treino.</span></div>`;
}

/* ================= TREINO & CRONÔMETRO ================= */
async function toggleTimer(key) {
    const current = state.timers[key] || {
        profile_id: sessionUser.id,
        timer_key: key,
        elapsed_sec: 0,
        started_at: null,
        is_running: false,
        last_start_at: null
    };

    const nowIso = new Date().toISOString();
    const timeClock = nowTimeStr();

    if (current.is_running) {
        const addSec = current.last_start_at
            ? Math.max(0, Math.floor((Date.now() - new Date(current.last_start_at).getTime()) / 1000))
            : 0;
        current.elapsed_sec = Number(current.elapsed_sec || 0) + addSec;
        current.is_running = false;
        current.last_start_at = null;
    } else {
        if (!current.started_at) current.started_at = timeClock;
        current.is_running = true;
        current.last_start_at = nowIso;
    }

    const { data, error } = await supabase
        .from("workout_timers")
        .upsert({
            profile_id: sessionUser.id,
            timer_key: key,
            elapsed_sec: current.elapsed_sec,
            started_at: current.started_at,
            is_running: current.is_running,
            last_start_at: current.last_start_at
        }, { onConflict: "profile_id,timer_key" })
        .select("*")
        .single();

    if (!error && data) {
        state.timers[key] = data;
    } else {
        state.timers[key] = current;
    }
    renderWorkoutTab();
}

function renderWorkoutTab() {
    el("dayPicker").innerHTML = [1, 2, 3, 4, 5, 6, 0].map((dow) => {
        const p = state.plans[dow];
        const label = p ? `${DAY_NAMES[dow]} (${p.name})` : DAY_NAMES[dow];
        return `<button type="button" class="day-pill ${selectedWorkoutDay === dow ? "active" : ""}" data-dow="${dow}">${label}</button>`;
    }).join("");

    const container = el("workoutPlanContainer");
    const plan = state.plans[selectedWorkoutDay];
    const timerKey = `plan_${selectedWorkoutDay}`;
    const timerState = state.timers[timerKey] || { is_running: false, elapsed_sec: 0, started_at: null };
    const doneEntry = state.completedLog.find((c) => c.workout_date === todayIso() && c.timer_key === timerKey);

    if (!plan) {
        container.innerHTML = `<div class="empty-state"><strong>Sem ficha de musculação neste dia</strong><span>Selecione Segunda (Push A), Quarta (Pull A) ou Sexta (Legs).</span></div>`;
    } else if (editingPlanMode) {
        container.innerHTML = `
      <div class="workout-card">
        <div class="workout-head">
          <div><h3>Ajustar ${plan.name}</h3><p class="muted-text">${plan.focus}</p></div>
          <div class="head-actions">
            <button type="button" class="ghost-btn" id="restoreDefaultPlanBtn">Restaurar padrão</button>
            <button type="button" class="ghost-btn" id="cancelEditPlanBtn">Cancelar</button>
          </div>
        </div>
        <form id="editPlanForm">
          ${plan.exercises.map((ex, idx) => `
            <div class="detail-row">
              <div class="detail-name">${ex.name}</div>
              <div class="detail-grid">
                <div class="detail-field"><label>Séries</label><input type="number" min="1" max="12" data-idx="${idx}" data-field="sets" value="${ex.sets}" /></div>
                <div class="detail-field"><label>Repetições</label><input type="text" data-idx="${idx}" data-field="reps" value="${ex.reps}" /></div>
                <div class="detail-field"><label>Descanso</label><input type="text" data-idx="${idx}" data-field="rest_text" value="${ex.rest_text}" /></div>
                <div class="detail-field">
                  <label>Técnica</label>
                  <select data-idx="${idx}" data-field="technique">
                    ${TECHNIQUES.map((t) => `<option value="${t}" ${ex.technique === t ? "selected" : ""}>${t}</option>`).join("")}
                  </select>
                </div>
              </div>
            </div>
          `).join("")}
          <div class="detail-actions"><button class="btn" type="submit">Salvar ajustes</button></div>
        </form>
      </div>
    `;
    } else {
        container.innerHTML = `
      <div class="workout-card">
        <div class="workout-head">
          <div><h3>${plan.name}</h3><p class="muted-text">${plan.focus}</p></div>
          <div class="head-actions">
            <span class="tag">${DAY_NAMES[selectedWorkoutDay]}</span>
            <button type="button" class="ghost-btn" id="openEditPlanBtn">Detalhes / Ajustar</button>
          </div>
        </div>
        <div>
          ${plan.exercises.map((ex, idx) => {
            const isFirst = idx === 0;
            return `
              <div class="exercise">
                <div class="exercise-main">
                  <div class="name"><span>${ex.name}</span><span class="technique-badge">${ex.technique}</span></div>
                  <div class="sets">${ex.sets} séries • Descanso ${ex.rest_text}</div>
                  <div class="technique-hint">${TECHNIQUE_HINTS[ex.technique] || ""}</div>
                </div>
                <div class="exercise-side">
                  <span class="reps">${ex.reps} reps</span>
                  ${isFirst ? `
                    <div class="timer-group">
                      <button type="button" class="timer-btn ${timerState.is_running ? "running" : ""}" data-toggle-timer="${timerKey}" aria-label="${timerState.is_running ? "Pausar" : "Iniciar"}">
                        ${playPauseSvg(timerState.is_running)}
                      </button>
                      <span class="timer-readout" data-timer-key="${timerKey}">${formatDuration(getTimerElapsed(timerKey))}</span>
                    </div>
                  ` : ""}
                </div>
              </div>
            `;
        }).join("")}
        </div>
        <div class="workout-footer">
          <div class="muted-text">
            ${timerState.started_at ? `Início: <strong>${shortTimeStr(timerState.started_at)}</strong>` : "Dê Play no 1º exercício para iniciar."}
            ${doneEntry ? ` • Término: <strong>${shortTimeStr(doneEntry.end_time)}</strong>` : ""}
          </div>
          <div class="head-actions">
            ${doneEntry ? `
              <span class="status-pill">Concluído (${formatDuration(doneEntry.duration_sec)})</span>
              <button type="button" class="ghost-btn" data-undo-complete="${timerKey}">Desfazer</button>
            ` : `
              <button type="button" class="btn" data-complete-workout="${timerKey}" data-name="${plan.name}" data-type="plan">Concluir treino</button>
            `}
          </div>
        </div>
      </div>
    `;
    }

    renderExtraWorkouts();
    renderWeeklyTotal();
}

function renderExtraWorkouts() {
    const grid = el("extraWorkoutsGrid");
    if (!state.extraWorkouts.length) {
        grid.innerHTML = `<div class="empty-state"><strong>Nenhuma modalidade adicional cadastrada</strong><span>Adicione Jiu-Jitsu, Muay Thai ou outra prática.</span></div>`;
        return;
    }

    grid.innerHTML = state.extraWorkouts.map((ex) => {
        const key = `extra_${ex.id}`;
        const t = state.timers[key] || { is_running: false, elapsed_sec: 0 };
        const doneEntry = state.completedLog.find((c) => c.workout_date === todayIso() && c.timer_key === key);
        return `
      <article class="extra-card">
        <div class="extra-card-top">
          <div>
            <h4>${ex.name}</h4>
            <p class="muted-text">${DAY_NAMES[ex.day_of_week]} às ${shortTimeStr(ex.start_time)}${ex.notes ? ` • ${ex.notes}` : ""}</p>
          </div>
          <div class="extra-card-actions">
            <button type="button" class="ghost-btn" data-edit-extra="${ex.id}">Editar</button>
            <button type="button" class="ghost-btn" data-del-extra="${ex.id}">Remover</button>
          </div>
        </div>
        <div class="workout-footer" style="padding-top:var(--sp-2);">
          <div class="timer-group">
            <button type="button" class="timer-btn ${t.is_running ? "running" : ""}" data-toggle-timer="${key}" aria-label="${t.is_running ? "Pausar" : "Iniciar"}">
              ${playPauseSvg(t.is_running)}
            </button>
            <span class="timer-readout" data-timer-key="${key}">${formatDuration(getTimerElapsed(key))}</span>
          </div>
          ${doneEntry ? `
            <div class="head-actions">
              <span class="status-pill">${formatDuration(doneEntry.duration_sec)}</span>
              <button type="button" class="ghost-btn" data-undo-complete="${key}">Desfazer</button>
            </div>
          ` : `
            <button type="button" class="btn" style="width:auto;margin-top:0;padding:8px 14px;font-size:var(--fs-xs);" data-complete-workout="${key}" data-name="${ex.name}" data-type="extra">Concluir treino</button>
          `}
        </div>
      </article>
    `;
    }).join("");
}

function renderWeeklyTotal() {
    const totalSec = state.completedLog.reduce((acc, item) => acc + Number(item.duration_sec || 0), 0);
    el("weeklyTotalValue").textContent = formatWeeklyTotal(totalSec);
    el("weeklyBreakdown").textContent = `${state.completedLog.length} sessão(ões) concluída(s)`;
}

async function completeWorkout(key, name, type) {
    const t = state.timers[key] || {};
    const durationSec = Math.max(60, getTimerElapsed(key));
    const startTime = t.started_at || nowTimeStr();
    const endTime = nowTimeStr();
    const dateStr = todayIso();

    await supabase.from("workout_timers").upsert({
        profile_id: sessionUser.id,
        timer_key: key,
        elapsed_sec: durationSec,
        started_at: startTime,
        is_running: false,
        last_start_at: null
    }, { onConflict: "profile_id,timer_key" });

    const { data, error } = await supabase
        .from("completed_workouts")
        .upsert({
            profile_id: sessionUser.id,
            timer_key: key,
            workout_name: name,
            workout_type: type,
            workout_date: dateStr,
            start_time: startTime,
            end_time: endTime,
            duration_sec: durationSec
        }, { onConflict: "profile_id,workout_date,timer_key" })
        .select("*")
        .single();

    if (!error && data) {
        state.completedLog = state.completedLog.filter((c) => !(c.workout_date === dateStr && c.timer_key === key));
        state.completedLog.push(data);
    }
    state.timers[key] = { ...t, elapsed_sec: durationSec, started_at: startTime, is_running: false, last_start_at: null };

    renderWorkoutTab();
    renderHome();
    renderProfile();
}

async function undoComplete(key) {
    const dateStr = todayIso();
    await supabase
        .from("completed_workouts")
        .delete()
        .eq("profile_id", sessionUser.id)
        .eq("workout_date", dateStr)
        .eq("timer_key", key);

    state.completedLog = state.completedLog.filter((c) => !(c.workout_date === dateStr && c.timer_key === key));
    renderWorkoutTab();
    renderHome();
    renderProfile();
}

/* ================= CHAT (SUPABASE REALTIME + STORAGE) ================= */
function appendChatMessage(row) {
    if (seenChatIds.has(row.id)) return;
    seenChatIds.add(row.id);

    const isMe = row.profile_id === sessionUser?.id;
    const item = document.createElement("div");
    item.className = `msg ${isMe ? "me" : "them"}`;

    const time = new Date(row.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const body = row.msg_type === "image" && row.signedUrl
        ? `<img src="${row.signedUrl}" alt="Imagem enviada por ${row.sender_name}" data-zoom="true" />`
        : `<span>${String(row.content_text || "").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</span>`;

    item.innerHTML = `<span class="author">${row.sender_name}</span>${body}<span class="time">${time}</span>`;
    el("chatMessages").appendChild(item);
    el("chatMessages").scrollTop = el("chatMessages").scrollHeight;
}

async function initChat() {
    if (chatChannel) return;

    const { data: history } = await supabase
        .from("chat_messages")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(50);

    for (const row of history || []) {
        if (row.msg_type === "image" && row.image_path) {
            row.signedUrl = await getSignedUrl("chat-images", row.image_path);
        }
        appendChatMessage(row);
    }

    el("chatStatus").textContent = "Conectado ao Supabase Realtime";

    chatChannel = supabase
        .channel("chat-academia")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, async (payload) => {
            const row = payload.new;
            if (row.msg_type === "image" && row.image_path) {
                row.signedUrl = await getSignedUrl("chat-images", row.image_path);
            }
            appendChatMessage(row);
        })
        .subscribe();
}

/* ================= EVENTOS ================= */
el("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    el("loginError").textContent = "";
    const email = el("loginUser").value.trim();
    const password = el("loginPass").value;
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
        el("loginError").textContent = error.message || "Falha no login.";
        return;
    }
    await enterApp(data.user);
});

el("logoutBtn").addEventListener("click", logout);

document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});
el("headerAvatar").addEventListener("click", () => switchTab("profile"));
el("homeGoWorkoutBtn").addEventListener("click", () => switchTab("workout"));
el("jumpLastWorkoutBtn").addEventListener("click", () => switchTab("workout"));

el("profilePhotoInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file || file.size > MAX_IMAGE_BYTES) return;
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${sessionUser.id}/avatar.${ext}`;
    const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
    if (error) return;
    await supabase.from("profiles").update({ avatar_path: path }).eq("id", sessionUser.id);
    state.profile.avatar_path = path;
    state.avatarUrl = await getSignedUrl("avatars", path);
    renderHeader();
    renderProfile();
});

el("modalityChips").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-mod]");
    if (!btn) return;
    const mod = btn.dataset.mod;
    const current = state.profile.modalities || [];
    const next = current.includes(mod) ? current.filter((m) => m !== mod) : [...current, mod];
    await supabase.from("profiles").update({ modalities: next }).eq("id", sessionUser.id);
    state.profile.modalities = next;
    renderProfile();
});

el("profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const patch = {
        full_name: el("profName").value.trim() || "Aluno",
        birth_date: el("profBirth").value || null,
        height_cm: el("profHeight").value ? Number(el("profHeight").value) : null,
        weight_kg: el("profWeight").value ? Number(el("profWeight").value) : null,
        goal: el("profGoal").value,
        experience_level: el("profLevel").value,
        weekly_frequency: Number(el("profFreq").value) || 3,
        split_name: el("profSplit").value.trim(),
        preferred_equipment: el("profEquipment").value.trim(),
        emergency_contact: el("profEmergency").value.trim(),
        medical_conditions: el("profConditions").value.trim(),
        injuries: el("profInjuries").value.trim()
    };
    const { data, error } = await supabase.from("profiles").update(patch).eq("id", sessionUser.id).select("*").single();
    if (!error && data) state.profile = data;
    renderHeader();
    renderProfile();
});

el("measureForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { data, error } = await supabase.from("body_measures").insert({
        profile_id: sessionUser.id,
        measured_at: el("measureDate").value,
        weight_kg: Number(el("measureWeight").value),
        notes: el("measureNotes").value.trim()
    }).select("*").single();
    if (!error && data) state.measures.unshift(data);
    e.target.reset();
    renderProfile();
});

el("prForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { data, error } = await supabase.from("personal_records").insert({
        profile_id: sessionUser.id,
        exercise: el("prExercise").value.trim(),
        load_value: Number(el("prLoad").value),
        unit: state.profile.unit_system || "kg"
    }).select("*").single();
    if (!error && data) state.prs.push(data);
    e.target.reset();
    renderProfile();
});

el("progressPhotoInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file || file.size > MAX_IMAGE_BYTES) return;
    const path = `${sessionUser.id}/${Date.now()}-${file.name}`;
    const { error: upErr } = await supabase.storage.from("progress-photos").upload(path, file, { contentType: file.type });
    if (upErr) return;
    const { data, error } = await supabase.from("progress_photos").insert({
        profile_id: sessionUser.id,
        storage_path: path,
        caption: el("progressCaption").value.trim(),
        privacy: el("progressPrivacy").value,
        taken_at: todayIso()
    }).select("*").single();
    if (!error && data) {
        data.signedUrl = await getSignedUrl("progress-photos", path);
        state.progressPhotos.unshift(data);
    }
    el("progressCaption").value = "";
    renderProfile();
});

el("toggleQrBtn").addEventListener("click", () => {
    el("qrBox").hidden = !el("qrBox").hidden;
});

["prefUnit", "prefPrivacy", "prefNotifications"].forEach((id) => {
    el(id).addEventListener("change", async () => {
        const patch = {
            unit_system: el("prefUnit").value,
            profile_privacy: el("prefPrivacy").value,
            notifications_on: el("prefNotifications").checked
        };
        await supabase.from("profiles").update(patch).eq("id", sessionUser.id);
        Object.assign(state.profile, patch);
        renderProfile();
    });
});

el("page-workout").addEventListener("click", async (e) => {
    const pill = e.target.closest("[data-dow]");
    if (pill) {
        selectedWorkoutDay = Number(pill.dataset.dow);
        editingPlanMode = false;
        renderWorkoutTab();
        return;
    }

    if (e.target.id === "openEditPlanBtn") { editingPlanMode = true; renderWorkoutTab(); return; }
    if (e.target.id === "cancelEditPlanBtn") { editingPlanMode = false; renderWorkoutTab(); return; }

    if (e.target.id === "restoreDefaultPlanBtn") {
        const def = state.defaultPlans[selectedWorkoutDay];
        const cur = state.plans[selectedWorkoutDay];
        if (def && cur) {
            await supabase.from("workout_exercises").delete().eq("plan_id", cur.id);
            const rows = def.exercises.map((ex, i) => ({
                plan_id: cur.id,
                sort_order: i + 1,
                name: ex.name,
                sets: ex.sets,
                reps: ex.reps,
                rest_text: ex.rest_text,
                technique: ex.technique
            }));
            await supabase.from("workout_exercises").insert(rows);
            cur.exercises = structuredClone(def.exercises);
            editingPlanMode = false;
            renderWorkoutTab();
        }
        return;
    }

    const timerBtn = e.target.closest("[data-toggle-timer]");
    if (timerBtn) { await toggleTimer(timerBtn.dataset.toggleTimer); return; }

    const compBtn = e.target.closest("[data-complete-workout]");
    if (compBtn) { await completeWorkout(compBtn.dataset.completeWorkout, compBtn.dataset.name, compBtn.dataset.type); return; }

    const undoBtn = e.target.closest("[data-undo-complete]");
    if (undoBtn) { await undoComplete(undoBtn.dataset.undoComplete); return; }

    const editExtra = e.target.closest("[data-edit-extra]");
    if (editExtra) {
        const item = state.extraWorkouts.find((x) => x.id === editExtra.dataset.editExtra);
        if (item) {
            el("extraEditId").value = item.id;
            el("extraName").value = item.name;
            el("extraDay").value = String(item.day_of_week);
            el("extraTime").value = shortTimeStr(item.start_time);
            el("extraNotes").value = item.notes || "";
            el("extraForm").hidden = false;
        }
        return;
    }

    const delExtra = e.target.closest("[data-del-extra]");
    if (delExtra) {
        const id = delExtra.dataset.delExtra;
        await supabase.from("extra_workouts").delete().eq("id", id).eq("profile_id", sessionUser.id);
        state.extraWorkouts = state.extraWorkouts.filter((x) => x.id !== id);
        renderWorkoutTab();
    }
});

el("page-workout").addEventListener("submit", async (e) => {
    if (e.target.id !== "editPlanForm") return;
    e.preventDefault();
    const plan = state.plans[selectedWorkoutDay];
    e.target.querySelectorAll("[data-idx]").forEach((input) => {
        const idx = Number(input.dataset.idx);
        const field = input.dataset.field;
        plan.exercises[idx][field] = field === "sets" ? Number(input.value) : input.value;
    });
    for (const ex of plan.exercises) {
        if (ex.id) {
            await supabase.from("workout_exercises").update({
                sets: ex.sets,
                reps: ex.reps,
                rest_text: ex.rest_text,
                technique: ex.technique
            }).eq("id", ex.id);
        }
    }
    editingPlanMode = false;
    renderWorkoutTab();
    renderHome();
});

el("toggleExtraFormBtn").addEventListener("click", () => {
    el("extraEditId").value = "";
    el("extraForm").reset();
    el("extraTime").value = "19:00";
    el("extraForm").hidden = false;
});
el("extraCancelBtn").addEventListener("click", () => { el("extraForm").hidden = true; });

el("extraForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = el("extraEditId").value;
    const payload = {
        profile_id: sessionUser.id,
        name: el("extraName").value.trim(),
        day_of_week: Number(el("extraDay").value),
        start_time: el("extraTime").value,
        notes: el("extraNotes").value.trim()
    };

    if (editId) {
        const { data } = await supabase.from("extra_workouts").update(payload).eq("id", editId).select("*").single();
        if (data) state.extraWorkouts = state.extraWorkouts.map((x) => (x.id === editId ? data : x));
    } else {
        const { data } = await supabase.from("extra_workouts").insert(payload).select("*").single();
        if (data) state.extraWorkouts.push(data);
    }
    el("extraForm").hidden = true;
    renderWorkoutTab();
});

el("chatForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = el("chatTextInput").value.trim();
    if (!text) return;
    await supabase.from("chat_messages").insert({
        profile_id: sessionUser.id,
        sender_name: state.profile.full_name || "Aluno",
        msg_type: "text",
        content_text: text
    });
    el("chatTextInput").value = "";
});

el("chatImageBtn").addEventListener("click", () => el("chatImageInput").click());
el("chatImageInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) {
        alert("A imagem deve ter no máximo 2 MB.");
        e.target.value = "";
        return;
    }
    const path = `${sessionUser.id}/${Date.now()}-${file.name}`;
    const { error: upErr } = await supabase.storage.from("chat-images").upload(path, file, { contentType: file.type });
    if (!upErr) {
        await supabase.from("chat_messages").insert({
            profile_id: sessionUser.id,
            sender_name: state.profile.full_name || "Aluno",
            msg_type: "image",
            image_path: path
        });
    }
    e.target.value = "";
});

document.addEventListener("click", (e) => {
    if (e.target.matches("[data-zoom='true']")) {
        el("lightboxImg").src = e.target.src;
        el("lightbox").classList.add("active");
    }
});
el("lightboxClose").addEventListener("click", () => el("lightbox").classList.remove("active"));
el("lightbox").addEventListener("click", (e) => {
    if (e.target === el("lightbox")) el("lightbox").classList.remove("active");
});

const { data: { session } } = await supabase.auth.getSession();
if (session?.user) {
    await enterApp(session.user);
}
