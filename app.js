
const supabaseClient = window.supabase.createClient(
  window.SUPABASE_URL,
  window.SUPABASE_ANON_KEY
);

const $ = (id) => document.getElementById(id);

let currentUser = null;
let isAdmin = false;
let settings = null;
let timer = null;
let selectedSettingsUserId = null;
let birthdayUsers = [];

let activeMusic = null;
let activeMusicMode = "";
let musicInitialized = false;
let celebrationTimer = null;
let effectTimers = [];
let birthdayMode = false;

const INDIA_TZ = "Asia/Kolkata";

function show(id, yes = true) {
  const el = $(id);
  if (el) el.classList.toggle("hidden", !yes);
}

function safeText(id, value) {
  if ($(id)) $(id).textContent = value || "";
}

function message(text) {
  safeText("userManagementMessage", text);
  safeText("adminMessage", text);
}

function indiaDateFromInput(value) {
  if (!value) return null;
  return new Date(value + ":00+05:30");
}

function indiaParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: INDIA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);

  return Object.fromEntries(parts.map(x => [x.type, x.value]));
}

function inputFromIndiaDate(value) {
  if (!value) return "";

  const d = new Date(value);
  const p = indiaParts(d);

  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

function setVideo(videoId, wrapId, url) {
  const video = $(videoId);
  if (!video) return;

  if (url) {
    video.src = url;
    show(wrapId, true);
  } else {
    video.removeAttribute("src");
    video.load();
    show(wrapId, false);
  }
}

async function getDetailedError(error) {
  let errorMessage = error?.message || "Unknown error";

  if (error?.context) {
    try {
      const details = await error.context.clone().json();
      errorMessage =
        details.error ||
        details.message ||
        JSON.stringify(details);
    } catch (_) {
      try {
        errorMessage = await error.context.clone().text();
      } catch (_) {}
    }
  }

  return errorMessage;
}

/* =========================
   MUSIC SYSTEM
========================= */

function setupMusic() {
  if (musicInitialized) return;

  const controls = $("musicControls");
  if (!controls) return;

  let countdownAudio = $("countdownSong");
  let birthdayAudio = $("birthdaySong");

  if (!countdownAudio) {
    countdownAudio = document.createElement("audio");
    countdownAudio.id = "countdownSong";
    countdownAudio.loop = true;
    countdownAudio.preload = "none";
    document.body.appendChild(countdownAudio);
  }

  if (!birthdayAudio) {
    birthdayAudio = document.createElement("audio");
    birthdayAudio.id = "birthdaySong";
    birthdayAudio.loop = true;
    birthdayAudio.preload = "none";
    document.body.appendChild(birthdayAudio);
  }

  const button = $("musicToggleBtn");

  if (button) {
    button.addEventListener("click", async () => {
      if (!activeMusic) return;

      if (activeMusic.paused) {
        try {
          await activeMusic.play();
          safeText("musicStatus", "♪ Music playing");
          button.textContent = "Pause Music";
        } catch (_) {
          safeText("musicStatus", "Unable to play this audio URL");
        }
      } else {
        activeMusic.pause();
        safeText("musicStatus", "Music paused");
        button.textContent = "Play Music";
      }
    });
  }

  musicInitialized = true;
}

function stopMusic() {
  ["countdownSong", "birthdaySong"].forEach(id => {
    const audio = $(id);
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
  });

  activeMusic = null;
  activeMusicMode = "";
  safeText("musicStatus", "Music stopped");

  if ($("musicToggleBtn")) {
    $("musicToggleBtn").textContent = "Play Music";
  }
}

async function switchMusic(mode, url) {
  setupMusic();

  if (!url) {
    stopMusic();
    return;
  }

  const audioId =
    mode === "birthday" ? "birthdaySong" : "countdownSong";

  const audio = $(audioId);
  if (!audio) return;

  const sameAudio =
    activeMusicMode === mode &&
    audio.src === new URL(url, location.href).href;

  if (sameAudio && !audio.paused) return;

  if (activeMusic && activeMusic !== audio) {
    activeMusic.pause();
  }

  if (!sameAudio) {
    audio.src = url;
    audio.load();
  }

  activeMusic = audio;
  activeMusicMode = mode;

  try {
    await audio.play();
    safeText(
      "musicStatus",
      mode === "birthday" ? "♪ Birthday song" : "♪ Countdown song"
    );

    if ($("musicToggleBtn")) {
      $("musicToggleBtn").textContent = "Pause Music";
    }
  } catch (_) {
    safeText("musicStatus", "Tap Play Music to start");
    if ($("musicToggleBtn")) {
      $("musicToggleBtn").textContent = "Play Music";
    }
  }
}

/* =========================
   BIRTHDAY DATE CALCULATION
========================= */

function getBirthdayDates() {
  if (!settings?.birthday_at) return null;

  const original = new Date(settings.birthday_at);
  if (Number.isNaN(original.getTime())) return null;

  const originalParts = indiaParts(original);
  const now = new Date();
  const nowParts = indiaParts(now);

  const month = Number(originalParts.month);
  const day = Number(originalParts.day);
  const hour = Number(originalParts.hour);
  const minute = Number(originalParts.minute);

  const today = new Date(
    Number(nowParts.year),
    Number(nowParts.month) - 1,
    Number(nowParts.day)
  );

  const birthdayToday = new Date(
    Number(nowParts.year),
    month - 1,
    day
  );

  const birthdayStart = new Date(
    Number(nowParts.year),
    month - 1,
    day,
    0, 0, 0
  );

  const nextBirthdayYear =
    today > birthdayToday ? Number(nowParts.year) + 1 : Number(nowParts.year);

  const nextBirthday = new Date(
    nextBirthdayYear,
    month - 1,
    day,
    hour,
    minute,
    0
  );

  const isBirthday =
    Number(nowParts.month) === month &&
    Number(nowParts.day) === day;

  return {
    isBirthday,
    birthdayStart,
    nextBirthday
  };
}

/* =========================
   CELEBRATION EFFECTS
========================= */

function clearCelebrationEffects() {
  clearInterval(celebrationTimer);
  celebrationTimer = null;

  effectTimers.forEach(clearTimeout);
  effectTimers = [];

  const root = $("birthdayEffects");
  if (root) root.innerHTML = "";
}

function createEffectElement(className, text, duration) {
  const root = $("birthdayEffects");
  if (!root) return;

  const el = document.createElement("div");
  el.className = className;
  el.textContent = text;

  el.style.left = Math.random() * 95 + "%";
  el.style.animationDuration = duration + "s";

  root.appendChild(el);

  const timeout = setTimeout(() => el.remove(), duration * 1000 + 500);
  effectTimers.push(timeout);
}

function launchFirework() {
  const root = $("birthdayEffects");
  if (!root) return;

  const firework = document.createElement("div");
  firework.className = "firework";

  firework.style.left = (10 + Math.random() * 80) + "%";
  firework.style.top = (10 + Math.random() * 60) + "%";

  root.appendChild(firework);

  setTimeout(() => firework.remove(), 1500);
}

function startCelebrationEffects() {
  if (celebrationTimer) return;

  const root = $("birthdayEffects");
  if (!root) return;

  const wishes = [
    "Happy Birthday! 🎂",
    "Stay Blessed! 💖",
    "Keep Smiling! ✨",
    "Lots of Happiness! 🎉",
    "You Are Special! 💜"
  ];

  const balloons = ["🎈", "🎈", "🎈"];
  const confetti = ["🎊", "✨", "💖", "🌸", "🎉"];

  celebrationTimer = setInterval(() => {
    if (!birthdayMode) return;

    createEffectElement(
      "birthday-confetti",
      confetti[Math.floor(Math.random() * confetti.length)],
      5 + Math.random() * 3
    );

    if (Math.random() > 0.45) {
      createEffectElement(
        "birthday-balloon",
        balloons[Math.floor(Math.random() * balloons.length)],
        9 + Math.random() * 4
      );
    }

    if (Math.random() > 0.5) {
      createEffectElement(
        "floating-wish",
        wishes[Math.floor(Math.random() * wishes.length)],
        8 + Math.random() * 3
      );
    }

    launchFirework();
  }, 900);
}

function stopCelebration() {
  birthdayMode = false;
  clearCelebrationEffects();
}

/* =========================
   COUNTDOWN
========================= */

function startCountdown() {
  clearInterval(timer);

  const tick = () => {
    if (!settings?.birthday_at) {
      show("teaserView", false);
      show("surpriseView", false);
      stopCelebration();
      return;
    }

    const dates = getBirthdayDates();

    if (!dates) return;

    if (dates.isBirthday) {
      birthdayMode = true;

      show("teaserView", true);
      show("surpriseView", true);

      safeText("days", "00");
      safeText("hours", "00");
      safeText("minutes", "00");
      safeText("seconds", "00");

      startCelebrationEffects();

      switchMusic(
        "birthday",
        settings.birthday_song_url
      );

      return;
    }

    birthdayMode = false;
    stopCelebration();

    show("teaserView", true);
    show("surpriseView", false);

    const diff = dates.nextBirthday.getTime() - Date.now();

    const d = Math.floor(diff / 86400000);
    const h = Math.floor(diff % 86400000 / 3600000);
    const m = Math.floor(diff % 3600000 / 60000);
    const s = Math.floor(diff % 60000 / 1000);

    safeText("days", String(d).padStart(2, "0"));
    safeText("hours", String(h).padStart(2, "0"));
    safeText("minutes", String(m).padStart(2, "0"));
    safeText("seconds", String(s).padStart(2, "0"));

    switchMusic(
      "countdown",
      settings.countdown_song_url
    );
  };

  tick();
  timer = setInterval(tick, 1000);
}

/* =========================
   RENDER WEBSITE
========================= */

function makeTiles(id, items) {
  const root = $(id);
  if (!root) return;

  root.innerHTML = "";

  (items || []).filter(Boolean).forEach(item => {
    const div = document.createElement("div");
    div.className = "tile";
    div.textContent = item;
    root.appendChild(div);
  });

  show(
    id === "memories" ? "memoriesSection" : "messagesSection",
    (items || []).some(Boolean)
  );
}

function renderSettings() {
  if (!settings) return;

  safeText(
    "teaserTitle",
    settings.teaser_title || "Something Is Cooking..."
  );

  safeText(
    "teaserSubtitle",
    settings.teaser_subtitle || "Something special is on its way."
  );

  safeText(
    "birthdayHeading",
    `Happy Birthday${settings.person_name ? ", " + settings.person_name : ""}! 🎉`
  );

  safeText(
    "birthdaySubheading",
    settings.birthday_subtitle || "Wishing you a day full of happiness."
  );

  safeText("letterText", settings.letter || "");
  show("letterSection", !!settings.letter);

  setVideo("teaserVideo", "teaserVideoWrap", settings.teaser_video_url);
  setVideo("specialVideo", "specialVideoSection", settings.birthday_video_url);

  const gallery = $("gallery");

  if (gallery) {
    gallery.innerHTML = "";

    (settings.photos || []).filter(Boolean).forEach(url => {
      const img = document.createElement("img");
      img.src = url;
      img.alt = "Birthday memory";
      img.loading = "lazy";
      img.onerror = () => img.remove();
      gallery.appendChild(img);
    });
  }

  show("gallerySection", (settings.photos || []).length > 0);

  makeTiles("memories", settings.memories || []);
  makeTiles("messages", settings.messages || []);

  startCountdown();
}

/* =========================
   ADMIN SETTINGS
========================= */

function fillAdmin() {
  if (!settings) return;

  const fields = {
    personName: settings.person_name || "",
    birthdayAt: inputFromIndiaDate(settings.birthday_at),
    teaserTitleInput: settings.teaser_title || "Something Is Cooking...",
    teaserSubtitleInput: settings.teaser_subtitle || "Something special is on its way.",
    birthdaySubInput: settings.birthday_subtitle || "Wishing you a day full of happiness.",
    teaserVideoUrl: settings.teaser_video_url || "",
    birthdayVideoUrl: settings.birthday_video_url || "",
    letterInput: settings.letter || "",
    photosInput: (settings.photos || []).join("\n"),
    memoriesInput: (settings.memories || []).join("\n"),
    messagesInput: (settings.messages || []).join("\n"),
    countdownSongUrl: settings.countdown_song_url || "",
    birthdaySongUrl: settings.birthday_song_url || ""
  };

  Object.entries(fields).forEach(([id, value]) => {
    if ($(id)) $(id).value = value;
  });
}

/* =========================
   LOAD BIRTHDAY USERS
========================= */

async function loadBirthdayUsers() {
  message("Loading birthday users...");

  const { data, error } =
    await supabaseClient.functions.invoke(
      "list-birthday-users",
      { body: {} }
    );

  if (error) {
    message("Could not load users: " + await getDetailedError(error));
    return;
  }

  if (!data?.success) {
    message(data?.error || "Could not load users.");
    return;
  }

  birthdayUsers = data.users || [];

  const select = $("birthdayUserSelect");
  if (!select) return;

  select.innerHTML = "";

  if (birthdayUsers.length === 0) {
    select.add(new Option("No users found", ""));
    message("No birthday users found.");
    return;
  }

  select.add(new Option("Select a birthday user", ""));

  birthdayUsers.forEach(user => {
    const label = user.login_number
      ? `User ${user.login_number}`
      : (user.person_name || "Unnamed");

    select.add(new Option(label, user.user_id));
  });

  message("Users loaded successfully.");
}

/* =========================
   SELECT BIRTHDAY USER
========================= */

async function selectBirthdayUser(userId) {
  if (!userId) {
    selectedSettingsUserId = null;
    settings = null;

    stopMusic();
    stopCelebration();

    show("teaserView", false);
    show("surpriseView", false);

    message("Select a birthday user first.");
    return;
  }

  message("Loading selected user's settings...");

  const { data, error } = await supabaseClient
    .from("site_settings")
    .select("*")
    .eq("user_id", userId)
    .single();

  if (error) {
    message("Settings loading failed: " + error.message);
    return;
  }

  selectedSettingsUserId = userId;
  settings = data;

  renderSettings();
  fillAdmin();

  message("User selected. You can now edit their birthday website.");
}

/* =========================
   LOAD APP
========================= */

async function loadApp(user) {
  currentUser = user;

  const { data: profile, error: profileError } =
    await supabaseClient
      .from("admin_users")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

  if (profileError) throw profileError;

  isAdmin = !!profile;

  show("loginView", false);
  show("appView", true);
  show("footer", true);
  show("musicControls", !isAdmin);

  safeText("roleLabel", isAdmin ? "Developer" : "Visitor");

  show("adminView", isAdmin);

  if (isAdmin) {
    stopMusic();
    stopCelebration();

    show("teaserView", false);
    show("surpriseView", false);

    await loadBirthdayUsers();
  } else {
    const { data, error } = await supabaseClient
      .from("site_settings")
      .select("*")
      .eq("user_id", user.id)
      .single();

    if (error) throw error;

    settings = data;
    selectedSettingsUserId = user.id;

    setupMusic();
    renderSettings();
  }
}

/* =========================
   LOGIN
========================= */

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();

  safeText("loginError", "");

  let login = $("email").value.trim();
  const password = $("password").value;

  if (/^(?:[2-9]|[1-4][0-9]|50)$/.test(login)) {
    login = `birthday-user-${login}@example.com`;
  }

  const { data, error } =
    await supabaseClient.auth.signInWithPassword({
      email: login,
      password
    });

  if (error) {
    safeText(
      "loginError",
      "Login failed. Check the username/email and password."
    );
    return;
  }

  try {
    await loadApp(data.user);
  } catch (err) {
    safeText("loginError", "Setup error: " + err.message);
    await supabaseClient.auth.signOut();
  }
});

/* =========================
   LOGOUT
========================= */

$("logoutBtn").addEventListener("click", async () => {
  clearInterval(timer);
  stopMusic();
  stopCelebration();

  await supabaseClient.auth.signOut();
  location.reload();
});

/* =========================
   CREATE NUMBERED USER
========================= */

$("createUserBtn").addEventListener("click", async () => {
  if (!isAdmin) return;

  const number = Number($("newUserName").value.trim());
  const password = $("newUserPassword").value;

  if (!Number.isInteger(number) || number < 2 || number > 50) {
    message("Enter a user number between 2 and 50.");
    return;
  }

  if (password.length < 8) {
    message("Password must be at least 8 characters.");
    return;
  }

  const button = $("createUserBtn");
  button.disabled = true;

  message("Creating user...");

  try {
    const { data, error } =
      await supabaseClient.functions.invoke(
        "create-birthday-user",
        {
          body: {
            login_number: number,
            password
          }
        }
      );

    if (error) throw error;

    if (!data?.success) {
      throw new Error(data?.error || "User creation failed.");
    }

    $("newUserName").value = "";
    $("newUserPassword").value = "";

    if ($("newUserEmail")) {
      $("newUserEmail").value = "";
    }

    await loadBirthdayUsers();

    if (data.user_id) {
      $("birthdayUserSelect").value = data.user_id;
      await selectBirthdayUser(data.user_id);
    }

    message(`User ${number} created successfully!`);

  } catch (err) {
    message("Creation failed: " + await getDetailedError(err));

  } finally {
    button.disabled = false;
  }
});

/* =========================
   REFRESH AND SELECT USERS
========================= */

$("refreshUsersBtn").addEventListener("click", async () => {
  if (!isAdmin) return;
  await loadBirthdayUsers();
});

$("birthdayUserSelect").addEventListener("change", async e => {
  if (!isAdmin) return;
  await selectBirthdayUser(e.target.value);
});

/* =========================
   SAVE SETTINGS
========================= */

$("settingsForm").addEventListener("submit", async e => {
  e.preventDefault();

  if (!isAdmin || !selectedSettingsUserId) {
    message("Select a birthday user before saving.");
    return;
  }

  const birthdayDate = indiaDateFromInput(
    $("birthdayAt").value
  );

  if (!birthdayDate || Number.isNaN(birthdayDate.getTime())) {
    message("Enter a valid birthday date and time.");
    return;
  }

  const payload = {
    person_name: $("personName").value.trim(),
    birthday_at: birthdayDate.toISOString(),

    teaser_title: $("teaserTitleInput").value.trim(),
    teaser_subtitle: $("teaserSubtitleInput").value.trim(),
    birthday_subtitle: $("birthdaySubInput").value.trim(),

    teaser_video_url: $("teaserVideoUrl").value.trim(),
    birthday_video_url: $("birthdayVideoUrl").value.trim(),

    letter: $("letterInput").value,

    photos: $("photosInput").value
      .split("\n").map(x => x.trim()).filter(Boolean),

    memories: $("memoriesInput").value
      .split("\n").map(x => x.trim()).filter(Boolean),

    messages: $("messagesInput").value
      .split("\n").map(x => x.trim()).filter(Boolean),

    countdown_song_url: $("countdownSongUrl")?.value.trim() || "",
    birthday_song_url: $("birthdaySongUrl")?.value.trim() || ""
  };

  message("Saving website changes...");

  try {
    const { data, error } =
      await supabaseClient.functions.invoke(
        "update-birthday-settings",
        {
          body: {
            user_id: selectedSettingsUserId,
            settings: payload
          }
        }
      );

    if (error) throw error;

    if (!data?.success) {
      throw new Error(data?.error || "Save failed.");
