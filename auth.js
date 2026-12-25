// auth.js — Connected to real Firebase project (g-eden-89cb8)
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  writeBatch,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyApm3u4PQPp3TEzThkd485yXttpIld7JdU",
  authDomain: "g-eden-89cb8.firebaseapp.com",
  projectId: "g-eden-89cb8",
  storageBucket: "g-eden-89cb8.firebasestorage.app",
  messagingSenderId: "879519350092",
  appId: "1:879519350092:web:7abddc4f1ed7039ec663e9",
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export const ADMIN_EMAIL = "ianmisee@gmail.com";
// Optional: set a Formspree / Cloud Function endpoint to email ADMIN_EMAIL on admin sign-in.
export const ADMIN_ALERT_WEBHOOK_URL = "";

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,128}$/;

export function isAdminEmail(email) {
  return (email || "").trim().toLowerCase() === ADMIN_EMAIL;
}

export function validateSignupInput({ email, username, password, confirmPassword }) {
  const cleanEmail = (email || "").trim().toLowerCase();
  const cleanUsername = (username || "").trim().toLowerCase();

  if (!cleanEmail || !cleanEmail.includes("@")) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
    return { ok: false, error: "Username must be 3–24 letters, numbers, or underscores (_)." };
  }
  if (!PASSWORD_REGEX.test(password || "")) {
    return {
      ok: false,
      error: "Password must be 6–128 characters with uppercase, lowercase, and a number (any symbols allowed)."
    };
  }
  if (password !== confirmPassword) {
    return { ok: false, error: "Passwords do not match." };
  }
  return { ok: true, email: cleanEmail, username: cleanUsername };
}

export async function notifyAdminLogin(userEmail) {
  const cleanEmail = (userEmail || "").trim().toLowerCase();
  if (!isAdminEmail(cleanEmail) || !ADMIN_ALERT_WEBHOOK_URL) return;
  try {
    await fetch(ADMIN_ALERT_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: ADMIN_EMAIL,
        event: "admin_login",
        email: cleanEmail,
        timestamp: new Date().toISOString(),
      }),
    });
  } catch {
    // Non-blocking alert failure
  }
}

// Fast sign-up: creates account, reserves username, signs out so user proceeds straight to Log in.
export async function signupAccount({ email, username, password, confirmPassword }) {
  const check = validateSignupInput({ email, username, password, confirmPassword });
  if (!check.ok) throw new Error(check.error);

  const unameRef = doc(db, "usernames", check.username);
  const unameSnap = await getDoc(unameRef);
  if (unameSnap.exists()) {
    throw new Error("That username is already taken. Please choose another.");
  }

  const cred = await createUserWithEmailAndPassword(auth, check.email, password);
  const adminAccount = isAdminEmail(check.email);

  const batch = writeBatch(db);
  batch.set(unameRef, { uid: cred.user.uid, createdAt: serverTimestamp() });
  batch.set(doc(db, "users", cred.user.uid), {
    email: check.email,
    username: adminAccount ? "admin" : check.username,
    role: adminAccount ? "admin" : "user",
    phone: "",
    phoneVerified: false,
    attributes: [],
    bio: "",
    dpDataUrl: "",
    createdAt: serverTimestamp(),
  });
  await batch.commit();

  // Sign out right after signup so the UI routes the user cleanly to Log in
  await signOut(auth);

  return {
    email: check.email,
    username: adminAccount ? "admin" : check.username,
  };
}

export async function loginUser({ email, password }) {
  const cleanEmail = (email || "").trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  const userSnap = await getDoc(doc(db, "users", cred.user.uid));
  const data = userSnap.exists() ? userSnap.data() : {};
  const adminAccount = isAdminEmail(cred.user.email);

  if (adminAccount) {
    await notifyAdminLogin(cred.user.email);
  }

  return {
    uid: cred.user.uid,
    email: cred.user.email,
    emailVerified: cred.user.emailVerified,
    username: adminAccount ? "admin" : (data.username || cleanEmail.split("@")[0]),
    role: adminAccount ? "admin" : "user",
    data,
  };
}

export async function sendProfileVerificationEmail() {
  if (!auth.currentUser) throw new Error("Please log in first.");
  await sendEmailVerification(auth.currentUser);
}

export async function refreshCurrentUser() {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
}

export async function requestPasswordReset(email) {
  await sendPasswordResetEmail(auth, (email || "").trim().toLowerCase());
}

export function watchAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function logoutUser() {
  await signOut(auth);
}

export async function updateUserProfile(uid, updates) {
  if (!uid) throw new Error("Not signed in.");
  const safeUpdates = { ...updates };
  delete safeUpdates.role;
  await setDoc(doc(db, "users", uid), safeUpdates, { merge: true });
}
