// auth.js — Firebase project (g-eden-89cb8) with locked admin & privacy helpers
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
  addDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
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
// Optional webhook (e.g. Formspree / Cloud Function) to email ADMIN_EMAIL on admin login.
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
      error: "Password must be 6–128 chars with uppercase, lowercase, and a number (symbols allowed).",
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

function friendlyAuthError(err, fallback) {
  const code = err?.code || "";
  if (code === "auth/email-already-in-use") {
    return "This email is already registered. Switch to Log in to sign in.";
  }
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Invalid email or password.";
  }
  return err?.message || fallback;
}

export async function signupAccount({ email, username, password, confirmPassword }) {
  const check = validateSignupInput({ email, username, password, confirmPassword });
  if (!check.ok) throw new Error(check.error);

  const cred = await createUserWithEmailAndPassword(auth, check.email, password);
  const adminAccount = isAdminEmail(check.email);
  const finalUsername = adminAccount ? "admin" : check.username;

  try {
    const unameRef = doc(db, "usernames", finalUsername);
    const unameSnap = await getDoc(unameRef);
    const batch = writeBatch(db);
    if (!unameSnap.exists()) {
      batch.set(unameRef, { uid: cred.user.uid, email: check.email, createdAt: serverTimestamp() });
    }
    batch.set(doc(db, "users", cred.user.uid), {
      email: check.email,
      username: finalUsername,
      displayName: finalUsername,
      role: adminAccount ? "admin" : "user",
      blocked: false,
      gender: "unspecified",
      lookingFor: ["love"],
      phone: "",
      phoneVerified: false,
      attributes: [],
      likes: "",
      dislikes: "",
      bio: "",
      dpDataUrl: "",
      media: [],
      privacy: {
        showProfile: true,
        showPhone: false,
        showAttributes: true,
        showBio: true,
        showMedia: true,
      },
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch {
    // Account still exists in Auth; profile will be created on first save
  }

  await signOut(auth);
  return { email: check.email, username: finalUsername };
}

export async function loginUser({ email, password }) {
  const cleanEmail = (email || "").trim().toLowerCase();
  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  } catch (err) {
    throw new Error(friendlyAuthError(err, "Could not log in."));
  }

  const adminAccount = isAdminEmail(cred.user.email);
  let data = {};
  try {
    const userSnap = await getDoc(doc(db, "users", cred.user.uid));
    data = userSnap.exists() ? userSnap.data() : {};
  } catch {
    data = {};
  }

  if (data.blocked === true && !adminAccount) {
    await signOut(auth);
    throw new Error("This account has been blocked by administration.");
  }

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

export async function sendMessageRequestByUsername({ fromUid, fromUsername, targetUsername, note }) {
  const cleanTarget = (targetUsername || "").trim().toLowerCase();
  if (!fromUid) throw new Error("Please log in first.");
  if (!cleanTarget) throw new Error("Enter a username to send a request to.");

  const ref = await addDoc(collection(db, "requests"), {
    fromUid,
    fromUsername: fromUsername || "member",
    toUsername: cleanTarget,
    note: (note || "").trim(),
    status: "pending",
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function saveChatMessage({ threadId, senderUid, senderUsername, targetUsername, text }) {
  const cleanText = (text || "").trim();
  if (!senderUid || !cleanText) return null;
  const docRef = await addDoc(collection(db, "messages"), {
    threadId: threadId || "general",
    senderUid,
    senderUsername: senderUsername || "member",
    targetUsername: (targetUsername || "").trim().toLowerCase(),
    text: cleanText,
    createdAt: serverTimestamp(),
  });
  return { id: docRef.id, text: cleanText };
}

export async function submitReportWithLatestMessages({ reporterUid, reporterUsername, reportedUsername, reason, messages }) {
  const latestFive = (messages || []).slice(-5).map((m, i) => ({
    msgId: m.id || `msg_${i + 1}`,
    sender: m.sender || "user",
    text: m.text || "",
  }));

  const reportRef = await addDoc(collection(db, "reports"), {
    reporterUid,
    reporterUsername: reporterUsername || "user",
    reportedUsername: (reportedUsername || "member_01").trim().toLowerCase(),
    reason: (reason || "Reported for review").trim(),
    forwardedMessages: latestFive,
    status: "open",
    createdAt: serverTimestamp(),
  });
  return { id: reportRef.id, forwardedMessages: latestFive };
}

export async function fetchPublicProfiles() {
  const snap = await getDocs(query(collection(db, "users"), limit(100)));
  return snap.docs.map((d) => {
    const raw = d.data() || {};
    const p = raw.privacy || {};
    // Hard-lock email & password out of public profiles
    return {
      uid: d.id,
      username: raw.username || "member",
      displayName: raw.displayName || raw.username || "member",
      gender: raw.gender || "unspecified",
      lookingFor: Array.isArray(raw.lookingFor) ? raw.lookingFor : [],
      blocked: !!raw.blocked,
      showProfile: p.showProfile !== false,
      phone: p.showPhone === true ? (raw.phone || "") : "",
      attributes: p.showAttributes !== false ? (raw.attributes || []) : [],
      bio: p.showBio !== false ? (raw.bio || "") : "",
      likes: p.showBio !== false ? (raw.likes || "") : "",
      dislikes: p.showBio !== false ? (raw.dislikes || "") : "",
      dpDataUrl: p.showMedia !== false ? (raw.dpDataUrl || "") : "",
      media: p.showMedia !== false ? (raw.media || []) : [],
    };
  });
}

export async function fetchAdminModerationData() {
  const [reportsSnap, msgsSnap, usersSnap] = await Promise.all([
    getDocs(query(collection(db, "reports"), orderBy("createdAt", "desc"), limit(20))),
    getDocs(query(collection(db, "messages"), orderBy("createdAt", "desc"), limit(50))),
    getDocs(query(collection(db, "users"), limit(100))),
  ]);
  return {
    reports: reportsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    messages: msgsSnap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse(),
    users: usersSnap.docs.map((d) => ({ uid: d.id, ...d.data() })),
  };
}

export async function setUserBlockedStatus(targetUid, blocked) {
  if (!targetUid) throw new Error("Missing target account ID.");
  await setDoc(doc(db, "users", targetUid), { blocked: !!blocked, blockedAt: serverTimestamp() }, { merge: true });
}

export async function findUserByUsername(username) {
  const clean = (username || "").trim().toLowerCase();
  if (!clean) return null;
  const q = query(collection(db, "users"), where("username", "==", clean), limit(1));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { uid: d.id, ...d.data() };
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
  const safe = { ...updates };
  delete safe.role;
  delete safe.blocked;
  delete safe.email;
  delete safe.password;
  await setDoc(doc(db, "users", uid), safe, { merge: true });
}
