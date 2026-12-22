console.log("APP JS LOADED SUCCESSFULLY");
/* =========================================
   BIRTHDAY SURPRISE WEBSITE
   COMPLETE UPDATED APP.JS
========================================= */

"use strict";

/* =========================================
   SUPABASE
========================================= */

if (!window.supabase || !window.SUPABASE_URL || !window.SUPABASE_ANON_KEY) {
  throw new Error("Supabase configuration missing. Check config.js.");
}

const supabaseClient = window.supabase.createClient(
  window.SUPABASE_URL,
  window.SUPABASE_ANON_KEY
);

const $ = id => document.getElementById(id);

const INDIA_TZ = "Asia/Kolkata";

let currentUser = null;
let isAdmin = false;
let settings = null;
let timer = null;
let selectedSettingsUserId = null;
let birthdayUsers = [];

let activeMusic = null;
let musicInitialized = false;
let musicManuallyPaused = false;
let musicBlocked = false;

let celebrationTimer = null;
let birthdayMode = false;

/* =========================================
   BASIC HELPERS
========================================= */

function show(id, visible = true) {
  const element = $(id);
  if (element) element.classList.toggle("hidden", !visible);
}

function safeText(id, value) {
  const element = $(id);
  if (element) element.textContent = value ?? "";
}

function message(text) {
  safeText("userManagementMessage", text);
  safeText("adminMessage", text);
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

  return Object.fromEntries(
    parts.map(part => [part.type, part.value])
  );
}

function indiaDateFromInput(value) {
  if (!value) return null;
  return new Date(value + ":00+05:30");
}

function inputFromIndiaDate(value) {
  if (!value) return "";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const p = indiaParts(date);

  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

async function getDetailedError(error) {
  let result = error?.message || "Unknown error";

  if (error?.context) {
    try {
      const details = await error.context.clone().json();
      result =
        details.message ||
        details.error ||
        JSON.stringify(details);
    } catch (_) {}
  }

  return result;
}

function getTurnstileToken() {
  return document.querySelector(
    'input[name="cf-turnstile-response"]'
  )?.value || "";
}

function resetTurnstile() {
  if (window.turnstile) {
    try {
      window.turnstile.reset();
    } catch (_) {}
  }
}

function getLines(id) {
  return ($(id)?.value || "")
    .split("\n")
    .map(item => item.trim())
    .filter(Boolean);
}

/* =========================================
   MUSIC SYSTEM
========================================= */

function setupMusic() {
  if (musicInitialized) return;

  ["countdownSong", "birthdaySong"].forEach(id => {
    if (!$(id)) {
      const audio = document.createElement("audio");
      audio.id = id;
      audio.loop = true;
      audio.preload = "none";
      document.body.appendChild(audio);
    }
  });

  const button = $("musicToggleBtn");

  if (button) {
    button.addEventListener("click", async () => {
      if (!activeMusic) return;

      if (activeMusic.paused) {
        try {
          await activeMusic.play();
          musicManuallyPaused = false;
          musicBlocked = false;

          safeText("musicStatus", "♪ Music playing");
          button.textContent = "Pause Music";
        } catch (_) {
          safeText("musicStatus", "Unable to play this audio URL");
        }
      } else {
        activeMusic.pause();
        musicManuallyPaused = true;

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
      audio.removeAttribute("src");
      audio.load();
    }
  });

  activeMusic = null;
  musicManuallyPaused = false;
  musicBlocked = false;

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

  let parsedUrl;

  try {
    parsedUrl = new URL(url, location.href);

    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      throw new Error("Invalid audio URL");
    }
  } catch (_) {
    safeText("musicStatus", "Invalid music URL");
    return;
  }

  const audioId =
    mode === "birthday" ? "birthdaySong" : "countdownSong";

  const audio = $(audioId);
  if (!audio) return;

  const sameAudio =
    activeMusic === audio &&
    audio.src === parsedUrl.href;

  if (sameAudio) {
    if (musicManuallyPaused || musicBlocked || !audio.paused) {
      return;
    }
  } else {
    if (activeMusic) activeMusic.pause();

    audio.src = parsedUrl.href;
    audio.load();

    activeMusic = audio;
    musicManuallyPaused = false;
    musicBlocked = false;
  }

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
    musicBlocked = true;

    safeText("musicStatus", "Tap Play Music to start");

    if ($("musicToggleBtn")) {
      $("musicToggleBtn").textContent = "Play Music";
    }
  }
}

/* =========================================
   BIRTHDAY DATE CALCULATION
========================================= */

function getBirthdayDates() {
  if (!settings?.birthday_at) return null;

  const original = new Date(settings.birthday_at);

  if (Number.isNaN(original.getTime())) return null;

  const birth = indiaParts(original);
  const now = indiaParts();

  const month = Number(birth.month);
  const day = Number(birth.day);
  const hour = Number(birth.hour);
  const minute = Number(birth.minute);

  const year = Number(now.year);
  const currentMonth = Number(now.month);
  const currentDay = Number(now.day);

  const isBirthday =
    currentMonth === month && currentDay === day;

  let nextYear = year;

  if (
    currentMonth > month ||
    (currentMonth === month && currentDay > day)
  ) {
    nextYear++;
  }

  let targetDay = day;

  if (
    month === 2 &&
    day === 29 &&
    !(
      nextYear % 400 === 0 ||
      (nextYear % 4 === 0 && nextYear % 100 !== 0)
    )
  ) {
    targetDay = 28;
  }

  const nextBirthday = new Date(
    Date.UTC(
      nextYear,
      month - 1,
      targetDay,
      hour,
      minute
    ) - 330 * 60 * 1000
  );

  return {
    isBirthday,
    nextBirthday
  };
}

/* =========================================
   CELEBRATION EFFECTS
========================================= */

function clearCelebrationEffects() {
  clearInterval(celebrationTimer);
  celebrationTimer = null;

  const root = $("birthdayEffects");
  if (root) root.innerHTML = "";
}

function createEffectElement(className, text, duration) {
  const root = $("birthdayEffects");
  if (!root) return;

  const element = document.createElement("div");

  element.className = className;
  element.textContent = text;
  element.style.left = Math.random() * 95 + "%";
  element.style.animationDuration = duration + "s";

  root.appendChild(element);

  setTimeout(
    () => element.remove(),
    duration * 1000 + 500
  );
}

function launchFirework() {
  const root = $("birthdayEffects");
  if (!root) return;

  const element = document.createElement("div");

  element.className = "firework";
  element.style.left = (10 + Math.random() * 80) + "%";
  element.style.top = (10 + Math.random() * 60) + "%";

  root.appendChild(element);

  setTimeout(() => element.remove(), 1500);
}

function startCelebrationEffects() {
  if (celebrationTimer) return;

  const wishes = [
    "Happy Birthday! 🎂",
    "Stay Blessed! 💖",
    "Keep Smiling! ✨",
    "Lots of Happiness! 🎉",
    "You Are Special! 💜"
  ];

  const confetti = ["🎊", "✨", "💖", "🌸", "🎉"];

  celebrationTimer = setInterval(() => {
    if (!birthdayMode) return;

    createEffectElement(
      "birthday-confetti",
      confetti[Math.floor(Math.random() * confetti.length)],
      6
    );

    if (Math.random() > 0.45) {
      createEffectElement("birthday-balloon", "🎈", 10);
    }

    if (Math.random() > 0.5) {
      createEffectElement(
        "floating-wish",
        wishes[Math.floor(Math.random() * wishes.length)],
        9
      );
    }

    launchFirework();
  }, 900);
}

function stopCelebration() {
  birthdayMode = false;
  clearCelebrationEffects();
}

/* =========================================
   COUNTDOWN
========================================= */

function startCountdown() {
  clearInterval(timer);

  if (isAdmin) return;

  const tick = () => {
    if (!settings?.birthday_at) {
      show("teaserView", false);
      show("surpriseView", false);
      stopCelebration();
      stopMusic();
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

      switchMusic("birthday", settings.birthday_song_url);
      return;
    }

    birthdayMode = false;
    stopCelebration();

    show("teaserView", true);
    show("surpriseView", false);

    const diff = Math.max(
      0,
      dates.nextBirthday.getTime() - Date.now()
    );

    const days = Math.floor(diff / 86400000);
    const hours = Math.floor(diff % 86400000 / 3600000);
    const minutes = Math.floor(diff % 3600000 / 60000);
    const seconds = Math.floor(diff % 60000 / 1000);

    safeText("days", String(days).padStart(2, "0"));
    safeText("hours", String(hours).padStart(2, "0"));
    safeText("minutes", String(minutes).padStart(2, "0"));
    safeText("seconds", String(seconds).padStart(2, "0"));

    switchMusic("countdown", settings.countdown_song_url);
  };

  tick();
  timer = setInterval(tick, 1000);
}

/* =========================================
   VIDEO AND CONTENT
========================================= */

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
    settings.birthday_subtitle ||
      "Wishing you a day full of happiness."
  );

  safeText("letterText", settings.letter || "");
  show("letterSection", !!settings.letter);

  setVideo(
    "teaserVideo",
    "teaserVideoWrap",
    settings.teaser_video_url
  );

  setVideo(
    "specialVideo",
    "specialVideoSection",
    settings.birthday_video_url
  );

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

  show(
    "gallerySection",
    (settings.photos || []).length > 0
  );

  makeTiles("memories", settings.memories || []);
  makeTiles("messages", settings.messages || []);

  startCountdown();
}

/* =========================================
   ADMIN SETTINGS
========================================= */

function fillAdmin() {
  if (!settings) return;

  const fields = {
    personName: settings.person_name || "",
    birthdayAt: inputFromIndiaDate(settings.birthday_at),
    teaserTitleInput:
      settings.teaser_title || "Something Is Cooking...",
    teaserSubtitleInput:
      settings.teaser_subtitle || "Something special is on its way.",
    birthdaySubInput:
      settings.birthday_subtitle || "Wishing you a day full of happiness.",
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

/* =========================================
   LOAD BIRTHDAY USERS
========================================= */

async function loadBirthdayUsers() {
  message("Loading birthday users...");

  const { data, error } =
    await supabaseClient.functions.invoke(
      "list-birthday-users",
      { body: {} }
    );

  if (error) {
    message(
      "Could not load users: " + await getDetailedError(error)
    );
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
  select.add(new Option("Select a birthday user", ""));

  birthdayUsers.forEach(user => {
    const label = user.login_number
      ? `User ${user.login_number}`
      : (user.person_name || "Unnamed");

    select.add(new Option(label, user.user_id));
  });

  message("Users loaded successfully.");
}

/* =========================================
   SELECT BIRTHDAY USER
========================================= */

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

  message("User selected. You can now edit their website.");
}

/* =========================================
   LOAD APP
========================================= */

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
  show("adminView", isAdmin);

  safeText("roleLabel", isAdmin ? "Developer" : "Visitor");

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

/* =========================================
   LOGIN WITH TURNSTILE
========================================= */

const loginForm = $("loginForm");

if (loginForm) {
  loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    safeText("loginError", "");

    const button = loginForm.querySelector(
      'button[type="submit"]'
    );

    const originalText =
      button?.textContent || "Unlock Website";

    if (button) {
      button.disabled = true;
      button.textContent = "Verifying...";
    }

    try {
      let login = $("email")?.value.trim() || "";
      const password = $("password")?.value || "";

      if (!login || !password) {
        throw new Error("Enter your login and password.");
      }

      const captchaToken = getTurnstileToken();

      if (!captchaToken) {
        throw new Error("Please complete CAPTCHA verification.");
      }

      if (/^(?:[2-9]|[1-4][0-9]|50)$/.test(login)) {
        login = `birthday-user-${login}@example.com`;
      }

      const { data, error } =
        await supabaseClient.auth.signInWithPassword({
          email: login,
          password,
          options: {
            captchaToken
          }
        });

      if (error) throw error;

      await loadApp(data.user);

    } catch (error) {
      safeText(
        "loginError",
        "Login failed: " + await getDetailedError(error)
      );

      resetTurnstile();

      await supabaseClient.auth.signOut();

    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = originalText;
      }
    }
  });
}

/* =========================================
   LOGOUT
========================================= */

if ($("logoutBtn")) {
  $("logoutBtn").addEventListener("click", async () => {
    clearInterval(timer);
    stopMusic();
    stopCelebration();

    await supabaseClient.auth.signOut();

    location.reload();
  });
}

/* =========================================
   CREATE NUMBERED USER
========================================= */

if ($("createUserBtn")) {
  $("createUserBtn").addEventListener("click", async () => {
    if (!isAdmin) return;

    const number = Number(
      $("newUserName")?.value.trim()
    );

    const password =
      $("newUserPassword")?.value || "";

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
        throw new Error(
          data?.error || "User creation failed."
        );
      }

      if ($("newUserName")) $("newUserName").value = "";
      if ($("newUserPassword")) $("newUserPassword").value = "";

      await loadBirthdayUsers();

      if (data.user_id && $("birthdayUserSelect")) {
        $("birthdayUserSelect").value = data.user_id;
        await selectBirthdayUser(data.user_id);
      }

      message(`User ${number} created successfully!`);

    } catch (error) {
      message(
        "Creation failed: " + await getDetailedError(error)
      );

    } finally {
     if (button) button.disabled = false;
  }
});
}

/* =========================================
   ADMIN USER SELECTION
========================================= */

const birthdayUserSelect = $("birthdayUserSelect");

if (birthdayUserSelect) {
  birthdayUserSelect.addEventListener("change", async () => {
    const userId = birthdayUserSelect.value;

    try {
      await selectBirthdayUser(userId);
    } catch (error) {
      message("User loading failed: " + await getDetailedError(error));
    }
  });
}

/* =========================================
   ADMIN SETTINGS SAVE
========================================= */

const settingsForm = $("settingsForm");

if (settingsForm) {
  settingsForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!isAdmin) {
      message("Admin access required.");
      return;
    }

    if (!selectedSettingsUserId) {
      message("Please select a birthday user first.");
      return;
    }

    const button = settingsForm.querySelector('button[type="submit"]');

    if (button) {
      button.disabled = true;
      button.textContent = "Saving...";
    }

    try {
      const payload = {
        person_name: $("personName")?.value.trim() || "",
        birthday_at: $("birthdayAt")?.value
          ? indiaDateFromInput($("birthdayAt").value).toISOString()
          : null,
        teaser_title: $("teaserTitleInput")?.value || "",
        teaser_subtitle: $("teaserSubtitleInput")?.value || "",
        birthday_subtitle: $("birthdaySubInput")?.value || "",
        teaser_video_url: $("teaserVideoUrl")?.value.trim() || "",
        birthday_video_url: $("birthdayVideoUrl")?.value.trim() || "",
        letter: $("letterInput")?.value || "",
        photos: getLines("photosInput"),
        memories: getLines("memoriesInput"),
        messages: getLines("messagesInput"),
        countdown_song_url: $("countdownSongUrl")?.value.trim() || "",
        birthday_song_url: $("birthdaySongUrl")?.value.trim() || ""
      };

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
        throw new Error(data?.error || "Settings save failed.");
      }

      settings = {
        ...settings,
        ...payload
      };

      fillAdmin();
      message("Website settings saved successfully!");

    } catch (error) {
      message("Save failed: " + await getDetailedError(error));

    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "Save Website Changes";
      }
    }
  });
}
