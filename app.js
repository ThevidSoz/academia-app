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
    "Boxe",
    "Natação",
    "Ciclismo",
    "CrossFit",
    "Calistenia",
    "Funcional",
    "Pilates",
    "Yoga",
    "Futebol",
    "Vôlei",
    "Basquete",
    "Tênis",
    "Skate"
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

let inboxChannel = null;
let presenceChannel = null;
let contacts = [];
let activePeer = null;
const seenChatIds = new Set();
const onlineUserIds = new Set();
const lastMessageByDm = new Map();
const unreadByDm = new Map();
const avatarUrlCache = new Map();

const state = {
    profile: null,
    avatarUrl: "",
    bannerUrl: "",
    plans: {},
    defaultPlans: {},
    extraWorkouts: [],
    timers: {},
    completedLog: [],
    measures: [],
    prs: [],
    progressPhotos: [],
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

function calcAge(birthDateStr) {
    if (!birthDateStr) return null;
    const [y, m, d] = String(birthDateStr).split("-").map(Number);
    if (!y || !m || !d) return null;
    const now = new Date();
    let age = now.getFullYear() - y;
    const hadBirthday = (now.getMonth() + 1 > m) || (now.getMonth() + 1 === m && now.getDate() >= d);
    if (!hadBirthday) age -= 1;
    return age >= 0 ? age : null;
}

function formatMonthYearPt(dateStr) {
    if (!dateStr) return "Data não informada";
    const dt = new Date(`${String(dateStr).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(dt.getTime())) return dateStr;
    return dt.toLocaleDateString("pt-PT", { month: "long", year: "numeric" });
}

function sanitizeModalityLabel(mod) {
    const raw = String(mod || "").trim();
    if (!raw) return "";
    const normalized = raw.toLowerCase();
    if (normalized.startsWith("muscula")) return "Musculação";
    const match = MODALITIES_OPTIONS.find((opt) => opt.toLowerCase() === normalized);
    return match || raw;
}

function uniqueModalities(list) {
    const clean = (list || []).map(sanitizeModalityLabel).filter(Boolean);
    return Array.from(new Set(clean));
}

function buildDmKey(uidA, uidB) {
    return [String(uidA), String(uidB)].sort().join("__");
}

function escapeHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

async function getSignedUrl(bucket, path) {
    if (!path) return "";
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, SIGNED_URL_TTL_SEC);
    if (error) return "";
    return data?.signedUrl || "";
}

async function getAvatarUrl(path) {
    if (!path) return "";
    if (avatarUrlCache.has(path)) return avatarUrlCache.get(path);
    const url = await getSignedUrl("avatars", path);
    if (url) avatarUrlCache.set(path, url);
    return url;
}

function renderAvatarHtml(name, avatarUrl, className = "contact-avatar") {
    if (avatarUrl) {
        return `<span class="${className}"><img src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(name || "Aluno")}" /></span>`;
    }
    return `<span class="${className}">${escapeHtml(initials(name))}</span>`;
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

function getActiveTrainingInfo() {
    const runningEntry = Object.entries(state.timers).find(([, t]) => t?.is_running);
    if (!runningEntry) return null;

    const [key] = runningEntry;
    const elapsedSec = getTimerElapsed(key);

    if (key.startsWith("plan_")) {
        const dow = Number(key.replace("plan_", ""));
        const plan = state.plans[dow];
        return {
            key,
            dow,
            title: plan?.name ? `Treinando ${plan.name}` : "Treinando Musculação",
            detail: plan?.focus ? ` • ${plan.focus}` : "",
            elapsedSec
        };
    }

    if (key.startsWith("extra_")) {
        const id = key.replace("extra_", "");
        const extra = state.extraWorkouts.find((x) => String(x.id) === String(id));
        return {
            key,
            dow: extra?.day_of_week ?? null,
            title: extra?.name ? `Agora no ${extra.name}` : "Em modalidade extra",
            detail: extra?.notes ? ` • ${extra.notes}` : "",
            elapsedSec
        };
    }

    return {
        key,
        dow: null,
        title: "Treinando agora",
        detail: "",
        elapsedSec
    };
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

function getLocalBio(userId) {
    return localStorage.getItem(`pulsefit_bio_${userId}`) || "";
}

function getLocalBannerPath(userId) {
    return localStorage.getItem(`pulsefit_banner_${userId}`) || "";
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
    state.avatarUrl = await getAvatarUrl(state.profile.avatar_path);

    const bannerPath = state.profile.banner_path || getLocalBannerPath(user.id);
    state.bannerUrl = bannerPath ? await getAvatarUrl(bannerPath) : "";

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

    await initPresence();
    await initInboxListener();

    clearInterval(tickerInterval);
    tickerInterval = setInterval(() => {
        const running = Object.values(state.timers).some((t) => t.is_running);
        if (running) {
            document.querySelectorAll("[data-timer-key]").forEach((node) => {
                node.textContent = formatDuration(getTimerElapsed(node.dataset.timerKey));
            });
            const active = getActiveTrainingInfo();
            if (active && el("profileLiveElapsed")) {
                el("profileLiveElapsed").textContent = formatDuration(active.elapsedSec);
            }
        }
    }, 1000);
}

async function logout() {
    clearInterval(tickerInterval);

    if (presenceChannel) {
        try {
            await presenceChannel.untrack();
        } catch (_) {
            // prossegue para remover o canal mesmo se o socket já caiu
        }
        await supabase.removeChannel(presenceChannel);
        presenceChannel = null;
    }
    if (inboxChannel) {
        await supabase.removeChannel(inboxChannel);
        inboxChannel = null;
    }

    contacts = [];
    activePeer = null;
    seenChatIds.clear();
    onlineUserIds.clear();
    lastMessageByDm.clear();
    unreadByDm.clear();
    avatarUrlCache.clear();

    closePeerProfileModal();

    if (el("chatContactsList")) el("chatContactsList").innerHTML = "";
    const headerAvatar = document.querySelector(".chat-header .chat-peer-avatar");
    if (headerAvatar) headerAvatar.remove();
    if (el("chatPeerName")) el("chatPeerName").textContent = "Selecione uma conversa";
    if (el("chatStatus")) el("chatStatus").textContent = "Aguardando seleção...";
    if (el("chatTextInput")) el("chatTextInput").disabled = true;
    if (el("chatSendBtn")) el("chatSendBtn").disabled = true;
    if (el("viewPeerProfileBtn")) el("viewPeerProfileBtn").disabled = true;
    el("chatMessages").innerHTML = "";

    await supabase.auth.signOut();
    sessionUser = null;

    state.profile = null;
    state.avatarUrl = "";
    state.bannerUrl = "";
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
    if (el("profileBioDisplay")) el("profileBioDisplay").textContent = "";
    if (el("profileCover")) el("profileCover").style.backgroundImage = "none";
    if (el("profileEditorCard")) el("profileEditorCard").hidden = true;
    el("profileModalitiesTags").innerHTML = "";
    el("loginForm").reset();
    el("loginError").textContent = "";

    document.body.classList.remove("is-authenticated");
    el("dashboard").classList.remove("active");
    el("loginScreen").classList.remove("hidden");
}

window.addEventListener("pagehide", () => {
    if (presenceChannel) {
        presenceChannel.untrack();
    }
});

/* ================= HEADER & PERFIL (FEED EDITÁVEL) ================= */
function renderHeader() {
    const p = state.profile;
    const avatar = el("headerAvatar");
    if (state.avatarUrl) {
        avatar.innerHTML = `<img src="${state.avatarUrl}" alt="${escapeHtml(p.full_name)}" />`;
    } else {
        avatar.textContent = initials(p.full_name);
    }
    el("headerName").textContent = p.full_name || "Aluno";
    el("headerGoal").textContent = p.goal || "Sem meta";
}

function renderProfileLiveStatus() {
    const banner = el("profileLiveBanner");
    if (!banner) return;

    const active = getActiveTrainingInfo();
    if (!active) {
        banner.hidden = true;
        return;
    }

    banner.hidden = false;
    el("profileLiveTitle").textContent = active.title;
    el("profileLiveDetail").textContent = active.detail;
    el("profileLiveElapsed").textContent = formatDuration(active.elapsedSec);
}

function renderProfile() {
    const p = state.profile;
    if (!p) return;

    const cover = el("profileCover");
    if (cover) {
        const bgUrl = state.bannerUrl || state.avatarUrl;
        cover.style.backgroundImage = bgUrl ? `url("${bgUrl}")` : "none";
    }

    const preview = el("profileAvatarPreview");
    if (state.avatarUrl) {
        preview.innerHTML = `<img src="${state.avatarUrl}" alt="${escapeHtml(p.full_name)}" />`;
    } else {
        preview.textContent = initials(p.full_name);
    }

    const bio = String(p.bio ?? getLocalBio(sessionUser.id) ?? "").trim();
    if (el("profileBioDisplay")) {
        el("profileBioDisplay").textContent = bio || "Adicione uma bio em Editar perfil para contar seus objetivos e rotina.";
    }

    el("profileDisplayName").textContent = p.full_name || "Aluno";
    el("profileGoalBadge").textContent = p.goal || "Sem meta";
    el("profileSubtitle").textContent = `${p.experience_level || "Iniciante"} • ${p.split_name || "Sem divisão"}`;

    const mods = uniqueModalities(p.modalities);
    el("profileModalitiesTags").innerHTML = mods.length
        ? mods.map((m) => `<span class="technique-badge">${escapeHtml(m)}</span>`).join("")
        : `<span class="muted-text">Nenhuma modalidade selecionada</span>`;

    renderProfileLiveStatus();

    const last = state.completedLog[state.completedLog.length - 1];
    el("statMonthCount").textContent = (p.month_base_count || 0) + state.completedLog.length;
    el("statStreakWeeks").textContent = `${p.streak_weeks || 0} sem`;
    el("statLastWorkout").textContent = last ? `${last.workout_name} (${last.workout_date})` : "Nenhum ainda";

    if (el("profBio")) el("profBio").value = bio;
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
        return `<button type="button" class="chip-btn ${active ? "active" : ""}" data-mod="${escapeHtml(mod)}">${escapeHtml(mod)}</button>`;
    }).join("");

    el("measuresList").innerHTML = state.measures.length
        ? `<div class="list-stack">${state.measures.map((m) => `
        <div class="list-row">
          <span><strong>${m.weight_kg} kg</strong> — ${escapeHtml(m.notes || "Sem medidas extras")}</span>
          <span class="muted-text">${m.measured_at}</span>
        </div>`).join("")}</div>`
        : `<div class="empty-state"><strong>Sem histórico de peso ou medidas</strong><span>Registre sua primeira pesagem acima.</span></div>`;

    el("prsList").innerHTML = state.prs.length
        ? `<div class="list-stack">${state.prs.map((r) => `
        <div class="list-row">
          <strong>${escapeHtml(r.exercise)}</strong>
          <span class="tag">${r.load_value} ${r.unit || p.unit_system || "kg"}</span>
        </div>`).join("")}</div>`
        : `<div class="empty-state"><strong>Nenhum recorde de carga</strong><span>Adicione seu PR principal.</span></div>`;

    const displayName = p.full_name || "Aluno";
    el("progressPhotosGrid").innerHTML = state.progressPhotos.length
        ? state.progressPhotos.map((ph) => {
            const dateLabel = formatMonthYearPt(ph.taken_at);
            const captionText = String(ph.caption || "").trim();
            return `
                <article class="peer-post">
                    <div class="peer-post-header">
                        ${renderAvatarHtml(displayName, state.avatarUrl, "peer-post-avatar")}
                        <div class="peer-post-author">
                            <strong>${escapeHtml(displayName)}</strong>
                            <span class="peer-post-date">${escapeHtml(dateLabel)} • ${escapeHtml(ph.privacy)}</span>
                        </div>
                    </div>
                    ${ph.signedUrl ? `
                        <div class="peer-post-media">
                            <img src="${escapeHtml(ph.signedUrl)}" alt="${escapeHtml(captionText || "Foto de progresso")}" data-zoom="true" />
                        </div>
                    ` : `<div class="peer-post-body muted-text">Imagem indisponível.</div>`}
                    ${captionText ? `<div class="peer-post-body"><strong>${escapeHtml(displayName)}</strong>${escapeHtml(captionText)}</div>` : ""}
                </article>
            `;
        }).join("")
        : `<div class="empty-state"><strong>Sem fotos de progresso</strong><span>Use o botão "Enviar foto" ou "Postar progresso" para começar seu feed.</span></div>`;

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

/* ================= MODAL VER PERFIL (APRESENTAÇÃO + FEED) ================= */
function closePeerProfileModal() {
    const modal = el("peerProfileModal");
    if (!modal) return;
    modal.classList.remove("active");
    modal.setAttribute("aria-hidden", "true");
}

async function openPeerProfileModal(peerId) {
    if (!sessionUser || !peerId) return;
    const isSelf = peerId === sessionUser.id;
    const modal = el("peerProfileModal");
    if (!modal) return;

    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    let profile = isSelf ? state.profile : null;
    let completed = isSelf ? state.completedLog : [];
    let photos = isSelf ? state.progressPhotos : [];
    let avatarUrl = isSelf ? state.avatarUrl : "";
    let bannerUrl = isSelf ? (state.bannerUrl || state.avatarUrl) : "";

    if (!isSelf) {
        const [profRes, compRes, photoRes] = await Promise.all([
            supabase.from("profiles").select("*").eq("id", peerId).single(),
            supabase.from("completed_workouts").select("*").eq("profile_id", peerId).order("created_at", { ascending: true }),
            supabase.from("progress_photos").select("*").eq("profile_id", peerId).eq("privacy", "academia").order("taken_at", { ascending: false })
        ]);
        profile = profRes.data;
        completed = compRes.data || [];
        avatarUrl = await getAvatarUrl(profile?.avatar_path);
        bannerUrl = (profile?.banner_path ? await getAvatarUrl(profile.banner_path) : "") || avatarUrl;
        photos = await Promise.all(
            (photoRes.data || []).map(async (ph) => ({
                ...ph,
                signedUrl: await getSignedUrl("progress-photos", ph.storage_path)
            }))
        );
    }

    if (!profile) return;

    const banner = el("peerBanner");
    banner.style.backgroundImage = bannerUrl ? `url("${bannerUrl}")` : "none";

    const avatarBox = el("peerModalAvatar");
    avatarBox.innerHTML = avatarUrl
        ? `<img src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(profile.full_name)}" />`
        : escapeHtml(initials(profile.full_name));

    const age = calcAge(profile.birth_date);
    const metaParts = [
        age !== null ? `${age} anos` : null,
        profile.experience_level || null,
        profile.split_name || null
    ].filter(Boolean);

    el("peerModalName").textContent = profile.full_name || "Aluno";
    el("peerModalGoal").textContent = profile.goal || "Sem meta";
    el("peerModalMeta").textContent = metaParts.join(" • ") || "Apresentação do aluno";

    const monthCount = completed.filter((c) => String(c.workout_date || "").startsWith(monthPrefix)).length;
    const lastWorkout = completed[completed.length - 1];

    el("peerStatMonth").textContent = String((isSelf ? (profile.month_base_count || 0) : 0) + monthCount);
    el("peerStatStreak").textContent = `${profile.streak_weeks || 0} sem`;
    el("peerStatLast").textContent = lastWorkout ? `${lastWorkout.workout_name} (${lastWorkout.workout_date})` : "Nenhum ainda";

    const mods = uniqueModalities(profile.modalities);
    el("peerModalities").innerHTML = mods.length
        ? mods.map((m) => `<span class="technique-badge">${escapeHtml(m)}</span>`).join("")
        : `<span class="muted-text">Nenhuma modalidade cadastrada.</span>`;

    const gallery = el("peerProgressGallery");
    const displayName = profile.full_name || "Aluno";

    gallery.innerHTML = photos.length
        ? photos.map((ph) => {
            const dateLabel = formatMonthYearPt(ph.taken_at);
            const captionText = String(ph.caption || "").trim();
            const captionHtml = captionText
                ? `<div class="peer-post-body"><strong>${escapeHtml(displayName)}</strong>${escapeHtml(captionText)}</div>`
                : "";

            return `
                <article class="peer-post">
                    <div class="peer-post-header">
                        ${renderAvatarHtml(displayName, avatarUrl, "peer-post-avatar")}
                        <div class="peer-post-author">
                            <strong>${escapeHtml(displayName)}</strong>
                            <span class="peer-post-date">${escapeHtml(dateLabel)}</span>
                        </div>
                    </div>
                    ${ph.signedUrl ? `
                        <div class="peer-post-media">
                            <img src="${escapeHtml(ph.signedUrl)}" alt="${escapeHtml(captionText || "Foto de progresso")}" data-zoom="true" />
                        </div>
                    ` : `<div class="peer-post-body muted-text">Imagem indisponível.</div>`}
                    ${captionHtml}
                </article>
            `;
        }).join("")
        : `<div class="empty-state"><strong>Nenhuma foto pública na academia</strong><span>Fotos marcadas como "Visível na academia" aparecem aqui.</span></div>`;

    modal.classList.add("active");
    modal.setAttribute("aria-hidden", "false");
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
          <div class="list-row"><span>${escapeHtml(ex.name)}</span><span class="technique-badge">${ex.sets}x ${escapeHtml(ex.reps)}</span></div>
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
            <strong>${escapeHtml(item.workout_name)}</strong>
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
async function syncPresenceTrack() {
    if (!presenceChannel || !sessionUser) return;
    const active = getActiveTrainingInfo();
    try {
        await presenceChannel.track({
            user_id: sessionUser.id,
            name: state.profile?.full_name || "Aluno",
            online_at: new Date().toISOString(),
            training_label: active?.title || null
        });
    } catch (_) {
        // ignora erro se canal ainda não estiver pronto
    }
}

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

    state.timers[key] = !error && data ? data : current;
    renderWorkoutTab();
    renderProfileLiveStatus();
    await syncPresenceTrack();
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
          <div><h3>Ajustar ${escapeHtml(plan.name)}</h3><p class="muted-text">${escapeHtml(plan.focus)}</p></div>
          <div class="head-actions">
            <button type="button" class="ghost-btn" id="restoreDefaultPlanBtn">Restaurar padrão</button>
            <button type="button" class="ghost-btn" id="cancelEditPlanBtn">Cancelar</button>
          </div>
        </div>
        <form id="editPlanForm">
          ${plan.exercises.map((ex, idx) => `
            <div class="detail-row">
              <div class="detail-name">${escapeHtml(ex.name)}</div>
              <div class="detail-grid">
                <div class="detail-field"><label>Séries</label><input type="number" min="1" max="12" data-idx="${idx}" data-field="sets" value="${ex.sets}" /></div>
                <div class="detail-field"><label>Repetições</label><input type="text" data-idx="${idx}" data-field="reps" value="${escapeHtml(ex.reps)}" /></div>
                <div class="detail-field"><label>Descanso</label><input type="text" data-idx="${idx}" data-field="rest_text" value="${escapeHtml(ex.rest_text)}" /></div>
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
          <div><h3>${escapeHtml(plan.name)}</h3><p class="muted-text">${escapeHtml(plan.focus)}</p></div>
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
                  <div class="name"><span>${escapeHtml(ex.name)}</span><span class="technique-badge">${escapeHtml(ex.technique)}</span></div>
                  <div class="sets">${ex.sets} séries • Descanso ${escapeHtml(ex.rest_text)}</div>
                  <div class="technique-hint">${TECHNIQUE_HINTS[ex.technique] || ""}</div>
                </div>
                <div class="exercise-side">
                  <span class="reps">${escapeHtml(ex.reps)} reps</span>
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
              <button type="button" class="btn" data-complete-workout="${timerKey}" data-name="${escapeHtml(plan.name)}" data-type="plan">Concluir treino</button>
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
            <h4>${escapeHtml(ex.name)}</h4>
            <p class="muted-text">${DAY_NAMES[ex.day_of_week]} às ${shortTimeStr(ex.start_time)}${ex.notes ? ` • ${escapeHtml(ex.notes)}` : ""}</p>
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
            <button type="button" class="btn" style="width:auto;margin-top:0;padding:8px 14px;font-size:var(--fs-xs);" data-complete-workout="${key}" data-name="${escapeHtml(ex.name)}" data-type="extra">Concluir treino</button>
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
    await syncPresenceTrack();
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

/* ================= CHAT DM + PRESENCE + INBOX ================= */
function syncChatHeaderAvatar(peer) {
    const header = document.querySelector(".chat-header");
    const nameEl = el("chatPeerName");
    if (!header || !nameEl) return;

    let avatarEl = header.querySelector(".chat-peer-avatar");
    if (!avatarEl) {
        avatarEl = document.createElement("span");
        avatarEl.className = "chat-peer-avatar";
        nameEl.parentElement.insertAdjacentElement("beforebegin", avatarEl);
    }

    const label = peer?.full_name || "Aluno";
    if (peer?.avatarUrl) {
        avatarEl.innerHTML = `<img src="${escapeHtml(peer.avatarUrl)}" alt="${escapeHtml(label)}" />`;
    } else {
        avatarEl.textContent = initials(label);
    }
}

function appendChatMessage(row) {
    if (seenChatIds.has(row.id)) return;
    seenChatIds.add(row.id);

    const isMe = row.profile_id === sessionUser?.id;
    const item = document.createElement("div");
    item.className = `msg ${isMe ? "me" : "them"}`;

    const time = new Date(row.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const body = row.msg_type === "image" && row.signedUrl
        ? `<img src="${row.signedUrl}" alt="Imagem enviada por ${escapeHtml(row.sender_name)}" data-zoom="true" />`
        : `<span>${escapeHtml(row.content_text || "")}</span>`;

    item.innerHTML = `<span class="author">${escapeHtml(row.sender_name)}</span>${body}<span class="time">${time}</span>`;
    const messagesEl = el("chatMessages");
    messagesEl.appendChild(item);
    messagesEl.scrollTop = messagesEl.scrollHeight;

    const img = item.querySelector("img");
    if (img) {
        img.addEventListener("load", () => {
            messagesEl.scrollTop = messagesEl.scrollHeight;
        }, { once: true });
    }
}

function updatePeerStatusText() {
    if (!activePeer || !el("chatStatus")) return;
    const isOnline = onlineUserIds.has(activePeer.id);
    const peerLabel = activePeer.full_name || "aluno";
    el("chatStatus").textContent = isOnline
        ? `Online agora • DM com ${peerLabel}`
        : `Offline • DM com ${peerLabel}`;
}

function renderContactsList() {
    const listEl = el("chatContactsList");
    if (!listEl || !sessionUser) return;

    if (!contacts.length) {
        listEl.innerHTML = `<div class="empty-state"><strong>Nenhum outro aluno</strong><span>Cadastre Ana ou Luiza no Auth.</span></div>`;
        return;
    }

    listEl.innerHTML = contacts.map((peer) => {
        const isActive = activePeer?.id === peer.id;
        const isOnline = onlineUserIds.has(peer.id);
        const dmKey = buildDmKey(sessionUser.id, peer.id);
        const preview = lastMessageByDm.get(dmKey);
        const unread = unreadByDm.get(dmKey) || 0;
        const peerName = peer.full_name || "Aluno";

        return `
            <button type="button" class="contact-item ${isActive ? "active" : ""}" data-peer-id="${peer.id}">
                <div class="contact-top">
                    <span class="contact-user">
                        ${renderAvatarHtml(peerName, peer.avatarUrl, "contact-avatar")}
                        <span class="presence-dot ${isOnline ? "online" : ""}" aria-hidden="true"></span>
                        <strong>${escapeHtml(peerName)}</strong>
                    </span>
                    ${unread > 0 ? `<span class="unread-badge">${unread}</span>` : `<small>${preview?.time || ""}</small>`}
                </div>
                <span class="contact-preview">${escapeHtml(preview?.text || (isOnline ? "Online — clique para conversar" : "Offline — clique para conversar"))}</span>
            </button>
        `;
    }).join("");
}

async function initPresence() {
    if (!sessionUser || presenceChannel) return;

    presenceChannel = supabase.channel("presence-academia", {
        config: { presence: { key: sessionUser.id } }
    });

    const syncPresence = () => {
        const stateObj = presenceChannel.presenceState();
        onlineUserIds.clear();
        Object.keys(stateObj).forEach((uid) => onlineUserIds.add(uid));
        renderContactsList();
        updatePeerStatusText();
    };

    presenceChannel
        .on("presence", { event: "sync" }, syncPresence)
        .on("presence", { event: "join" }, syncPresence)
        .on("presence", { event: "leave" }, syncPresence)
        .subscribe(async (status) => {
            if (status === "SUBSCRIBED") {
                await syncPresenceTrack();
            }
        });
}

async function loadInboxPreviews() {
    if (!sessionUser) return;

    const { data } = await supabase
        .from("chat_messages")
        .select("dm_key, profile_id, recipient_id, msg_type, content_text, created_at")
        .or(`profile_id.eq.${sessionUser.id},recipient_id.eq.${sessionUser.id}`)
        .order("created_at", { ascending: false })
        .limit(200);

    lastMessageByDm.clear();
    for (const row of data || []) {
        const key = row.dm_key || (row.recipient_id ? buildDmKey(row.profile_id, row.recipient_id) : null);
        if (!key || lastMessageByDm.has(key)) continue;
        lastMessageByDm.set(key, {
            text: row.msg_type === "image" ? "📷 Foto" : (row.content_text || ""),
            time: new Date(row.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
        });
    }
}

async function initInboxListener() {
    if (!sessionUser || inboxChannel) return;

    inboxChannel = supabase
        .channel(`inbox-${sessionUser.id}`)
        .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "chat_messages", filter: `recipient_id=eq.${sessionUser.id}` },
            async (payload) => {
                const row = payload.new;
                const dmKey = row.dm_key || buildDmKey(row.profile_id, row.recipient_id);
                lastMessageByDm.set(dmKey, {
                    text: row.msg_type === "image" ? "📷 Foto" : (row.content_text || ""),
                    time: new Date(row.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
                });

                const isViewingThisDm = activePeer
                    && activePeer.id === row.profile_id
                    && el("page-chat")?.classList.contains("active");

                if (isViewingThisDm) {
                    if (row.msg_type === "image" && row.image_path) {
                        row.signedUrl = await getSignedUrl("chat-images", row.image_path);
                    }
                    appendChatMessage(row);
                } else {
                    unreadByDm.set(dmKey, (unreadByDm.get(dmKey) || 0) + 1);
                }
                renderContactsList();
            }
        )
        .subscribe();
}

async function selectPeer(peer) {
    activePeer = peer;
    const dmKey = buildDmKey(sessionUser.id, peer.id);
    unreadByDm.set(dmKey, 0);
    renderContactsList();

    syncChatHeaderAvatar(peer);
    el("chatPeerName").textContent = peer.full_name || "Aluno";
    el("chatTextInput").disabled = false;
    el("chatSendBtn").disabled = false;
    if (el("viewPeerProfileBtn")) el("viewPeerProfileBtn").disabled = false;
    el("chatMessages").innerHTML = "";
    seenChatIds.clear();

    const { data: history } = await supabase
        .from("chat_messages")
        .select("*")
        .eq("dm_key", dmKey)
        .order("created_at", { ascending: true })
        .limit(80);

    for (const row of history || []) {
        if (row.msg_type === "image" && row.image_path) {
            row.signedUrl = await getSignedUrl("chat-images", row.image_path);
        }
        appendChatMessage(row);
    }

    updatePeerStatusText();
}

async function loadContacts() {
    const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, goal, avatar_path")
        .neq("id", sessionUser.id)
        .order("full_name", { ascending: true });

    if (error) {
        console.error("Erro ao carregar contatos:", error);
        el("chatStatus").textContent = `Erro ao carregar alunos: ${error.message}`;
        contacts = [];
    } else {
        contacts = await Promise.all(
            (data || []).map(async (c) => ({
                ...c,
                avatarUrl: await getAvatarUrl(c.avatar_path)
            }))
        );
    }

    const presenceState = presenceChannel ? presenceChannel.presenceState() : {};
    const knownIds = new Set(contacts.map((c) => c.id));

    for (const [uid, metas] of Object.entries(presenceState)) {
        if (uid === sessionUser.id || knownIds.has(uid)) continue;
        const meta = metas?.[0] || {};
        contacts.push({
            id: uid,
            full_name: meta.name || "Aluno online",
            goal: "Online",
            avatar_path: null,
            avatarUrl: ""
        });
    }

    renderContactsList();

    if (activePeer) {
        const updatedPeer = contacts.find((c) => c.id === activePeer.id);
        if (updatedPeer) await selectPeer(updatedPeer);
        return;
    }
    if (contacts.length > 0) {
        await selectPeer(contacts[0]);
    }
}

async function initChat() {
    await initPresence();
    await initInboxListener();
    await loadInboxPreviews();
    await loadContacts();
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
el("jumpLiveWorkoutBtn")?.addEventListener("click", () => {
    const active = getActiveTrainingInfo();
    if (active?.dow !== null && active?.dow !== undefined) {
        selectedWorkoutDay = active.dow;
    }
    switchTab("workout");
});

/* Gaveta Editar Perfil */
el("toggleEditProfileBtn")?.addEventListener("click", () => {
    const card = el("profileEditorCard");
    if (!card) return;
    card.hidden = !card.hidden;
    if (!card.hidden) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
});
el("closeEditProfileBtn")?.addEventListener("click", () => {
    if (el("profileEditorCard")) el("profileEditorCard").hidden = true;
});

/* Atalhos rápidos no feed do perfil */
el("changeAvatarBtn")?.addEventListener("click", () => el("profilePhotoInput")?.click());
el("changeBannerBtn")?.addEventListener("click", () => el("profileBannerInput")?.click());
el("feedUploadPhotoBtn")?.addEventListener("click", () => el("progressPhotoInput")?.click());
el("quickPostProgressBtn")?.addEventListener("click", () => {
    el("progressCaption")?.scrollIntoView({ behavior: "smooth", block: "center" });
    el("progressCaption")?.focus();
});
el("quickOpenPrBtn")?.addEventListener("click", () => {
    el("prsCard")?.scrollIntoView({ behavior: "smooth", block: "center" });
    el("prExercise")?.focus();
});
el("quickOpenMeasureBtn")?.addEventListener("click", () => {
    el("measuresCard")?.scrollIntoView({ behavior: "smooth", block: "center" });
    el("measureDate")?.focus();
});
el("quickToggleQrBtn")?.addEventListener("click", () => {
    el("qrBox").hidden = !el("qrBox").hidden;
    el("qrBox")?.scrollIntoView({ behavior: "smooth", block: "center" });
});

el("viewPeerProfileBtn")?.addEventListener("click", () => {
    if (activePeer) openPeerProfileModal(activePeer.id);
});
el("viewMyPublicProfileBtn")?.addEventListener("click", () => {
    if (sessionUser) openPeerProfileModal(sessionUser.id);
});
el("peerModalClose")?.addEventListener("click", closePeerProfileModal);
el("peerProfileModal")?.addEventListener("click", (e) => {
    if (e.target === el("peerProfileModal")) closePeerProfileModal();
});

el("profilePhotoInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file || file.size > MAX_IMAGE_BYTES) return;
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${sessionUser.id}/avatar.${ext}`;
    const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
    if (error) return;
    await supabase.from("profiles").update({ avatar_path: path }).eq("id", sessionUser.id);
    avatarUrlCache.delete(path);
    state.profile.avatar_path = path;
    state.avatarUrl = await getAvatarUrl(path);
    renderHeader();
    renderProfile();
    e.target.value = "";
});

el("profileBannerInput")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file || file.size > MAX_IMAGE_BYTES) return;
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${sessionUser.id}/banner.${ext}`;
    const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
    if (error) return;

    localStorage.setItem(`pulsefit_banner_${sessionUser.id}`, path);
    const { error: dbErr } = await supabase.from("profiles").update({ banner_path: path }).eq("id", sessionUser.id);
    if (!dbErr) state.profile.banner_path = path;

    avatarUrlCache.delete(path);
    state.bannerUrl = await getAvatarUrl(path);
    renderProfile();
    e.target.value = "";
});

el("modalityChips").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-mod]");
    if (!btn) return;
    const mod = sanitizeModalityLabel(btn.dataset.mod);
    const current = uniqueModalities(state.profile.modalities);
    const next = current.includes(mod) ? current.filter((m) => m !== mod) : [...current, mod];
    await supabase.from("profiles").update({ modalities: next }).eq("id", sessionUser.id);
    state.profile.modalities = next;
    renderProfile();
});

el("profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const bioVal = el("profBio")?.value.trim() || "";
    localStorage.setItem(`pulsefit_bio_${sessionUser.id}`, bioVal);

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

    const { data, error } = await supabase
        .from("profiles")
        .update({ ...patch, bio: bioVal })
        .eq("id", sessionUser.id)
        .select("*")
        .single();

    if (!error && data) {
        state.profile = data;
    } else {
        const fallback = await supabase
            .from("profiles")
            .update(patch)
            .eq("id", sessionUser.id)
            .select("*")
            .single();
        if (!fallback.error && fallback.data) state.profile = fallback.data;
    }

    if (el("profileEditorCard")) el("profileEditorCard").hidden = true;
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
    e.target.value = "";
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

el("chatContactsList").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-peer-id]");
    if (!btn) return;
    const peer = contacts.find((c) => c.id === btn.dataset.peerId);
    if (peer) await selectPeer(peer);
});

el("chatForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activePeer) return;
    const text = el("chatTextInput").value.trim();
    if (!text) return;

    const dmKey = buildDmKey(sessionUser.id, activePeer.id);
    const { data, error } = await supabase.from("chat_messages").insert({
        profile_id: sessionUser.id,
        recipient_id: activePeer.id,
        dm_key: dmKey,
        sender_name: state.profile.full_name || "Aluno",
        msg_type: "text",
        content_text: text
    }).select("*").single();

    if (!error && data) {
        lastMessageByDm.set(dmKey, {
            text,
            time: new Date(data.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
        });
        appendChatMessage(data);
        renderContactsList();
    }
    el("chatTextInput").value = "";
});

el("chatImageBtn").addEventListener("click", () => el("chatImageInput").click());
el("chatImageInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file || !activePeer) return;
    if (file.size > MAX_IMAGE_BYTES) {
        alert("A imagem deve ter no máximo 2 MB.");
        e.target.value = "";
        return;
    }

    const dmKey = buildDmKey(sessionUser.id, activePeer.id);
    const path = `${sessionUser.id}/dm-${dmKey}/${Date.now()}-${file.name}`;
    const { error: upErr } = await supabase.storage.from("chat-images").upload(path, file, { contentType: file.type });

    if (!upErr) {
        const { data, error } = await supabase.from("chat_messages").insert({
            profile_id: sessionUser.id,
            recipient_id: activePeer.id,
            dm_key: dmKey,
            sender_name: state.profile.full_name || "Aluno",
            msg_type: "image",
            image_path: path
        }).select("*").single();

        if (!error && data) {
            lastMessageByDm.set(dmKey, {
                text: "📷 Foto",
                time: new Date(data.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
            });
            data.signedUrl = await getSignedUrl("chat-images", path);
            appendChatMessage(data);
            renderContactsList();
        }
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
