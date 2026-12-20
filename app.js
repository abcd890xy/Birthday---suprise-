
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

function inputFromIndiaDate(value) {
  if (!value) return "";

  const d = new Date(value);

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(d);

  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));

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

function startCountdown() {
  clearInterval(timer);

  const tick = () => {
    if (!settings?.birthday_at) {
      show("teaserView", false);
      show("surpriseView", false);
      return;
    }

    const target = new Date(settings.birthday_at).getTime();
    const diff = target - Date.now();

    if (diff <= 0) {
      show("teaserView", false);
      show("surpriseView", true);
      clearInterval(timer);
      return;
    }

    show("teaserView", true);
    show("surpriseView", false);

    const d = Math.floor(diff / 86400000);
    const h = Math.floor(diff % 86400000 / 3600000);
    const m = Math.floor(diff % 3600000 / 60000);
    const s = Math.floor(diff % 60000 / 1000);

    safeText("days", String(d).padStart(2, "0"));
    safeText("hours", String(h).padStart(2, "0"));
    safeText("minutes", String(m).padStart(2, "0"));
    safeText("seconds", String(s).padStart(2, "0"));
  };

  tick();
  timer = setInterval(tick, 1000);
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
    settings.birthday_subtitle || "Wishing you a day full of happiness."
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

function fillAdmin() {
  if (!settings) return;

  $("personName").value = settings.person_name || "";

  $("birthdayAt").value =
    inputFromIndiaDate(settings.birthday_at);

  $("teaserTitleInput").value =
    settings.teaser_title || "Something Is Cooking...";

  $("teaserSubtitleInput").value =
    settings.teaser_subtitle || "Something special is on its way.";

  $("birthdaySubInput").value =
    settings.birthday_subtitle || "Wishing you a day full of happiness.";

  $("teaserVideoUrl").value =
    settings.teaser_video_url || "";

  $("birthdayVideoUrl").value =
    settings.birthday_video_url || "";

  $("letterInput").value = settings.letter || "";

  $("photosInput").value =
    (settings.photos || []).join("\n");

  $("memoriesInput").value =
    (settings.memories || []).join("\n");

  $("messagesInput").value =
    (settings.messages || []).join("\n");
}

// LOAD BIRTHDAY USERS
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

// SELECT BIRTHDAY USER
async function selectBirthdayUser(userId) {
  if (!userId) {
    selectedSettingsUserId = null;
    settings = null;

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

// LOAD APP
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

  safeText("roleLabel", isAdmin ? "Developer" : "Visitor");

  show("adminView", isAdmin);

  if (isAdmin) {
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

    renderSettings();
  }
}

// LOGIN
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();

  safeText("loginError", "");

  let login = $("email").value.trim();
  const password = $("password").value;

  // Numbered users use their number instead of email.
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

// LOGOUT
$("logoutBtn").addEventListener("click", async () => {
  clearInterval(timer);
  await supabaseClient.auth.signOut();
  location.reload();
});

// CREATE NUMBERED BIRTHDAY USER
$("createUserBtn").addEventListener("click", async () => {
  if (!isAdmin) return;

  const number = Number($("newUserName").value.trim());
  const password = $("newUserPassword").value;

  if (
    !Number.isInteger(number) ||
    number < 2 ||
    number > 50
  ) {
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

// REFRESH USERS
$("refreshUsersBtn").addEventListener("click", async () => {
  if (!isAdmin) return;
  await loadBirthdayUsers();
});

// SELECT USER
$("birthdayUserSelect").addEventListener("change", async e => {
  if (!isAdmin) return;
  await selectBirthdayUser(e.target.value);
});

// SAVE BIRTHDAY SETTINGS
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
      .split("\n").map(x => x.trim()).filter(Boolean)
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
    }

    settings = { ...settings, ...payload };

    renderSettings();
    fillAdmin();

    message("Website changes saved successfully!");

  } catch (err) {
    message("Save failed: " + await getDetailedError(err));
  }
});

// CHANGE VISITOR PASSWORD
$("changePasswordBtn").addEventListener("click", async () => {
  if (!isAdmin) return;

  const email = $("visitorEmail").value.trim();
  const password = $("newVisitorPassword").value;

  if (!email || password.length < 8) {
    message("Enter visitor email and password of at least 8 characters.");
    return;
  }

  message("Changing visitor password...");

  try {
    const { error } =
      await supabaseClient.functions.invoke(
        "change-visitor-password",
        {
          body: { email, password }
        }
      );

    if (error) throw error;

    $("newVisitorPassword").value = "";
    message("Visitor password changed successfully.");

  } catch (err) {
    message("Password change failed: " + await getDetailedError(err));
  }
});

// INITIAL SESSION CHECK
(async () => {
  if (
    !window.SUPABASE_URL ||
    !window.SUPABASE_ANON_KEY
  ) {
    safeText(
      "loginError",
      "Add your Supabase URL and public key in config.js."
    );
    return;
  }

  const { data: { session }, error } =
    await supabaseClient.auth.getSession();

  if (error) {
    safeText("loginError", "Session error: " + error.message);
    return;
  }

  if (session) {
    try {
      await loadApp(session.user);
    } catch (err) {
      safeText("loginError", "Setup error: " + err.message);
    }
  }
})();
