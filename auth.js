// auth.js — Drop in repo root next to index.html
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,128}$/;
const STORAGE_USERS_KEY = "geden_auth_users_v1";
const STORAGE_SESSION_KEY = "geden_auth_session_v1";
const STORAGE_OTPS_KEY = "geden_auth_otps_v1";

function readJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function validateSignupInput({ email, username, password, confirmPassword }) {
  const cleanEmail = (email || "").trim().toLowerCase();
  const cleanUsername = (username || "").trim();

  if (!cleanEmail || !cleanEmail.includes("@")) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (cleanUsername.length < 3 || cleanUsername.length > 24) {
    return { ok: false, error: "Username must be between 3 and 24 characters." };
  }
  if (!PASSWORD_REGEX.test(password || "")) {
    return {
      ok: false,
      error: "Password must be 6–128 characters and include uppercase, lowercase, and a number (symbols allowed)."
    };
  }
  if (password !== confirmPassword) {
    return { ok: false, error: "Passwords do not match." };
  }
  return { ok: true, email: cleanEmail, username: cleanUsername };
}

// Client-side prototype OTP generator (replace with Cloud Function / Email API for real delivery)
export function requestEmailOtp(email) {
  const cleanEmail = (email || "").trim().toLowerCase();
  const users = readJson(STORAGE_USERS_KEY, {});
  if (users[cleanEmail]) {
    return { ok: false, error: "An account with this email already exists. Only one email per account is allowed." };
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const otps = readJson(STORAGE_OTPS_KEY, {});
  otps[cleanEmail] = { code, expiresAt: Date.now() + 10 * 60 * 1000 };
  writeJson(STORAGE_OTPS_KEY, otps);

  return { ok: true, devOtpCode: code, message: "Verification code prepared for " + cleanEmail };
}

export function completeSignupWithOtp({ email, username, password, confirmPassword, otpCode }) {
  const check = validateSignupInput({ email, username, password, confirmPassword });
  if (!check.ok) return check;

  const users = readJson(STORAGE_USERS_KEY, {});
  if (users[check.email]) {
    return { ok: false, error: "This email is already registered." };
  }

  const otps = readJson(STORAGE_OTPS_KEY, {});
  const record = otps[check.email];
  if (!record || Date.now() > record.expiresAt || record.code !== String(otpCode || "").trim()) {
    return { ok: false, error: "Invalid or expired email OTP code." };
  }

  const newUser = {
    email: check.email,
    username: check.username,
    password, // Prototype only; use Firebase Auth / hashed backend passwords in production
    role: "user",
    phone: "",
    phoneVerified: false,
    bio: "",
    createdAt: new Date().toISOString()
  };

  users[check.email] = newUser;
  delete otps[check.email];
  writeJson(STORAGE_USERS_KEY, users);
  writeJson(STORAGE_OTPS_KEY, otps);

  const session = { email: newUser.email, username: newUser.username, role: "user" };
  writeJson(STORAGE_SESSION_KEY, session);
  return { ok: true, user: session };
}

export function loginUser({ email, password }) {
  const cleanEmail = (email || "").trim().toLowerCase();
  const users = readJson(STORAGE_USERS_KEY, {});
  const account = users[cleanEmail];

  if (!account || account.password !== password) {
    return { ok: false, error: "Invalid email or password." };
  }

  // Keep user login independent from any admin flag so standard users are never blocked
  const session = {
    email: account.email,
    username: account.username,
    role: account.role || "user"
  };
  writeJson(STORAGE_SESSION_KEY, session);
  return { ok: true, user: session };
}

export function getCurrentSession() {
  return readJson(STORAGE_SESSION_KEY, null);
}

export function logoutUser() {
  localStorage.removeItem(STORAGE_SESSION_KEY);
}

export function updateUserProfile({ phone, phoneVerified, bio, dpDataUrl }) {
  const session = getCurrentSession();
  if (!session) return { ok: false, error: "Please log in first." };

  const users = readJson(STORAGE_USERS_KEY, {});
  const account = users[session.email];
  if (!account) return { ok: false, error: "Account not found." };

  if (typeof phone === "string") account.phone = phone.trim();
  if (typeof phoneVerified === "boolean") account.phoneVerified = phoneVerified;
  if (typeof bio === "string") account.bio = bio;
  if (typeof dpDataUrl === "string") account.dpDataUrl = dpDataUrl;

  users[session.email] = account;
  writeJson(STORAGE_USERS_KEY, users);
  return { ok: true, profile: account };
}

// Optional global hook for non-module inline scripts
window.gedenAuth = {
  validateSignupInput,
  requestEmailOtp,
  completeSignupWithOtp,
  loginUser,
  getCurrentSession,
  logoutUser,
  updateUserProfile
};
