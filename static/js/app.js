// Global App State Data
let state = {
  profile: {
    peak_energy: "morning",
    work_hours: 8,
    user_goal: "Maximize focus and consistency",
    technique: "pomodoro"
  },
  tasks: [],
  habits: [],
  dailySchedule: [],
  aiTips: []
};

// App UI status variables
let filterStatus = "pending";
let isPrioritizing = false;
let logs = [];
let isMuted = false;
let activeBlockId = null;

// Timer variables
let timerDuration = 25 * 60; // 25 mins
let timeLeft = 25 * 60;
let timerIntervalId = null;

// Initialize App on mount
window.addEventListener("DOMContentLoaded", () => {
  fetchData();
  startClock();
  
  // Render current date
  const today = new Date();
  document.getElementById("live-date").innerText = today.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
});

// Synchronize data from flask full-stack database
async function fetchData() {
  setLoading(true);
  try {
    const res = await fetch("/api/data");
    if (!res.ok) throw new Error("Could not load repository data");
    state = await res.json();
    
    hideError();
    
    // Fallbacks for empty states
    if (!state.profile) {
      state.profile = { peak_energy: "morning", work_hours: 8, user_goal: "Stay focused", technique: "pomodoro" };
    }
    if (!state.tasks) state.tasks = [];
    if (!state.habits) state.habits = [];
    if (!state.dailySchedule) state.dailySchedule = [];
    if (!state.aiTips) state.aiTips = [];

    // Initialize UI controls with profile settings
    document.getElementById("profile-peak").value = state.profile.peak_energy;
    document.getElementById("profile-technique").value = state.profile.technique;
    document.getElementById("profile-hours").value = state.profile.work_hours;
    document.getElementById("profile-goal").value = state.profile.user_goal;

    // Set default active timer focus block if schedule exists
    if (state.dailySchedule.length > 0) {
      const focusBlock = state.dailySchedule.find(b => b.type === "Focus") || state.dailySchedule[0];
      selectFocusBlock(focusBlock.id);
    }

    render();
  } catch (e) {
    showError("Could not synchronize with SQLite / MySQL database. Showing offline sandbox.");
    console.error(e);
  } finally {
    setLoading(false);
  }
}

function setLoading(bool) {
  const spinner = document.getElementById("loading-spinner");
  const layout = document.getElementById("main-layout");
  if (bool) {
    spinner.classList.remove("hidden");
    layout.classList.add("hidden");
  } else {
    spinner.classList.add("hidden");
    layout.classList.remove("hidden");
  }
}

function showError(msg) {
  document.getElementById("error-bar").classList.remove("hidden");
  document.getElementById("error-message").innerText = msg;
}

function hideError() {
  document.getElementById("error-bar").classList.add("hidden");
}

// Live header clock update
function startClock() {
  setInterval(() => {
    const t = new Date();
    document.getElementById("live-time").innerText = t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  }, 1000);
}

// Logger Center Notifications
function addLog(title, msg) {
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  logs.unshift({ title, msg, time: timeStr });
  
  // Update indicator and count
  document.getElementById("notif-badge").classList.remove("hidden");
  
  // Render dropdown
  const listContainer = document.getElementById("notif-list");
  if (logs.length === 0) {
    listContainer.innerHTML = `<div class="p-4 text-center text-xs text-slate-400">No recent logs.</div>`;
  } else {
    listContainer.innerHTML = logs.map(l => `
      <div class="p-3 text-left animate-fadeIn">
        <div class="flex justify-between">
          <span class="text-xs font-semibold text-slate-700">${l.title}</span>
          <span class="text-[9px] text-slate-400">${l.time}</span>
        </div>
        <p class="text-[11px] text-slate-500 mt-0.5 leading-relaxed">${l.msg}</p>
      </div>
    `).join('');
  }

  // Trigger float toast
  triggerToast(title, msg);
}

function clearLogs() {
  logs = [];
  document.getElementById("notif-badge").classList.add("hidden");
  document.getElementById("notif-list").innerHTML = `<div class="p-4 text-center text-xs text-slate-400">No recent logs.</div>`;
}

// Dynamic Toast alert
let toastTimeout = null;
function triggerToast(title, msg) {
  document.getElementById("toast-title").innerText = title;
  document.getElementById("toast-msg").innerText = msg;
  
  const toast = document.getElementById("toast-notif");
  toast.classList.remove("hidden");
  
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    hideToast();
  }, 6000);
}

function hideToast() {
  document.getElementById("toast-notif").classList.add("hidden");
}

// --- Task Controls ---
function toggleAddTaskForm() {
  const form = document.getElementById("task-form");
  form.classList.toggle("hidden");
}

async function handleTaskSubmit(e) {
  e.preventDefault();
  const title = document.getElementById("task-title").value.trim();
  const description = document.getElementById("task-desc").value.trim();
  const category = document.getElementById("task-category").value;
  const due_date = document.getElementById("task-duedate").value;
  const duration = parseInt(document.getElementById("task-duration").value) || 30;
  const priority = document.getElementById("task-priority").value;

  if (!title) return;

  setSyncing(true);
  try {
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, description, category, due_date, duration, priority })
    });
    if (!res.ok) throw new Error();
    
    // Reset Form and Refetch
    document.getElementById("task-form").reset();
    toggleAddTaskForm();
    addLog("Task Added Successfully", `"${title}" has been appended to your queue.`);
    await fetchData();
  } catch (err) {
    showError("Could not save task to Flask server.");
  } finally {
    setSyncing(false);
  }
}

async function toggleTask(id) {
  setSyncing(true);
  try {
    const res = await fetch("/api/tasks/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id })
    });
    if (!res.ok) throw new Error();
    const data = await res.json();
    
    const task = state.tasks.find(t => t.id == id);
    if (task) {
      addLog(data.completed ? "Task Accomplished 🚀" : "Task Re-opened 🎯", `"${task.title}" updated.`);
    }
    await fetchData();
  } catch (err) {
    showError("Could not toggle task on database.");
  } finally {
    setSyncing(false);
  }
}

async function deleteTask(id) {
  setSyncing(true);
  try {
    const task = state.tasks.find(t => t.id == id);
    const res = await fetch("/api/tasks/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id })
    });
    if (!res.ok) throw new Error();
    
    addLog("Task Removed", `"${task ? task.title : 'Task'}" deleted.`);
    await fetchData();
  } catch (err) {
    showError("Could not delete task from DB.");
  } finally {
    setSyncing(false);
  }
}

// --- Habit Controls ---
function toggleAddHabitForm() {
  document.getElementById("habit-form").classList.toggle("hidden");
}

async function handleHabitSubmit(e) {
  e.preventDefault();
  const title = document.getElementById("habit-title").value.trim();
  const frequency = document.getElementById("habit-frequency").value;

  if (!title) return;

  setSyncing(true);
  try {
    const res = await fetch("/api/habits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, frequency })
    });
    if (!res.ok) throw new Error();
    
    document.getElementById("habit-form").reset();
    toggleAddHabitForm();
    addLog("Habit Tracker Activated", `Started tracking "${title}". Keep the streak alive!`);
    await fetchData();
  } catch (err) {
    showError("Failed to persist new habit.");
  } finally {
    setSyncing(false);
  }
}

function getTodayString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function toggleHabit(id, dateStr) {
  setSyncing(true);
  try {
    const res = await fetch("/api/habits/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, date: dateStr })
    });
    if (!res.ok) throw new Error();
    const data = await res.json();
    
    const habit = state.habits.find(h => h.id == id);
    if (habit) {
      addLog(data.completed ? "Habit Achieved! 🌟" : "Habit Checked Off", `"${habit.title}" logged for ${dateStr}. Current streak: ${data.streak} days.`);
    }
    await fetchData();
  } catch (err) {
    showError("Could not toggle habit completion on SQLite/MySQL.");
  } finally {
    setSyncing(false);
  }
}

async function deleteHabit(id) {
  setSyncing(true);
  try {
    const h = state.habits.find(hab => hab.id == id);
    const res = await fetch("/api/habits/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id })
    });
    if (!res.ok) throw new Error();
    
    addLog("Habit Removed", `"${h ? h.title : 'Habit'}" tracking stopped.`);
    await fetchData();
  } catch (err) {
    showError("Could not remove habit from database.");
  } finally {
    setSyncing(false);
  }
}

// --- Profile Parameter Settings ---
function toggleProfileSettings() {
  document.getElementById("profile-settings").classList.toggle("hidden");
}

async function saveProfile() {
  const peak_energy = document.getElementById("profile-peak").value;
  const technique = document.getElementById("profile-technique").value;
  const work_hours = parseInt(document.getElementById("profile-hours").value) || 8;
  const user_goal = document.getElementById("profile-goal").value.trim();

  setSyncing(true);
  try {
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ peak_energy, technique, work_hours, user_goal })
    });
    if (!res.ok) throw new Error();
    
    toggleProfileSettings();
    addLog("Circadian Profile Synced", "Focus optimization parameters have been calculated.");
    await fetchData();
  } catch (err) {
    showError("Failed to update profile settings.");
  } finally {
    setSyncing(false);
  }
}

// --- Gemini AI Prioritizer Action ---
async function triggerAIPrioritization() {
  if (state.tasks.filter(t => !t.completed).length === 0) {
    showError("Please add at least one pending workload task before triggering the AI Planner.");
    return;
  }

  isPrioritizing = true;
  const btn = document.getElementById("ai-btn");
  const btnText = document.getElementById("ai-btn-text");
  const btnIcon = document.getElementById("ai-btn-icon");

  btn.disabled = true;
  btnText.innerText = "Analyzing Workload...";
  btnIcon.classList.add("animate-pulse");
  addLog("AI Planner Engaged", "Evaluating priority matrix, deadlines, and circadian parameters with Gemini free API...");

  try {
    const res = await fetch("/api/ai/prioritize", {
      method: "POST"
    });
    if (!res.ok) {
      const errBody = await res.json();
      throw new Error(errBody.error || "AI mapping crashed");
    }
    
    addLog("Chronology Map Synced", "Tasks prioritized, focus blocks aligned, and coaching recommendations updated successfully!");
    await fetchData();
  } catch (err) {
    showError(err.message || "Failed to call Gemini AI API.");
    addLog("AI Planner Error", "Mapping failed. Ensure a valid Gemini API Key is set in AI Studio secrets.");
  } finally {
    isPrioritizing = false;
    btn.disabled = false;
    btnText.innerText = "AI Prioritize";
    btnIcon.classList.remove("animate-pulse");
  }
}

// --- Interactive Pomodoro Focus Zone Timer ---
function toggleMute() {
  isMuted = !isMuted;
  const muteIcon = document.querySelector("#mute-btn i");
  if (isMuted) {
    muteIcon.setAttribute("data-lucide", "volume-x");
  } else {
    muteIcon.setAttribute("data-lucide", "volume-2");
  }
  lucide.createIcons();
}

function selectFocusBlock(blockId) {
  activeBlockId = blockId;
  const block = state.dailySchedule.find(b => b.id === blockId);
  if (!block) return;

  // Stop current running timer
  if (timerIntervalId) {
    clearInterval(timerIntervalId);
    timerIntervalId = null;
  }
  document.getElementById("play-pause-icon").setAttribute("data-lucide", "play");
  lucide.createIcons();

  // Update Label
  document.getElementById("active-block-label").innerText = block.title;
  document.getElementById("timer-sub").innerText = `${block.type} BLOCK`;

  // Calculate custom duration based on tasks inside or standard
  let customMins = 25;
  if (block.associatedTaskIds && block.associatedTaskIds.length > 0) {
    const associatedTasks = state.tasks.filter(t => block.associatedTaskIds.includes(t.id));
    const aiRec = associatedTasks[0]?.aiPrioritization;
    if (aiRec && aiRec.suggestedFocusInterval) {
      customMins = aiRec.suggestedFocusInterval;
    }
  } else if (block.type === "Break") {
    customMins = 10;
  }

  timerDuration = customMins * 60;
  timeLeft = timerDuration;
  updateTimerUI();

  // Render associated tasks in focus zones checklist
  const listContainer = document.getElementById("associated-tasks-list");
  const box = document.getElementById("associated-tasks-box");
  
  if (block.associatedTaskIds && block.associatedTaskIds.length > 0) {
    box.classList.remove("hidden");
    const blockTasks = state.tasks.filter(t => block.associatedTaskIds.includes(t.id));
    
    listContainer.innerHTML = blockTasks.map(t => `
      <div onclick="toggleTask(${t.id})" class="p-2 bg-slate-50 border border-slate-100 rounded-lg flex items-center justify-between text-left cursor-pointer hover:bg-slate-100/50 transition group">
        <span class="text-xs truncate mr-2 ${t.completed ? 'line-through text-slate-400' : 'text-slate-700 font-medium'}">${t.title}</span>
        <div class="w-4 h-4 rounded-full border flex items-center justify-center transition flex-shrink-0 ${t.completed ? 'bg-emerald-500 border-emerald-500' : 'border-slate-300 group-hover:border-indigo-400'}">
          ${t.completed ? '<i data-lucide="check" class="w-2.5 h-2.5 text-white stroke-[3px]"></i>' : ''}
        </div>
      </div>
    `).join('');
    lucide.createIcons();
  } else {
    box.classList.add("hidden");
  }

  // Highlight selected in Timeline list
  document.querySelectorAll(".timeline-card").forEach(el => {
    el.classList.remove("border-indigo-500", "bg-indigo-50/50", "text-indigo-900", "border-emerald-500", "bg-emerald-50/50", "text-emerald-900", "border-slate-500", "bg-slate-50", "text-slate-900", "border-amber-500", "bg-amber-50", "text-amber-900", "border-purple-500", "bg-purple-50", "text-purple-900");
    el.classList.add("border-transparent");
  });
  
  const card = document.getElementById(`block-card-${blockId}`);
  if (card) {
    card.classList.remove("border-transparent");
    let colorClass = "border-slate-500 bg-slate-50 text-slate-900";
    if (block.type === "Focus") colorClass = "border-indigo-500 bg-indigo-50/50 text-indigo-900";
    if (block.type === "Break") colorClass = "border-emerald-500 bg-emerald-50/50 text-emerald-900";
    if (block.type === "Habit") colorClass = "border-amber-500 bg-amber-50 text-amber-900";
    if (block.type === "Planning") colorClass = "border-purple-500 bg-purple-50 text-purple-900";
    
    card.className = `p-4 rounded-xl border transition flex flex-col md:flex-row md:items-center justify-between gap-3 timeline-card ${colorClass}`;
  }
}

function toggleTimer() {
  if (timerIntervalId) {
    // Pause
    clearInterval(timerIntervalId);
    timerIntervalId = null;
    document.getElementById("play-pause-icon").setAttribute("data-lucide", "play");
  } else {
    // Start
    document.getElementById("play-pause-icon").setAttribute("data-lucide", "pause");
    timerIntervalId = setInterval(() => {
      if (timeLeft <= 1) {
        clearInterval(timerIntervalId);
        timerIntervalId = null;
        document.getElementById("play-pause-icon").setAttribute("data-lucide", "play");
        timeLeft = 0;
        updateTimerUI();
        
        // Notification and alarm
        const block = state.dailySchedule.find(b => b.id === activeBlockId);
        addLog("Focus Session Completed! 🎉", `Excellent job completing your block: "${block ? block.title : 'Session'}". Take a physical circadian break!`);
        
        if (!isMuted) {
          playChime();
        }
        return;
      }
      timeLeft--;
      updateTimerUI();
    }, 1000);
  }
  lucide.createIcons();
}

// Reset focus zone timer
function resetTimer() {
  if (timerIntervalId) {
    clearInterval(timerIntervalId);
    timerIntervalId = null;
  }
  document.getElementById("play-pause-icon").setAttribute("data-lucide", "play");
  lucide.createIcons();
  timeLeft = timerDuration;
  updateTimerUI();
}

function updateTimerUI() {
  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;
  document.getElementById("timer-text").innerText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  
  // Progress Ring Calculation
  const percentage = (timeLeft / timerDuration) * 100;
  const progressRing = document.getElementById("timer-progress-ring");
  // Circumference is 465
  const offset = 465 - (465 * percentage) / 100;
  progressRing.style.strokeDashoffset = offset;
}

// Synth Browser Chime Audio
function playChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.setValueAtTime(880.00, ctx.currentTime + 0.15); // A5
    
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
    
    osc.connect(gain);
    gain.connect(ctx.destination);
    
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch (e) {
    console.warn("Chime blocked by browser audio permissions policy:", e);
  }
}

// Indicator utility helper
function setSyncing(bool) {
  const indicator = document.getElementById("sync-indicator");
  const text = document.getElementById("sync-text");
  if (bool) {
    indicator.className = "w-2 h-2 rounded-full bg-amber-400 animate-pulse";
    text.innerText = "Syncing changes...";
  } else {
    indicator.className = "w-2 h-2 rounded-full bg-emerald-500";
    text.innerText = "All tasks synced";
  }
}

// --- Interactive Expand Details toggle ---
let expandedTaskId = null;
function toggleTaskExpand(taskId) {
  const detailBox = document.getElementById(`task-detail-${taskId}`);
  const icon = document.getElementById(`task-chevron-${taskId}`);
  
  if (expandedTaskId === taskId) {
    detailBox.classList.add("hidden");
    icon.setAttribute("data-lucide", "chevron-down");
    expandedTaskId = null;
  } else {
    // close previous
    if (expandedTaskId) {
      document.getElementById(`task-detail-${expandedTaskId}`).classList.add("hidden");
      const prevIcon = document.getElementById(`task-chevron-${expandedTaskId}`);
      if (prevIcon) prevIcon.setAttribute("data-lucide", "chevron-down");
    }
    detailBox.classList.remove("hidden");
    icon.setAttribute("data-lucide", "chevron-up");
    expandedTaskId = taskId;
  }
  lucide.createIcons();
}

// Dynamic Filter state toggles
function setFilterStatus(status) {
  filterStatus = status;
  
  document.getElementById("btn-status-all").className = "px-2.5 py-1 text-xs font-medium rounded-md transition text-slate-500 hover:text-slate-800";
  document.getElementById("btn-status-pending").className = "px-2.5 py-1 text-xs font-medium rounded-md transition text-slate-500 hover:text-slate-800";
  document.getElementById("btn-status-completed").className = "px-2.5 py-1 text-xs font-medium rounded-md transition text-slate-500 hover:text-slate-800";
  
  if (status === "all") {
    document.getElementById("btn-status-all").className = "px-2.5 py-1 text-xs font-semibold rounded-md transition bg-slate-100 text-slate-800";
  } else if (status === "pending") {
    document.getElementById("btn-status-pending").className = "px-2.5 py-1 text-xs font-semibold rounded-md transition bg-indigo-50 text-indigo-700";
  } else if (status === "completed") {
    document.getElementById("btn-status-completed").className = "px-2.5 py-1 text-xs font-semibold rounded-md transition bg-emerald-50 text-emerald-700";
  }

  render();
}

// --- Main Render Engine ---
function render() {
  // 1. Task List
  const search = document.getElementById("task-search").value.toLowerCase();
  const categoryFilter = document.getElementById("filter-category").value;
  const sortBy = document.getElementById("sort-by").value;

  let filteredTasks = state.tasks.filter(t => {
    const matchesSearch = t.title.toLowerCase().includes(search) || (t.description || "").toLowerCase().includes(search);
    const matchesCategory = categoryFilter === "All" || t.category === categoryFilter;
    const matchesStatus = filterStatus === "all" || 
                          (filterStatus === "pending" && !t.completed) || 
                          (filterStatus === "completed" && t.completed);
    return matchesSearch && matchesCategory && matchesStatus;
  });

  // Sorting Logic
  filteredTasks.sort((a, b) => {
    if (sortBy === "newest") {
      return b.id - a.id;
    } else if (sortBy === "priority") {
      const pMap = { High: 3, Medium: 2, Low: 1 };
      return pMap[b.priority] - pMap[a.priority];
    } else if (sortBy === "aiScore") {
      const scoreA = a.aiPrioritization?.aiPriorityScore || 0;
      const scoreB = b.aiPrioritization?.aiPriorityScore || 0;
      return scoreB - scoreA;
    }
    return 0;
  });

  const tasksContainer = document.getElementById("tasks-list");
  if (filteredTasks.length === 0) {
    tasksContainer.innerHTML = `
      <div class="p-12 text-center text-slate-400">
        <i data-lucide="alert-circle" class="w-8 h-8 mx-auto mb-2 text-slate-300"></i>
        <p class="text-sm">No tasks match current filter states.</p>
      </div>
    `;
  } else {
    tasksContainer.innerHTML = filteredTasks.map(t => {
      const hasAI = !!t.aiPrioritization;
      const pBadgeColor = t.priority === "High" ? "text-red-500 bg-red-50 border-red-200" : 
                         t.priority === "Medium" ? "text-amber-500 bg-amber-50 border-amber-200" : 
                         "text-emerald-500 bg-emerald-50 border-emerald-200";
      
      const aiLabelColor = t.aiPrioritization?.aiPriorityLabel === "Critical" ? "bg-rose-500 text-white" : 
                           t.aiPrioritization?.aiPriorityLabel === "Urgent" ? "bg-orange-500 text-white" : 
                           t.aiPrioritization?.aiPriorityLabel === "Focus" ? "bg-indigo-500 text-white" : 
                           "bg-slate-400 text-white";

      return `
        <div class="transition ${t.completed ? 'bg-slate-50/50' : 'hover:bg-slate-50/30'} ${expandedTaskId === t.id ? 'bg-indigo-50/10' : ''}">
          <div class="p-4 flex items-start gap-3 justify-between">
            <div class="flex items-start gap-3 flex-1 min-w-0">
              <button onclick="toggleTask(${t.id})" class="mt-0.5 text-slate-400 hover:text-indigo-600 transition flex-shrink-0">
                ${t.completed ? 
                  '<i data-lucide="check-circle" class="w-5 h-5 text-emerald-500 fill-emerald-50"></i>' : 
                  '<i data-lucide="circle" class="w-5 h-5"></i>'}
              </button>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-sm font-medium ${t.completed ? 'line-through text-slate-400' : 'text-slate-800'}">${t.title}</span>
                  <span class="text-[10px] font-semibold border px-1.5 py-0.5 rounded-md ${pBadgeColor}">${t.priority}</span>
                  <span class="text-[10px] bg-slate-100 text-slate-600 font-medium px-1.5 py-0.5 rounded-md flex items-center gap-0.5">
                    <i data-lucide="tag" class="w-2.5 h-2.5"></i>${t.category}
                  </span>
                  ${hasAI ? `
                    <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded-md flex items-center gap-0.5 shadow-sm ${aiLabelColor}">
                      <i data-lucide="sparkles" class="w-2.5 h-2.5"></i>${t.aiPrioritization.aiPriorityLabel}
                    </span>
                  ` : ''}
                </div>
                <div class="flex items-center gap-4 text-[11px] text-slate-400 mt-1 flex-wrap">
                  <span class="flex items-center gap-1"><i data-lucide="clock" class="w-3.5 h-3.5"></i>${t.duration}m</span>
                  ${t.due_date ? `<span class="flex items-center gap-1"><i data-lucide="calendar" class="w-3.5 h-3.5"></i>${t.due_date}</span>` : ''}
                  ${hasAI ? `<span class="text-indigo-600 font-semibold flex items-center gap-0.5"><i data-lucide="brain" class="w-3.5 h-3.5"></i>AI Score: ${t.aiPrioritization.aiPriorityScore}%</span>` : ''}
                </div>
              </div>
            </div>
            <div class="flex items-center gap-1">
              <button onclick="toggleTaskExpand(${t.id})" class="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100/50 transition">
                <i data-lucide="${expandedTaskId === t.id ? 'chevron-up' : 'chevron-down'}" id="task-chevron-${t.id}" class="w-4 h-4"></i>
              </button>
              <button onclick="deleteTask(${t.id})" class="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>
          </div>

          <!-- Expanded Box details -->
          <div id="task-detail-${t.id}" class="px-11 pb-4 pt-1 border-t border-slate-50 animate-slideDown ${expandedTaskId === t.id ? '' : 'hidden'}">
            ${t.description ? `
              <div class="mb-3">
                <h4 class="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Notes</h4>
                <p class="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100 whitespace-pre-wrap leading-relaxed">${t.description}</p>
              </div>
            ` : ''}
            ${hasAI ? `
              <div class="bg-indigo-50/40 border border-indigo-100/50 rounded-xl p-3 mt-2 space-y-2">
                <div class="flex items-center justify-between border-b border-indigo-100/30 pb-1.5">
                  <span class="text-[11px] font-semibold text-indigo-700 flex items-center gap-1">
                    <i data-lucide="brain" class="w-3.5 h-3.5 text-indigo-500"></i>AI Coaching Analysis
                  </span>
                  <span class="text-[10px] bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full font-bold">Priority: ${t.aiPrioritization.aiPriorityScore}%</span>
                </div>
                <p class="text-xs text-slate-700 leading-relaxed italic">"${t.aiPrioritization.aiReasoning}"</p>
                <div class="grid grid-cols-2 gap-2 text-[10px] pt-1">
                  <div class="bg-white p-1.5 rounded-lg border border-indigo-100/30">
                    <span class="text-slate-400 block mb-0.5">Optimal Circadian Slot:</span>
                    <span class="font-semibold text-indigo-900">${t.aiPrioritization.optimalTimeBlock}</span>
                  </div>
                  <div class="bg-white p-1.5 rounded-lg border border-indigo-100/30">
                    <span class="text-slate-400 block mb-0.5">Focus Duration:</span>
                    <span class="font-semibold text-indigo-900">${t.aiPrioritization.suggestedFocusInterval} min sessions</span>
                  </div>
                </div>
              </div>
            ` : `
              <div class="text-center p-3 border border-dashed border-slate-200 rounded-xl">
                <p class="text-xs text-slate-400">This task has not been optimized by the AI agent yet.</p>
                <button onclick="triggerAIPrioritization()" class="mt-2 text-[10px] bg-indigo-50 hover:bg-indigo-100 text-indigo-600 font-bold px-2.5 py-1 rounded-md transition inline-flex items-center gap-1">
                  <i data-lucide="sparkles" class="w-3 h-3"></i>Optimize Now
                </button>
              </div>
            `}
          </div>
        </div>
      `;
    }).join('');
  }

  // 2. Timeline Schedule
  const scheduleContainer = document.getElementById("schedule-container");
  if (state.dailySchedule.length === 0) {
    scheduleContainer.innerHTML = `
      <div class="p-12 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">
        <i data-lucide="sparkles" class="w-8 h-8 text-indigo-300 mx-auto mb-2 animate-pulse"></i>
        <p class="text-sm">No structured schedule mapped yet.</p>
        <p class="text-xs mt-1 text-slate-500">Click "AI Prioritize" above to align tasks into circadian energy blocks.</p>
      </div>
    `;
  } else {
    scheduleContainer.innerHTML = state.dailySchedule.map(block => {
      const isActive = block.id === activeBlockId;
      let iconType = "clock";
      let iconColor = "text-slate-500";
      if (block.type === "Focus") { iconType = "activity"; iconColor = "text-indigo-500"; }
      if (block.type === "Break") { iconType = "coffee"; iconColor = "text-emerald-500"; }
      if (block.type === "Habit") { iconType = "sparkles"; iconColor = "text-amber-500"; }
      if (block.type === "Planning") { iconType = "compass"; iconColor = "text-purple-500"; }

      // Highlight border
      let highlightClass = "border-transparent text-slate-700 hover:bg-slate-50";
      if (isActive) {
        if (block.type === "Focus") highlightClass = "border-indigo-500 bg-indigo-50/50 text-indigo-900";
        if (block.type === "Break") highlightClass = "border-emerald-500 bg-emerald-50/50 text-emerald-900";
        if (block.type === "Habit") highlightClass = "border-amber-500 bg-amber-50 text-amber-900";
        if (block.type === "Planning") highlightClass = "border-purple-500 bg-purple-50 text-purple-900";
      }

      const associatedTasksNames = block.associatedTaskIds && block.associatedTaskIds.length > 0 ? 
        "Tasks: " + state.tasks.filter(t => block.associatedTaskIds.includes(t.id)).map(t => t.title).join(", ") : 
        "Rest / Recharge block";

      return `
        <div onclick="selectFocusBlock('${block.id}')" class="pl-8 relative cursor-pointer group select-none transition">
          <div class="absolute left-1.5 top-3.5 w-3.5 h-3.5 rounded-full border-2 bg-white transition -translate-x-1/2 flex items-center justify-center ${isActive ? 'border-indigo-500 scale-125 z-10' : 'border-slate-300'}">
            ${isActive ? '<div class="w-1.5 h-1.5 rounded-full bg-indigo-500"></div>' : ''}
          </div>
          <div id="block-card-${block.id}" class="p-4 rounded-xl border transition flex flex-col md:flex-row md:items-center justify-between gap-3 timeline-card ${highlightClass}">
            <div class="flex items-start gap-3 min-w-0">
              <div class="bg-white p-2 rounded-lg border border-slate-100 flex-shrink-0 flex items-center justify-center shadow-sm">
                <i data-lucide="${iconType}" class="w-4 h-4 ${iconColor}"></i>
              </div>
              <div class="min-w-0">
                <span class="text-xs text-slate-400 font-semibold block uppercase tracking-wider">${block.startTime} - ${block.endTime}</span>
                <h4 class="text-sm font-semibold text-slate-800 truncate">${block.title}</h4>
                <p class="text-xs text-slate-500 mt-0.5 truncate">${associatedTasksNames}</p>
              </div>
            </div>
            <div class="flex items-center gap-2 self-end md:self-center">
              <span class="text-[10px] bg-white border border-slate-100 font-semibold text-slate-500 px-2.5 py-1 rounded-md uppercase">${block.type}</span>
              <i data-lucide="chevron-right" class="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition"></i>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  // 3. Habits Checklist & Grid matrix
  const habitsContainer = document.getElementById("habits-list");
  if (state.habits.length === 0) {
    habitsContainer.innerHTML = `
      <div class="p-10 text-center text-slate-400">
        <i data-lucide="calendar" class="w-8 h-8 mx-auto mb-2 text-slate-300"></i>
        <p class="text-sm">No ongoing habits added yet.</p>
        <button onclick="toggleAddHabitForm()" class="mt-2 text-xs bg-emerald-50 text-emerald-600 font-semibold px-2.5 py-1.5 rounded-lg hover:bg-emerald-100 transition">Set habit triggers</button>
      </div>
    `;
  } else {
    const todayStr = getTodayString();
    
    // Generate last 7 days columns
    const last7Days = [];
    const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const dayNum = d.getDate();
      const dateStr = `${y}-${m}-${String(dayNum).padStart(2, '0')}`;
      last7Days.push({ dateStr, label: weekdays[d.getDay()][0], dayNum });
    }

    habitsContainer.innerHTML = state.habits.map(h => {
      const isCompletedToday = h.history.includes(todayStr);
      
      // Build the 7 day cells
      const cellsHTML = last7Days.map(day => {
        const comp = h.history.includes(day.dateStr);
        const isToday = day.dateStr === todayStr;
        const cellBorder = isToday ? 'border-indigo-400' : 'border-slate-200';
        const dotColor = comp ? 'bg-emerald-500' : 'bg-slate-200';
        const textColor = comp ? 'text-emerald-600' : 'text-slate-700';

        return `
          <button onclick="toggleHabit(${h.id}, '${day.dateStr}')" class="w-8 h-10 rounded-lg flex flex-col items-center justify-center border ${cellBorder} transition relative hover:border-slate-400">
            <span class="text-[8px] font-bold text-slate-400 block uppercase">${day.label}</span>
            <span class="text-[10px] font-bold ${textColor}">${day.dayNum}</span>
            <div class="w-1.5 h-1.5 rounded-full mt-0.5 ${dotColor}"></div>
            ${isToday ? '<div class="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-indigo-500 ring-2 ring-white"></div>' : ''}
          </button>
        `;
      }).join('');

      return `
        <div class="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="flex items-start gap-3 min-w-0">
            <button onclick="toggleHabit(${h.id}, '${todayStr}')" class="mt-0.5 text-slate-300 hover:text-emerald-500 transition flex-shrink-0">
              <i data-lucide="check-circle-2" class="w-5 h-5 transition ${isCompletedToday ? 'text-emerald-500 fill-emerald-50' : ''}"></i>
            </button>
            <div class="min-w-0">
              <span class="text-sm font-medium ${isCompletedToday ? 'text-slate-400 line-through' : 'text-slate-800'}">${h.title}</span>
              <div class="flex items-center gap-3 mt-1 text-[10px] text-slate-400">
                <span class="capitalize">${h.frequency}</span>
                <span class="flex items-center gap-0.5 text-amber-500 font-semibold bg-amber-50 px-1.5 py-0.5 rounded-md border border-amber-100/50">
                  <i data-lucide="flame" class="w-3.5 h-3.5 fill-amber-500 text-amber-500"></i> ${h.streak} day streak
                </span>
              </div>
            </div>
          </div>

          <div class="flex items-center justify-between gap-4">
            <div class="flex items-center gap-1.5">
              ${cellsHTML}
            </div>
            <button onclick="deleteHabit(${h.id})" class="p-1.5 text-slate-300 hover:text-rose-500 rounded-lg hover:bg-slate-100 transition flex-shrink-0">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  // 4. AI Coaching Recommendations & Profile labels
  const tipsContainer = document.getElementById("ai-tips-container");
  const defaultTips = [
    "Plan deep-thinking blocks during your prime morning circadian slot.",
    "Batch low-intensity task reviews (like emails & syncs) into a focused Admin block.",
    "Apply the Pomodoro strategy: 25 minutes of deep focus followed by 5 minutes of mindful reflection."
  ];
  const tipsToRender = state.aiTips.length > 0 ? state.aiTips : defaultTips;
  tipsContainer.innerHTML = tipsToRender.map((tip, idx) => `
    <div class="bg-white/5 border border-white/5 p-3 rounded-xl flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
      <span class="font-extrabold text-indigo-400 select-none">0${idx + 1}.</span>
      <span>${tip}</span>
    </div>
  `).join('');

  document.getElementById("lbl-profile-technique").innerText = state.profile.technique;
  document.getElementById("lbl-profile-hours").innerText = `${state.profile.work_hours} hours`;

  // 5. Cognitive Analytics metrics
  const totalT = state.tasks.length;
  const completedT = state.tasks.filter(t => t.completed).length;
  const taskRate = totalT > 0 ? Math.round((completedT / totalT) * 100) : 0;
  
  document.getElementById("task-rate").innerText = `${taskRate}%`;
  document.getElementById("task-completion-detail").innerText = `${completedT} of ${totalT} finished`;
  document.getElementById("task-rate-bar").style.width = `${taskRate}%`;

  // Momentum calculation
  const todayStr = getTodayString();
  const completedHabitsToday = state.habits.filter(h => h.history.includes(todayStr)).length;
  const habitRate = state.habits.length > 0 ? (completedHabitsToday / state.habits.length) * 100 : 0;
  const streaksSum = state.habits.reduce((sum, h) => sum + h.streak, 0);
  const streakFactor = state.habits.length > 0 ? Math.min((streaksSum / (state.habits.length * 5)) * 100, 100) : 0;
  
  const momentumScore = Math.round((taskRate * 0.4) + (habitRate * 0.3) + (streakFactor * 0.3));
  document.getElementById("momentum-score").innerText = `${momentumScore}%`;
  document.getElementById("momentum-bar").style.width = `${momentumScore}%`;

  // Focus scheduled hours
  const focusBlocksCount = state.dailySchedule.filter(b => b.type === "Focus").length;
  document.getElementById("scheduled-focus-hours").innerText = `${focusBlocksCount * 25}m`;

  // Streaks leaderboard
  const streaksContainer = document.getElementById("streaks-board");
  if (state.habits.length === 0) {
    streaksContainer.innerHTML = `
      <div class="p-4 text-center border border-dashed border-slate-100 rounded-xl">
        <p class="text-[11px] text-slate-400">No habit streaks to display.</p>
      </div>
    `;
  } else {
    streaksContainer.innerHTML = state.habits.map(h => `
      <div class="bg-slate-50/50 p-2.5 rounded-xl border border-slate-100/50 flex items-center justify-between gap-3">
        <span class="text-xs font-medium text-slate-700 truncate">${h.title}</span>
        <span class="text-xs font-bold text-amber-600 flex items-center gap-1 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-100">
          <i data-lucide="flame" class="w-3.5 h-3.5 fill-amber-500 text-amber-500"></i> ${h.streak}d
        </span>
      </div>
    `).join('');
  }

  // Render Lucide icons for any freshly drawn dynamic components
  lucide.createIcons();
}
// ================================
// Change Password Modal Functions
// ================================

function openChangePassword() {
    document.getElementById("changePasswordModal").classList.remove("hidden");
}

function closeChangePassword() {
    document.getElementById("changePasswordModal").classList.add("hidden");

    document.getElementById("currentPassword").value = "";
    document.getElementById("newPassword").value = "";
    document.getElementById("confirmPassword").value = "";
}

async function changePassword() {

    const currentPassword = document.getElementById("currentPassword").value.trim();
    const newPassword = document.getElementById("newPassword").value.trim();
    const confirmPassword = document.getElementById("confirmPassword").value.trim();

    if (!currentPassword || !newPassword || !confirmPassword) {
        triggerToast("Error", "Please fill all fields.");
        return;
    }

    if (newPassword !== confirmPassword) {
        triggerToast("Error", "New password and Confirm password do not match.");
        return;
    }

    if (newPassword.length < 8) {
        triggerToast("Error", "Password must be at least 8 characters.");
        return;
    }

    try {

        const res = await fetch("/api/change-password", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                current_password: currentPassword,
                new_password: newPassword
            })
        });

        const data = await res.json();

        if (data.success) {

            triggerToast("Success", "Password changed successfully.");

            closeChangePassword();

        } else {

            triggerToast("Error", data.error);

        }

    } catch (err) {

        triggerToast("Error", "Server error.");

    }

}
function toggleProfileMenu() {

    document
        .getElementById("profileMenu")
        .classList.toggle("hidden");

}

function closeProfileMenu() {

    document
        .getElementById("profileMenu")
        .classList.add("hidden");

}

window.addEventListener("click", function(e){

    const menu = document.getElementById("profileMenu");

    if(!menu) return;

    if(
        !e.target.closest("#profileMenu") &&
        !e.target.closest("[onclick='toggleProfileMenu()']")
    ){
        menu.classList.add("hidden");
    }

});