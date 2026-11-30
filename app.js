"use strict";

// 정적 시연 앱입니다. 기기 통신과 서버 요청은 하지 않습니다.
const STORAGE_KEY = "haruyak.demo.v1";
const TIME_ZONE = "Asia/Seoul";
const $ = (selector) => document.querySelector(selector);
const icons = (name, className = "") => `<svg class="icon ${className}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);
const validTime = (value) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `demo-${Date.now()}-${Math.random().toString(36).slice(2)}`;

function dateKey(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function clockTime(date = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).format(date);
}

function scheduledDate(day, time) {
  return new Date(`${day}T${time}:00+09:00`);
}

function dateLabel(key) {
  const now = new Date();
  const formatted = new Intl.DateTimeFormat("ko-KR", {
    timeZone: TIME_ZONE, month: "long", day: "numeric", weekday: "short"
  }).format(scheduledDate(key, "12:00"));
  if (key === dateKey(now)) return `오늘 · ${formatted}`;
  if (key === dateKey(new Date(now.getTime() - 86400000))) return `어제 · ${formatted}`;
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: TIME_ZONE, year: "numeric", month: "long", day: "numeric", weekday: "short"
  }).format(scheduledDate(key, "12:00"));
}

function defaultState() {
  const now = new Date();
  const yesterday = dateKey(new Date(now.getTime() - 86400000));
  const records = [{
    id: makeId(), scheduleId: "evening", name: "저녁 약", source: "scheduled",
    timestamp: scheduledDate(yesterday, "20:00").toISOString()
  }];
  const todayMorning = scheduledDate(dateKey(now), "08:00");
  if (todayMorning <= now) {
    records.push({ id: makeId(), scheduleId: "morning", name: "아침 약", source: "scheduled", timestamp: todayMorning.toISOString() });
  } else {
    records.push({ id: makeId(), scheduleId: "noon", name: "점심 약", source: "scheduled", timestamp: scheduledDate(yesterday, "13:00").toISOString() });
  }
  return {
    version: 1,
    schedules: [
      { id: "morning", time: "08:00", name: "아침 약", enabled: true },
      { id: "noon", time: "13:00", name: "점심 약", enabled: true },
      { id: "evening", time: "20:00", name: "저녁 약", enabled: true }
    ],
    records,
    device: null
  };
}

function validState(candidate) {
  if (!candidate || candidate.version !== 1 || !Array.isArray(candidate.schedules) || !Array.isArray(candidate.records)) return false;
  const validId = (id) => typeof id === "string" && id.length > 0;
  const validName = (name) => typeof name === "string" && name.trim().length > 0 && name.length <= 24;
  return candidate.schedules.every((item) => item && validId(item.id) && validName(item.name) && validTime(item.time) && typeof item.enabled === "boolean")
    && new Set(candidate.schedules.map((item) => item.id)).size === candidate.schedules.length
    && candidate.records.every((item) => item && validId(item.id) && validName(item.name)
      && ["manual", "scheduled"].includes(item.source) && (item.scheduleId === null || validId(item.scheduleId))
      && typeof item.timestamp === "string" && Number.isFinite(Date.parse(item.timestamp)))
    && new Set(candidate.records.map((item) => item.id)).size === candidate.records.length
    && (candidate.device == null || (typeof candidate.device === "object"
      && validId(candidate.device.id) && validName(candidate.device.name)));
}

let storageAvailable = true;
let recoveredData = false;
function loadState() {
  let raw;
  try { raw = localStorage.getItem(STORAGE_KEY); }
  catch { storageAvailable = false; }
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (validState(parsed)) return parsed;
    } catch { /* 손상된 시연 데이터는 기본 예시로 복구합니다. */ }
    recoveredData = true;
  }
  return defaultState();
}

let state = loadState();
// 기존 일정과 기록을 유지하면서 기기 연결 상태를 추가합니다.
state.device ??= null;
let historyFilter = "all";
let editingId = null;
let confirmCallback = null;
let isDispensing = false;
let toastTimeout;

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    storageAvailable = true;
  } catch { storageAvailable = false; }
  $("#storage-warning").hidden = storageAvailable;
}

function toast(message) {
  clearTimeout(toastTimeout);
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  toastTimeout = setTimeout(() => element.classList.remove("show"), 3200);
}

function sortedSchedules() {
  return [...state.schedules].sort((a, b) => a.time.localeCompare(b.time) || a.name.localeCompare(b.name, "ko"));
}

function timeIcon(time) {
  return Number(time.slice(0, 2)) >= 18 || Number(time.slice(0, 2)) < 6
    ? `<span class="time-of-day evening">${icons("moon")}</span>`
    : `<span class="time-of-day">${icons("sun")}</span>`;
}

function emptyState(icon, title, description, action = "") {
  return `<div class="empty-state">${icons(icon)}<h3>${escapeHTML(title)}</h3><p>${description}</p>${action}</div>`;
}

function nextSchedule(now = new Date()) {
  const enabled = sortedSchedules().filter((item) => item.enabled);
  if (!enabled.length) return null;
  const nextToday = enabled.find((item) => scheduledDate(dateKey(now), item.time) > now);
  const schedule = nextToday ?? enabled[0];
  const day = nextToday ? dateKey(now) : dateKey(new Date(now.getTime() + 86400000));
  return { schedule, date: scheduledDate(day, schedule.time), isTomorrow: !nextToday };
}

function renderHome() {
  const now = new Date();
  const today = dateKey(now);
  const next = nextSchedule(now);
  $("#next-name").textContent = next ? next.schedule.name : "아직 일정이 없어요";
  $("#next-time").textContent = next ? next.schedule.time : "--:--";
  $("#next-day").hidden = !next;
  $("#next-day").textContent = next?.isTomorrow ? "내일" : "오늘";
  $("#next-detail").textContent = next ? "매일 · 1회분" : "복용 일정을 추가하거나 켜주세요";
  if (next) {
    const minutes = Math.max(1, Math.ceil((next.date - now) / 60000));
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    $("#next-countdown").textContent = `${hours ? `${hours}시간 ` : ""}${rest || !hours ? `${rest}분 ` : ""}뒤 예정이에요`;
  } else {
    $("#next-countdown").textContent = "나에게 맞는 복약 리듬을 만들어 보세요";
  }
  const enabled = sortedSchedules().filter((item) => item.enabled);
  const todayRecords = state.records.filter((item) => dateKey(new Date(item.timestamp)) === today);
  $("#today-count").textContent = todayRecords.length;
  $("#schedule-count").textContent = enabled.length;
  $("#home-schedules").innerHTML = enabled.length ? enabled.map((item) => {
    const completed = todayRecords.some((record) => record.source === "scheduled" && record.scheduleId === item.id
      && Date.parse(record.timestamp) === scheduledDate(today, item.time).getTime());
    const isPast = scheduledDate(today, item.time) <= now;
    const label = completed ? "투출 완료" : isPast ? "시간 지남" : "대기 중";
    const status = completed ? "completed" : !isPast ? "upcoming" : "";
    return `<div class="schedule-row">${timeIcon(item.time)}<time class="row-time">${escapeHTML(item.time)}</time><div class="row-info"><p class="row-title">${escapeHTML(item.name)}</p><p class="row-subtitle">매일 · 1회분</p></div><span class="row-status ${status}">${completed ? icons("check") : ""}${label}</span></div>`;
  }).join("") : emptyState("calendar", "켜진 일정이 없어요", "복용 일정을 추가하거나 기존 일정을 켜주세요.", '<a class="text-link" href="#schedule">일정 관리하기 →</a>');
}

function renderSchedules() {
  const schedules = sortedSchedules();
  $("#schedule-total").textContent = `${schedules.length}개`;
  $("#schedule-list").innerHTML = schedules.length ? schedules.map((item) => `
    <div class="schedule-edit-row ${item.enabled ? "" : "is-paused"}">
      ${timeIcon(item.time)}
      <div class="row-info"><p class="row-title">${escapeHTML(item.name)}</p><p class="row-time">${escapeHTML(item.time)}</p><p class="row-subtitle">매일 반복 · 1회분${item.enabled ? "" : '<span class="paused-label">꺼짐</span>'}</p></div>
      <button class="switch" type="button" role="switch" aria-checked="${item.enabled}" aria-label="${escapeHTML(item.name)} 일정" data-toggle="${escapeHTML(item.id)}"></button>
      <button class="icon-button" type="button" aria-label="${escapeHTML(item.name)} 일정 수정" data-edit="${escapeHTML(item.id)}">${icons("edit")}</button>
    </div>`).join("") : emptyState("calendar", "첫 복용 일정을 만들어 보세요", "매일 챙길 약의 이름과 시간을 등록해 주세요.", '<button class="text-link inline-add" type="button">일정 추가하기 →</button>');
}

function renderDoseSelection() {
  const select = $("#dispense-selection");
  const previous = select.value;
  select.replaceChildren();
  sortedSchedules().forEach((item) => select.add(new Option(`${item.name} · ${item.time}`, item.id)));
  select.add(new Option("수동 투출", "manual"));
  if ([...select.options].some((option) => option.value === previous)) select.value = previous;
  renderDosePreview();
}

function selectedDose() {
  const schedule = state.schedules.find((item) => item.id === $("#dispense-selection").value);
  return { name: schedule?.name ?? "수동 투출" };
}

function renderDosePreview() {
  $("#selected-dose-name").textContent = selectedDose().name;
}

function renderHistory() {
  $("#history-total").textContent = state.records.length;
  const now = new Date();
  const today = dateKey(now);
  const period = $("#history-period").value;
  const firstDay = dateKey(new Date(now.getTime() - 6 * 86400000));
  const records = [...state.records].filter((item) => {
    const day = dateKey(new Date(item.timestamp));
    return (historyFilter === "all" || item.source === historyFilter)
      && (period !== "today" || day === today)
      && (period !== "week" || (day >= firstDay && day <= today));
  }).sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  const groups = new Map();
  records.forEach((record) => {
    const key = dateKey(new Date(record.timestamp));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  });
  $("#history-list").innerHTML = records.length ? [...groups].map(([key, entries]) => `
    <section class="history-group" aria-label="${escapeHTML(dateLabel(key))}">
      <h2 class="history-group-heading">${escapeHTML(dateLabel(key))}<span>${entries.length}건</span></h2>
      ${entries.map((item) => `<div class="history-row"><span class="history-check">${icons("check")}</span><div class="row-info"><p class="row-title">${escapeHTML(item.name)}</p><p class="row-subtitle">${item.source === "manual" ? "수동 투출" : "예약 투출"} · 1회분</p></div><div class="history-time"><span>${clockTime(new Date(item.timestamp))}</span><span class="row-status completed">투출 완료</span></div></div>`).join("")}
    </section>`).join("") : emptyState("history", "조건에 맞는 기록이 없어요", "다른 기간이나 투출 방식을 선택해 보세요.<br>투출이 완료되면 기록이 표시돼요.", '<a class="text-link" href="#dispense">수동 투출하기 →</a>');
}

function renderAll() {
  renderDevice();
  renderHome();
  renderSchedules();
  renderDoseSelection();
  renderHistory();
}

const pages = {
  home: { title: "오늘의 복약을 한눈에", label: "홈", description: "안녕하세요, 보호자님. 오늘도 편안한 하루 보내세요." },
  schedule: { title: "잊지 않도록, 복용 일정", label: "복용 일정", description: "매일의 복약 시간을 간편하게 관리해 보세요." },
  dispense: { title: "필요할 때, 수동 투출", label: "수동 투출", description: "투출할 약을 선택하고 원하는 시간에 챙겨주세요." },
  history: { title: "안심을 더하는 투출 기록", label: "투출 기록", description: "언제, 어떤 약이 투출되었는지 확인해 보세요." }
};

function updateEyebrow() {
  const current = location.hash.slice(1);
  $("#page-eyebrow").textContent = current === "home" || !pages[current]
    ? new Intl.DateTimeFormat("ko-KR", { timeZone: TIME_ZONE, month: "long", day: "numeric", weekday: "long" }).format(new Date())
    : "하루하루, 건강한 습관";
}

function showPage(focus = true) {
  const hash = location.hash.slice(1);
  const page = pages[hash] ? hash : "home";
  document.querySelectorAll(".page").forEach((section) => { section.hidden = section.id !== page; });
  document.querySelectorAll(".nav-link").forEach((link) => {
    const active = link.dataset.page === page;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  $("#page-title").textContent = pages[page].title;
  $("#page-description").textContent = pages[page].description;
  document.title = `${pages[page].label} · 하루약`;
  updateEyebrow();
  renderHome();
  renderHistory();
  if (focus) {
    $("#page-title").focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}

function openSchedule(id = null) {
  editingId = id;
  const item = state.schedules.find((schedule) => schedule.id === id);
  $("#schedule-form").reset();
  $("#schedule-error").hidden = true;
  $("#schedule-dialog-title").textContent = item ? "복용 일정 수정" : "복용 일정 추가";
  $("#schedule-name").value = item?.name ?? "";
  $("#schedule-time").value = item?.time ?? "08:00";
  $("#delete-schedule").hidden = !item;
  $("#schedule-dialog").showModal();
  $("#schedule-name").focus();
}

function confirmAction({ title, description, detail = "", action, icon = "dispense", onConfirm }) {
  $("#confirm-title").textContent = title;
  $("#confirm-description").textContent = description;
  $("#confirm-detail").textContent = detail;
  $("#confirm-detail").hidden = !detail;
  $("#confirm-action").textContent = action;
  $("#confirm-icon use").setAttribute("href", `#i-${icon}`);
  confirmCallback = onConfirm;
  $("#confirm-dialog").showModal();
}

$("#schedule-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("#schedule-name").value.trim();
  const time = $("#schedule-time").value;
  let error = "";
  if (!name) error = "일정 이름을 입력해 주세요.";
  else if (name.length > 24 || !validTime(time)) error = "이름은 24자 이내로, 시간은 올바른 형식으로 입력해 주세요.";
  else if (state.schedules.some((item) => item.id !== editingId && item.name === name && item.time === time)) error = "같은 이름과 시간의 일정이 이미 있어요.";
  if (error) {
    $("#schedule-error").textContent = error;
    $("#schedule-error").hidden = false;
    return;
  }
  const editing = state.schedules.find((item) => item.id === editingId);
  if (editing) Object.assign(editing, { name, time });
  else state.schedules.push({ id: makeId(), name, time, enabled: true });
  saveState();
  renderAll();
  $("#schedule-dialog").close();
  const trigger = editing
    ? [...document.querySelectorAll("[data-edit]")].find((button) => button.dataset.edit === editing.id)
    : $("#add-schedule");
  trigger?.focus({ preventScroll: true });
  toast(editing ? "복용 일정을 수정했어요." : "새로운 복용 일정을 추가했어요.");
});

$("#add-schedule").addEventListener("click", () => openSchedule());
$("#schedule-list").addEventListener("click", (event) => {
  const edit = event.target.closest("[data-edit]");
  if (edit) return openSchedule(edit.dataset.edit);
  if (event.target.closest(".inline-add")) return openSchedule();
  const toggle = event.target.closest("[data-toggle]");
  if (!toggle) return;
  const item = state.schedules.find((schedule) => schedule.id === toggle.dataset.toggle);
  if (!item) return;
  item.enabled = !item.enabled;
  saveState();
  renderAll();
  [...document.querySelectorAll("[data-toggle]")].find((button) => button.dataset.toggle === item.id)?.focus({ preventScroll: true });
  toast(`${item.name} 일정을 ${item.enabled ? "켰어요" : "껐어요"}.`);
});

$("#delete-schedule").addEventListener("click", () => {
  const item = state.schedules.find((schedule) => schedule.id === editingId);
  if (!item) return;
  $("#schedule-dialog").close();
  confirmAction({
    title: "이 일정을 삭제할까요?", description: "일정을 삭제해도 기존 투출 기록은 남아 있어요.",
    detail: `${item.name} · ${item.time}`, action: "일정 삭제", icon: "calendar",
    onConfirm() {
      state.schedules = state.schedules.filter((schedule) => schedule.id !== item.id);
      saveState(); renderAll();
      $("#add-schedule").focus({ preventScroll: true });
      toast("복용 일정을 삭제했어요.");
    }
  });
});

document.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => document.getElementById(button.dataset.closeDialog).close());
});
$("#confirm-dialog").addEventListener("close", () => { confirmCallback = null; });
$("#confirm-action").addEventListener("click", () => {
  const callback = confirmCallback;
  confirmCallback = null;
  $("#confirm-dialog").close();
  if (callback) callback();
});

// 향후 ESP32 연동 시 교체할 시연 경계입니다. 현재는 지연 후 항상 시연 결과만 돌려줍니다.
function simulateDispense() {
  return new Promise((resolve) => setTimeout(resolve, 1400));
}

async function dispense(dose) {
  if (isDispensing || !state.device) return;
  isDispensing = true;
  const button = $("#dispense-button");
  button.disabled = true;
  button.classList.add("is-busy");
  button.setAttribute("aria-busy", "true");
  button.querySelector("span").textContent = "약을 투출하고 있어요…";
  $("#dispense-selection").disabled = true;
  renderDevice();
  $("#dispense-result").hidden = true;
  toast("투출을 시작했어요.");
  try {
    await simulateDispense();
    const now = new Date();
    state.records.push({ id: makeId(), scheduleId: null, name: dose.name, source: "manual", timestamp: now.toISOString() });
    saveState();
    renderAll();
    $("#dispense-result-detail").textContent = `${dose.name} · 1회분 · ${clockTime(now)}`;
    $("#dispense-result").hidden = false;
    if (!$("#dispense").hidden) $("#dispense-result").scrollIntoView({ block: "nearest", behavior: "instant" });
    toast("투출을 완료했어요.");
  } finally {
    isDispensing = false;
    button.disabled = false;
    button.classList.remove("is-busy");
    button.removeAttribute("aria-busy");
    button.querySelector("span").textContent = "투출하기";
    $("#dispense-selection").disabled = false;
    renderDevice();
  }
}

$("#dispense-selection").addEventListener("change", renderDosePreview);
$("#dispense-button").addEventListener("click", () => {
  if (isDispensing) return;
  if (!state.device) return openConnection();
  const dose = selectedDose();
  confirmAction({
    title: "지금 투출할까요?", description: "투출할 약과 수량을 확인해 주세요.",
    detail: `${dose.name} · 1회분`, action: "투출 시작", onConfirm: () => dispense(dose)
  });
});

document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    historyFilter = button.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((filter) => {
      filter.classList.toggle("active", filter === button);
      filter.setAttribute("aria-pressed", String(filter === button));
    });
    renderHistory();
  });
});
$("#history-period").addEventListener("change", renderHistory);

function renderDevice() {
  const connected = Boolean(state.device);
  $("#device-status-label").textContent = connected ? "연결됨" : "연결 필요";
  $("#device-status").classList.toggle("disconnected", !connected);
  $("#device-name").textContent = state.device?.name ?? "약통을 연결해 주세요";
  $("#device-id").textContent = state.device?.id ?? "Wi-Fi로 간편하게 연결하세요";
  $("#device-wifi").hidden = !connected;
  $("#device-activity").textContent = connected ? (isDispensing ? "투출 중" : "대기 중") : "등록된 약통 없음";
  $("#device-schedule-count").textContent = `${state.schedules.filter((item) => item.enabled).length}개`;
  $("#connect-device span").textContent = connected ? "기기 관리" : "약통 연결하기";
  $("#connect-device .icon use").setAttribute("href", connected ? "#i-dispense" : "#i-plus");
  $("#connect-device").disabled = isDispensing;
  $("#connection-required").hidden = connected;
  $("#dispense-button").disabled = isDispensing || !connected;
  $("#disconnect-device").disabled = isDispensing;
}

// 연결 화면을 위한 임시 어댑터입니다. 현재 네트워크 요청은 하지 않습니다.
// PCB의 Wi-Fi/페어링 방식이 정해지면 discover/connect 구현만 교체합니다.
function deviceDelay(milliseconds, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("Cancelled", "AbortError"));
    const abort = () => { clearTimeout(timer); reject(new DOMException("Cancelled", "AbortError")); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, milliseconds);
    signal.addEventListener("abort", abort, { once: true });
  });
}
const deviceTransport = {
  async discover({ signal }) {
    await deviceDelay(1300, signal);
    return [{ id: "PILL-001", name: "하루약 투출기" }];
  },
  async connect(device, { signal }) {
    await deviceDelay(1200, signal);
    return { id: device.id };
  }
};

let connectionRequest = null;
let discoveredDevice = null;
function cancelConnectionRequest() {
  connectionRequest?.abort();
  connectionRequest = null;
}

function setConnectionStage(stage) {
  const stages = ["wifi", "mode", "search", "success", "manage"];
  stages.forEach((name) => { $(`#connection-${name}`).hidden = name !== stage; });
  $(".connection-progress").hidden = stage === "success" || stage === "manage";
  $("#connection-title").textContent = stage === "manage" ? "연결된 약통 관리" : stage === "success" ? "연결 완료" : "약통 연결하기";
  $("#connection-description").textContent = stage === "manage" ? "약통 이름과 연결 상태를 관리하세요." : stage === "success" ? "이제 하루약과 함께 복약 시간을 챙겨보세요." : "약통을 연결하고 복약 관리를 시작하세요.";
  document.querySelectorAll("[data-connection-step]").forEach((item, index) => {
    const current = item.dataset.connectionStep === stage;
    item.classList.toggle("current", current);
    item.classList.toggle("done", index < stages.indexOf(stage));
    if (current) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
  if ($("#connection-dialog").open) {
    const heading = $(`#connection-${stage}`).querySelector("h3, input");
    if (heading) {
      if (heading.tagName === "H3") heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    $("#connection-dialog").scrollTop = 0;
  }
}

function openConnection() {
  cancelConnectionRequest();
  $("#manage-device-error").hidden = true;
  if (state.device) {
    $("#managed-device-id").textContent = state.device.id;
    $("#managed-device-name").value = state.device.name;
    setConnectionStage("manage");
  } else {
    setConnectionStage("wifi");
  }
  $("#connection-dialog").showModal();
}

async function searchForDevice() {
  cancelConnectionRequest();
  const request = new AbortController();
  connectionRequest = request;
  discoveredDevice = null;
  $("#connection-searching").hidden = false;
  $("#connection-device-form").hidden = true;
  $("#connection-not-found").hidden = true;
  $("#connection-back-mode").hidden = false;
  $("#connection-error").hidden = true;
  $("#connection-device-form").reset();
  $("#connection-pair-button").disabled = false;
  $("#connection-pair-button").textContent = "이 약통 연결하기";
  $("#connection-pair-button").removeAttribute("aria-busy");
  $("#connection-device-name").disabled = false;
  $("#found-device-radio").disabled = false;
  $("#connection-search-again").disabled = false;
  setConnectionStage("search");
  try {
    const devices = await deviceTransport.discover({ signal: request.signal });
    if (request.signal.aborted || !$("#connection-dialog").open) return;
    discoveredDevice = devices[0] ?? null;
    if (discoveredDevice) {
      $("#found-device-name").textContent = discoveredDevice.name;
      $("#found-device-id").textContent = discoveredDevice.id;
      $("#found-device-radio").value = discoveredDevice.id;
      $("#found-device-radio").checked = true;
      $("#connection-device-form").hidden = false;
      $("#found-device-radio").focus();
    } else {
      $("#connection-not-found").hidden = false;
    }
  } catch (error) {
    if (error.name !== "AbortError") $("#connection-not-found").hidden = false;
  } finally {
    if (!request.signal.aborted) $("#connection-searching").hidden = true;
  }
}

$("#connect-device").addEventListener("click", openConnection);
$("#manual-connect-device").addEventListener("click", openConnection);
$("#connection-dialog").addEventListener("close", cancelConnectionRequest);
$("#connection-wifi-next").addEventListener("click", () => setConnectionStage("mode"));
$("#connection-back-wifi").addEventListener("click", () => setConnectionStage("wifi"));
$("#connection-back-mode").addEventListener("click", () => { cancelConnectionRequest(); setConnectionStage("mode"); });
["#connection-search-button", "#connection-search-again", "#connection-retry"].forEach((selector) => {
  $(selector).addEventListener("click", searchForDevice);
});

$("#connection-device-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!discoveredDevice || $("#connection-pair-button").disabled) return;
  const name = $("#connection-device-name").value.trim();
  if (!name || name.length > 24) {
    $("#connection-error").textContent = "약통 이름을 1~24자로 입력해 주세요.";
    $("#connection-error").hidden = false;
    return;
  }
  cancelConnectionRequest();
  const request = new AbortController();
  connectionRequest = request;
  $("#connection-error").hidden = true;
  $("#connection-pair-button").disabled = true;
  $("#connection-pair-button").textContent = "약통과 연결하고 있어요…";
  $("#connection-pair-button").setAttribute("aria-busy", "true");
  $("#connection-device-name").disabled = true;
  $("#found-device-radio").disabled = true;
  $("#connection-search-again").disabled = true;
  $("#connection-back-mode").hidden = true;
  try {
    const device = await deviceTransport.connect(discoveredDevice, { signal: request.signal });
    if (request.signal.aborted || !$("#connection-dialog").open) return;
    state.device = { id: device.id, name };
    saveState();
    renderAll();
    $("#connection-success-name").textContent = name;
    setConnectionStage("success");
  } catch (error) {
    if (error.name !== "AbortError") {
      $("#connection-error").textContent = "연결하지 못했어요. 약통 상태를 확인하고 다시 시도해 주세요.";
      $("#connection-error").hidden = false;
    }
  } finally {
    if (!request.signal.aborted) {
      $("#connection-pair-button").disabled = false;
      $("#connection-pair-button").textContent = "이 약통 연결하기";
      $("#connection-pair-button").removeAttribute("aria-busy");
      $("#connection-device-name").disabled = false;
      $("#found-device-radio").disabled = false;
      $("#connection-search-again").disabled = false;
      $("#connection-back-mode").hidden = false;
    }
  }
});

$("#connection-manage").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!state.device) return;
  const name = $("#managed-device-name").value.trim();
  if (!name || name.length > 24) {
    $("#manage-device-error").textContent = "약통 이름을 1~24자로 입력해 주세요.";
    $("#manage-device-error").hidden = false;
    return;
  }
  state.device.name = name;
  saveState(); renderDevice();
  $("#connection-dialog").close();
  toast("약통 이름을 변경했어요.");
});

$("#disconnect-device").addEventListener("click", () => {
  if (isDispensing || !state.device) return;
  $("#connection-dialog").close();
  confirmAction({
    title: "약통 연결을 해제할까요?", description: "복용 일정과 투출 기록은 그대로 남아 있어요.",
    detail: state.device.name, action: "연결 해제", icon: "wifi", onConfirm() {
      state.device = null;
      saveState(); renderAll();
      $("#dispense-result").hidden = true;
      toast("약통 연결을 해제했어요.");
    }
  });
});

window.addEventListener("hashchange", () => showPage());
// 자정을 넘기거나 다른 탭에서 돌아왔을 때도 한국 시간 기준으로 갱신합니다.
function refreshClock() { updateEyebrow(); renderHome(); renderHistory(); }
setInterval(refreshClock, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshClock(); });

saveState();
renderAll();
showPage(false);
if (recoveredData) toast("저장된 데이터를 읽지 못해 기본 설정을 불러왔어요.");
