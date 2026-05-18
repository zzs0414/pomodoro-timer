// --- Constants ---
const STATE_IDLE = 'idle';
const STATE_WORKING = 'working';
const STATE_SHORT_BREAK = 'short_break';
const STATE_LONG_BREAK = 'long_break';

const STATE_LABELS = {
  [STATE_IDLE]: '就绪',
  [STATE_WORKING]: '专注中',
  [STATE_SHORT_BREAK]: '短休息',
  [STATE_LONG_BREAK]: '长休息'
};

// --- Default Settings ---
const DEFAULT_SETTINGS = {
  workDuration: 25,
  shortBreakDuration: 5,
  longBreakDuration: 15,
  longBreakInterval: 4,
  soundEnabled: true
};

// --- State ---
let settings = { ...DEFAULT_SETTINGS };
let currentState = STATE_IDLE;
let timerInterval = null;
let remainingSeconds = 0;
let totalSeconds = 0;
let completedSessions = 0;
let isRunning = false;

// --- DOM Elements ---
const timerText = document.getElementById('timerText');
const statusLabel = document.getElementById('statusLabel');
const sessionCount = document.getElementById('sessionCount');
const startPauseBtn = document.getElementById('startPauseBtn');
const resetBtn = document.getElementById('resetBtn');
const skipBtn = document.getElementById('skipBtn');
const settingsBtn = document.getElementById('settingsBtn');
const settingsOverlay = document.getElementById('settingsOverlay');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const closeSettingsBtn = document.getElementById('closeSettingsBtn');
const progressCircle = document.getElementById('progressCircle');

// Settings inputs
const workDurationInput = document.getElementById('workDuration');
const shortBreakDurationInput = document.getElementById('shortBreakDuration');
const longBreakDurationInput = document.getElementById('longBreakDuration');
const longBreakIntervalInput = document.getElementById('longBreakInterval');
const soundEnabledInput = document.getElementById('soundEnabled');

// Stats
const todayCountEl = document.getElementById('todayCount');
const weekCountEl = document.getElementById('weekCount');
const totalCountEl = document.getElementById('totalCount');

// --- Audio ---
let audioCtx = null;

function playBeep() {
  if (!settings.soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    oscillator.frequency.value = 880;
    oscillator.type = 'sine';
    gainNode.gain.setValueAtTime(0.3, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.4);
    oscillator.start(audioCtx.currentTime);
    oscillator.stop(audioCtx.currentTime + 0.4);
  } catch (e) {
    // Audio not available
  }
}

function playNotificationSound() {
  if (!settings.soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const now = audioCtx.currentTime;
    // Play three beeps
    [0, 0.2, 0.4].forEach((delay, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.frequency.value = i === 2 ? 1200 : 800;
      osc.type = 'sine';
      gain.gain.setValueAtTime(0.3, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.3);
      osc.start(now + delay);
      osc.stop(now + delay + 0.3);
    });
  } catch (e) {
    // Audio not available
  }
}

// --- Settings ---
function loadSettings() {
  try {
    const saved = localStorage.getItem('pomodoro-settings');
    if (saved) {
      settings = { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    }
  } catch (e) {
    settings = { ...DEFAULT_SETTINGS };
  }
  applySettingsToInputs();
}

function saveSettings() {
  settings.workDuration = Math.max(1, Math.min(120, parseInt(workDurationInput.value) || 25));
  settings.shortBreakDuration = Math.max(1, Math.min(60, parseInt(shortBreakDurationInput.value) || 5));
  settings.longBreakDuration = Math.max(1, Math.min(120, parseInt(longBreakDurationInput.value) || 15));
  settings.longBreakInterval = Math.max(1, Math.min(10, parseInt(longBreakIntervalInput.value) || 4));
  settings.soundEnabled = soundEnabledInput.checked;

  localStorage.setItem('pomodoro-settings', JSON.stringify(settings));
  applySettingsToInputs();

  if (currentState === STATE_IDLE) {
    resetTimer();
  }
}

function applySettingsToInputs() {
  workDurationInput.value = settings.workDuration;
  shortBreakDurationInput.value = settings.shortBreakDuration;
  longBreakDurationInput.value = settings.longBreakDuration;
  longBreakIntervalInput.value = settings.longBreakInterval;
  soundEnabledInput.checked = settings.soundEnabled;
}

// --- Stats ---
function getTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function loadStats() {
  try {
    const saved = localStorage.getItem('pomodoro-stats');
    return saved ? JSON.parse(saved) : {};
  } catch (e) {
    return {};
  }
}

function recordPomodoro() {
  const stats = loadStats();
  const today = getTodayKey();
  stats[today] = (stats[today] || 0) + 1;
  localStorage.setItem('pomodoro-stats', JSON.stringify(stats));
  updateStatsDisplay();
}

function updateStatsDisplay() {
  const stats = loadStats();
  const today = getTodayKey();
  const todayCount = stats[today] || 0;

  // Calculate this week's count
  const now = new Date();
  const dayOfWeek = now.getDay();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((dayOfWeek + 6) % 7));

  let weekCount = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    weekCount += stats[key] || 0;
  }

  let totalCount = 0;
  for (const key in stats) {
    totalCount += stats[key];
  }

  todayCountEl.textContent = todayCount;
  weekCountEl.textContent = weekCount;
  totalCountEl.textContent = totalCount;
}

// --- Timer Logic ---
function resetTimer() {
  stopTimer();
  isRunning = false;
  currentState = STATE_IDLE;
  remainingSeconds = settings.workDuration * 60;
  totalSeconds = remainingSeconds;
  completedSessions = 0;
  updateDisplay();
  updateProgressRing();
  updateStatusLabel();
  updateSessionInfo();
  updateButtonState();
}

function startTimer() {
  if (isRunning) return;
  if (currentState === STATE_IDLE) {
    startWorkSession();
  }
  isRunning = true;
  updateButtonState();

  timerInterval = setInterval(() => {
    remainingSeconds--;
    updateDisplay();
    updateProgressRing();

    if (remainingSeconds <= 0) {
      timerComplete();
    }
  }, 1000);
}

function pauseTimer() {
  isRunning = false;
  stopTimer();
  updateButtonState();
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function startWorkSession() {
  currentState = STATE_WORKING;
  remainingSeconds = settings.workDuration * 60;
  totalSeconds = remainingSeconds;
  updateStatusLabel();
  updateSessionInfo();
  updateProgressRingColor();
}

function startBreakSession() {
  completedSessions++;
  if (completedSessions % settings.longBreakInterval === 0) {
    currentState = STATE_LONG_BREAK;
    remainingSeconds = settings.longBreakDuration * 60;
  } else {
    currentState = STATE_SHORT_BREAK;
    remainingSeconds = settings.shortBreakDuration * 60;
  }
  totalSeconds = remainingSeconds;
  updateStatusLabel();
  updateSessionInfo();
  updateProgressRingColor();
}

function timerComplete() {
  stopTimer();
  isRunning = false;

  if (currentState === STATE_WORKING) {
    recordPomodoro();
    playNotificationSound();
    if (window.electronAPI) {
      window.electronAPI.showNotification('番茄钟', '工作时间结束！该休息了~');
    }
    startBreakSession();
  } else {
    playNotificationSound();
    if (window.electronAPI) {
      window.electronAPI.showNotification('番茄钟', '休息时间结束！开始下一个番茄吧~');
    }
    startWorkSession();
  }

  isRunning = false;
  updateButtonState();
  updateDisplay();
  updateProgressRing();
  updateSessionInfo();
}

function skipSession() {
  stopTimer();
  isRunning = false;

  if (currentState === STATE_WORKING) {
    // Also count skipped work sessions
    recordPomodoro();
  }

  if (currentState === STATE_WORKING) {
    startBreakSession();
  } else {
    startWorkSession();
  }

  updateDisplay();
  updateProgressRing();
  updateButtonState();
  updateSessionInfo();
}

function updateDisplay() {
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  timerText.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function updateProgressRing() {
  const circumference = 2 * Math.PI * 88; // ~552.92
  const progress = 1 - (remainingSeconds / totalSeconds);
  const offset = circumference * (1 - progress);
  progressCircle.style.strokeDasharray = circumference;
  progressCircle.style.strokeDashoffset = offset;
}

function updateProgressRingColor() {
  if (currentState === STATE_WORKING) {
    progressCircle.classList.remove('break');
  } else {
    progressCircle.classList.add('break');
  }
}

function updateStatusLabel() {
  statusLabel.textContent = STATE_LABELS[currentState];
}

function updateSessionInfo() {
  if (currentState === STATE_WORKING || currentState === STATE_IDLE) {
    sessionCount.textContent = `第 ${completedSessions + 1} 个番茄`;
  } else if (currentState === STATE_SHORT_BREAK) {
    sessionCount.textContent = `已完成 ${completedSessions} 个番茄 · 短休息`;
  } else if (currentState === STATE_LONG_BREAK) {
    sessionCount.textContent = `已完成 ${completedSessions} 个番茄 · 长休息`;
  }
}

function updateButtonState() {
  if (isRunning) {
    startPauseBtn.textContent = '⏸';
    startPauseBtn.classList.add('paused');
  } else {
    startPauseBtn.textContent = '▶';
    startPauseBtn.classList.remove('paused');
  }
}

// --- Event Handlers ---
startPauseBtn.addEventListener('click', () => {
  if (isRunning) {
    pauseTimer();
  } else {
    startTimer();
  }
  playBeep();
});

resetBtn.addEventListener('click', () => {
  resetTimer();
  playBeep();
});

skipBtn.addEventListener('click', () => {
  if (currentState !== STATE_IDLE) {
    skipSession();
  }
  playBeep();
});

// Settings
settingsBtn.addEventListener('click', () => {
  applySettingsToInputs();
  settingsOverlay.classList.remove('hidden');
});

closeSettingsBtn.addEventListener('click', () => {
  settingsOverlay.classList.add('hidden');
});

settingsOverlay.addEventListener('click', (e) => {
  if (e.target === settingsOverlay) {
    settingsOverlay.classList.add('hidden');
  }
});

saveSettingsBtn.addEventListener('click', () => {
  saveSettings();
  settingsOverlay.classList.add('hidden');
  if (currentState === STATE_IDLE) {
    resetTimer();
  }
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.target.closest('input')) {
    e.preventDefault();
    startPauseBtn.click();
  } else if (e.code === 'KeyR' && !e.target.closest('input')) {
    resetBtn.click();
  } else if (e.code === 'KeyS' && !e.target.closest('input')) {
    skipBtn.click();
  }
});

// --- Init ---
loadSettings();
resetTimer();
updateStatsDisplay();
