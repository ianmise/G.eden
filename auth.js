// auth.js — Firebase project (g-eden-89cb8)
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
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  onSnapshot,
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

export const ADMIN_EMAILS = [
  "ianmisee@gmail.com",
  // Add a second admin email here, e.g. "co-admin@g-eden.example"
];
export const ADMIN_EMAIL = ADMIN_EMAILS[0];
export const ADMIN_ALERT_WEBHOOK_URL = "";

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,128}$/;

export function isAdminEmail(email) {
  const clean = (email || "").trim().toLowerCase();
  return ADMIN_EMAILS.includes(clean);
}

export function buildThreadId(userA, userB) {
  return [(userA || "").trim().toLowerCase(), (userB || "").trim().toLowerCase()].sort().join("__");
}

export function validateSignupInput({ email, username, password, confirmPassword }) {
  const cleanEmail = (email || "").trim().toLowerCase();
  const cleanUsername = (username || "").trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) return { ok: false, error: "Please enter a valid email address." };
  if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) return { ok: false, error: "Username must be 3–24 letters, numbers, or _." };
  if (!PASSWORD_REGEX.test(password || "")) return { ok: false, error: "Password must be 6–128 chars with upper, lower, and number." };
  if (password !== confirmPassword) return { ok: false, error: "Passwords do not match." };
  return { ok: true, email: cleanEmail, username: cleanUsername };
}

export async function notifyAdminLogin(userEmail) {
  const cleanEmail = (userEmail || "").trim().toLowerCase();
  if (!isAdminEmail(cleanEmail) || !ADMIN_ALERT_WEBHOOK_URL) return;
  try {
    await fetch(ADMIN_ALERT_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: cleanEmail, event: "admin_login", timestamp: new Date().toISOString() }),
    });
  } catch {}
}

function friendlyAuthError(err, fallback) {
  const code = err?.code || "";
  if (code === "auth/email-already-in-use") return "This email is already registered. Switch to Log in.";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") return "Invalid email or password.";
  return err?.message || fallback;
}

export async function recordTrafficEvent(type, uid, email) {
  try {
    await addDoc(collection(db, "trafficLogs"), {
      type, // "signup" | "login"
      uid: uid || "",
      email: (email || "").toLowerCase(),
      hour: new Date().getHours(),
      createdAt: serverTimestamp(),
    });
  } catch {}
}

export async function signupAccount({ email, username, password, confirmPassword }) {
  const check = validateSignupInput({ email, username, password, confirmPassword });
  if (!check.ok) throw new Error(check.error);

  const cred = await createUserWithEmailAndPassword(auth, check.email, password);
  const adminAccount = isAdminEmail(check.email);
  const finalUsername = adminAccount ? `admin_${check.username.slice(0, 12)}` : check.username;

  try {
    const unameRef = doc(db, "usernames", finalUsername);
    const unameSnap = await getDoc(unameRef);
    const batch = writeBatch(db);
    if (!unameSnap.exists()) batch.set(unameRef, { uid: cred.user.uid, email: check.email, createdAt: serverTimestamp() });
    batch.set(doc(db, "users", cred.user.uid), {
      email: check.email,
      username: finalUsername,
      displayName: adminAccount ? "Administrator" : finalUsername,
      role: adminAccount ? "admin" : "user",
      blocked: false,
      gender: "unspecified",
      lookingFor: adminAccount ? [] : ["love"],
      phone: "",
      phoneVerified: false,
      attributes: [],
      likes: "",
      dislikes: "",
      bio: "",
      dpDataUrl: "",
      media: [],
      favorites: [],
      privacy: { showProfile: !adminAccount, showPhone: false, showAttributes: true, showBio: true, showMedia: true },
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    if (!adminAccount) await recordTrafficEvent("signup", cred.user.uid, check.email);
  } catch {}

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
    const snap = await getDoc(doc(db, "users", cred.user.uid));
    data = snap.exists() ? snap.data() : {};
  } catch {}

  if (data.blocked === true && !adminAccount) {
    await signOut(auth);
    throw new Error("This account has been blocked by administration.");
  }

  if (adminAccount) await notifyAdminLogin(cred.user.email);
  else await recordTrafficEvent("login", cred.user.uid, cred.user.email);

  return {
    uid: cred.user.uid,
    email: cred.user.email,
    emailVerified: cred.user.emailVerified,
    username: data.username || cleanEmail.split("@")[0],
    role: adminAccount ? "admin" : "user",
    data,
  };
}

export async function sendMessageRequestByUsername({ fromUid, fromUsername, targetUsername, note }) {
  const cleanFrom = (fromUsername || "member").trim().toLowerCase();
  const cleanTarget = (targetUsername || "").trim().toLowerCase();
  if (!fromUid) throw new Error("Please log in first.");
  if (!cleanTarget) throw new Error("Enter a username.");
  if (cleanFrom === cleanTarget) throw new Error("You cannot request yourself.");
  const threadId = buildThreadId(cleanFrom, cleanTarget);
  const ref = await addDoc(collection(db, "requests"), {
    fromUid, fromUsername: cleanFrom, toUsername: cleanTarget, threadId,
    note: (note || "").trim(), status: "pending", createdAt: serverTimestamp(),
  });
  return { id: ref.id, threadId };
}

export async function adminCreateMatch(userA, userB) {
  const a = (userA || "").trim().toLowerCase();
  const b = (userB || "").trim().toLowerCase();
  if (!a || !b || a === b) throw new Error("Pick two different usernames.");
  const threadId = buildThreadId(a, b);
  const ref = await addDoc(collection(db, "requests"), {
    fromUid: "admin_match", fromUsername: a, toUsername: b, threadId,
    note: "Matched by administrator", status: "accepted", createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function respondToRequest(requestId, status) {
  await updateDoc(doc(db, "requests", requestId), { status, respondedAt: serverTimestamp() });
}

export async function fetchMyRequests(myUsername) {
  const clean = (myUsername || "").trim().toLowerCase();
  if (!clean) return [];
  const [inc, out] = await Promise.all([
    getDocs(query(collection(db, "requests"), where("toUsername", "==", clean), limit(50))),
    getDocs(query(collection(db, "requests"), where("fromUsername", "==", clean), limit(50))),
  ]);
  return [
    ...inc.docs.map((d) => ({ id: d.id, direction: "incoming", ...d.data() })),
    ...out.docs.map((d) => ({ id: d.id, direction: "outgoing", ...d.data() })),
  ];
}

export async function sendThreadMessage({ threadId, senderUid, senderUsername, targetUsername, text = "", audioDataUrl = "", audioDurationSec = 0 }) {
  const cleanText = (text || "").trim();
  const hasAudio = !!audioDataUrl;
  if (!threadId || !senderUid || (!cleanText && !hasAudio)) return null;
  const msgRef = await addDoc(collection(db, "threads", threadId, "messages"), {
    senderUid, senderUsername: (senderUsername || "member").toLowerCase(), targetUsername: (targetUsername || "").toLowerCase(),
    type: hasAudio ? "voice" : "text", text: cleanText, audioDataUrl: hasAudio ? audioDataUrl : "", audioDurationSec: hasAudio ? Number(audioDurationSec || 0) : 0,
    createdAt: serverTimestamp(),
  });
  try {
    await addDoc(collection(db, "messages"), {
      threadId, msgId: msgRef.id, senderUid, senderUsername: (senderUsername || "member").toLowerCase(),
      targetUsername: (targetUsername || "").toLowerCase(), text: hasAudio ? `[Voice note ${audioDurationSec || 0}s]` : cleanText, createdAt: serverTimestamp(),
    });
  } catch {}
  return { id: msgRef.id, text: cleanText, audioDataUrl };
}

export function subscribeToThread(threadId, callback) {
  if (!threadId) return () => {};
  return onSnapshot(query(collection(db, "threads", threadId, "messages"), orderBy("createdAt", "asc"), limit(120)), (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function postConfession({ uid, username, text, isAnonymous, anonLabel }) {
  const clean = (text || "").trim();
  if (!uid) throw new Error("Please log in first.");
  if (!clean) throw new Error("Write a confession first.");
  const ref = await addDoc(collection(db, "confessions"), {
    authorUid: uid, authorUsername: isAnonymous ? "" : (username || "member").toLowerCase(),
    isAnonymous: !!isAnonymous, anonLabel: isAnonymous ? (anonLabel || "Anonymous") : "", text: clean, createdAt: serverTimestamp(),
  });
  return ref.id;
}

export function subscribeConfessions(callback) {
  return onSnapshot(query(collection(db, "confessions"), orderBy("createdAt", "desc"), limit(60)), (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function deleteConfession(id) { await deleteDoc(doc(db, "confessions", id)); }

export async function fetchCalendarEvents(uid) {
  if (!uid) return [];
  const snap = await getDocs(query(collection(db, "users", uid, "calendarEvents"), limit(300)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function saveCalendarEvent(uid, eventObj) {
  const id = eventObj.id || `${eventObj.dateKey}_${Date.now()}`;
  await setDoc(doc(db, "users", uid, "calendarEvents", id), {
    dateKey: eventObj.dateKey, title: (eventObj.title || "").trim(), notes: (eventObj.notes || "").trim(), updatedAt: serverTimestamp(),
  }, { merge: true });
  return id;
}

export async function deleteCalendarEvent(uid, eventId) { await deleteDoc(doc(db, "users", uid, "calendarEvents", eventId)); }
export async function saveUserFavorites(uid, favorites) { await setDoc(doc(db, "users", uid), { favorites: Array.from(new Set(favorites)) }, { merge: true }); }

export async function createCallRoom(callId, payload) { await setDoc(doc(db, "calls", callId), { ...payload, createdAt: serverTimestamp() }, { merge: true }); }
export function subscribeCallRoom(callId, cb) { return onSnapshot(doc(db, "calls", callId), (s) => { if (s.exists()) cb(s.data()); }); }
export async function addCallCandidate(callId, role, c) { await addDoc(collection(db, "calls", callId, `${role}Candidates`), c); }
export function subscribeCallCandidates(callId, role, cb) {
  return onSnapshot(collection(db, "calls", callId, `${role}Candidates`), (snap) => {
    snap.docChanges().forEach((chg) => { if (chg.type === "added") cb(chg.doc.data()); });
  });
}
export async function endCallRoom(callId) { if (callId) try { await updateDoc(doc(db, "calls", callId), { status: "ended", endedAt: serverTimestamp() }); } catch {} }

export async function submitReportWithLatestMessages({ reporterUid, reporterUsername, reportedUsername, threadId, reason, messages }) {
  const latestFive = (messages || []).slice(-5).map((m, i) => ({
    msgId: m.id || `msg_${i + 1}`, sender: m.senderUsername || m.sender || "user",
    text: m.type === "voice" ? `[Voice note ${m.audioDurationSec || 0}s]` : (m.text || ""),
  }));
  const reportRef = await addDoc(collection(db, "reports"), {
    reporterUid, reporterUsername: reporterUsername || "user", reportedUsername: (reportedUsername || "member_01").toLowerCase(),
    threadId: threadId || "", reason: (reason || "Reported for review").trim(), forwardedMessages: latestFive, status: "open", createdAt: serverTimestamp(),
  });
  return { id: reportRef.id, forwardedMessages: latestFive };
}

export async function fetchPublicProfiles() {
  const snap = await getDocs(query(collection(db, "users"), limit(200)));
  return snap.docs.map((d) => {
    const raw = d.data() || {};
    const p = raw.privacy || {};
    return {
      uid: d.id, username: raw.username || "member", displayName: raw.displayName || raw.username || "member",
      gender: raw.gender || "unspecified", lookingFor: Array.isArray(raw.lookingFor) ? raw.lookingFor : [],
      blocked: !!raw.blocked, showProfile: p.showProfile !== false, phone: p.showPhone === true ? (raw.phone || "") : "",
      attributes: p.showAttributes !== false ? (raw.attributes || []) : [], bio: p.showBio !== false ? (raw.bio || "") : "",
      likes: p.showBio !== false ? (raw.likes || "") : "", dislikes: p.showBio !== false ? (raw.dislikes || "") : "",
      dpDataUrl: p.showMedia !== false ? (raw.dpDataUrl || "") : "", media: p.showMedia !== false ? (raw.media || []) : [],
    };
  });
}

export async function fetchAdminModerationData() {
  const [reportsSnap, msgsSnap, usersSnap, reqsSnap, trafficSnap] = await Promise.all([
    getDocs(query(collection(db, "reports"), orderBy("createdAt", "desc"), limit(40))),
    getDocs(query(collection(db, "messages"), orderBy("createdAt", "desc"), limit(60))),
    getDocs(query(collection(db, "users"), limit(500))),
    getDocs(query(collection(db, "requests"), limit(500))),
    getDocs(query(collection(db, "trafficLogs"), limit(500))),
  ]);
  return {
    reports: reportsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    messages: msgsSnap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse(),
    users: usersSnap.docs.map((d) => ({ uid: d.id, ...d.data() })),
    requests: reqsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    trafficLogs: trafficSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
  };
}

export async function setUserBlockedStatus(targetUid, blocked) {
  await setDoc(doc(db, "users", targetUid), { blocked: !!blocked, blockedAt: serverTimestamp() }, { merge: true });
}

export async function resolveReport(reportId, status = "resolved") {
  await updateDoc(doc(db, "reports", reportId), { status, resolvedAt: serverTimestamp() });
}

export async function findUserByUsername(username) {
  const clean = (username || "").trim().toLowerCase();
  if (!clean) return null;
  const snap = await getDocs(query(collection(db, "users"), where("username", "==", clean), limit(1)));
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

export async function requestPasswordReset(email) { await sendPasswordResetEmail(auth, (email || "").trim().toLowerCase()); }
export function watchAuth(callback) { return onAuthStateChanged(auth, callback); }
export async function logoutUser() { await signOut(auth); }
export async function updateUserProfile(uid, updates) {
  const safe = { ...updates };
  delete safe.role; delete safe.blocked; delete safe.email; delete safe.password;
  await setDoc(doc(db, "users", uid), safe, { merge: true });
}
