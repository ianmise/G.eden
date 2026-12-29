// auth.js — Clean Firebase Auth + Firestore helpers for g-eden-89cb8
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
  deleteDoc,
  collection,
  query,
  where,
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

export const ADMIN_EMAIL = "ianmisee@gmail.com";
export const ADMIN_ALERT_WEBHOOK_URL = "";

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,128}$/;

export function isAdminEmail(email) {
  return (email || "").trim().toLowerCase() === ADMIN_EMAIL;
}

export function buildThreadId(u1, u2) {
  return [u1 || "me", u2 || "peer"]
    .map((s) => String(s).trim().toLowerCase())
    .sort()
    .join("__");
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
      error: "Password must be 6–128 characters with uppercase, lowercase, and a number.",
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
    blocked: false,
    suspendedUntil: 0,
    suspensionReason: "",
    adminNote: "",
    online: false,
    phone: "",
    phoneVerified: false,
    attributes: [],
    lookingFor: ["love"],
    bio: "",
    dpDataUrl: "",
    media: [],
    favorites: [],
    blockedUsers: [],
    privacy: {
      showProfile: true,
      showAttributes: true,
      showBio: true,
      showMedia: true,
      showPhone: false,
    },
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  await signOut(auth);

  return {
    email: check.email,
    username: adminAccount ? "admin" : check.username,
  };
}

export async function loginUser({ email, password }) {
  const cleanEmail = (email || "").trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  const userRef = doc(db, "users", cred.user.uid);
  const snap = await getDoc(userRef);
  const data = snap.exists() ? snap.data() : {};
  const adminAccount = isAdminEmail(cred.user.email);

  if (!adminAccount) {
    if (data.blocked) {
      await signOut(auth);
      throw new Error("Your account has been blocked from accessing g.eden.");
    }
    const until = Number(data.suspendedUntil || 0);
    if (until > Date.now()) {
      await signOut(auth);
      const minsLeft = Math.ceil((until - Date.now()) / 60000);
      throw new Error(
        `Account suspended (${minsLeft} min remaining). Reason: ${data.suspensionReason || "Policy review"}`
      );
    }
  }

  await setDoc(userRef, { online: true, lastSeenAt: serverTimestamp() }, { merge: true });
  if (adminAccount) await notifyAdminLogin(cred.user.email);

  return {
    uid: cred.user.uid,
    email: cred.user.email,
    emailVerified: cred.user.emailVerified,
    username: adminAccount ? "admin" : (data.username || cleanEmail.split("@")[0]),
    role: adminAccount ? "admin" : "user",
    data,
  };
}

export const sendProfileVerificationEmail = async () => {
  if (!auth.currentUser) throw new Error("Please log in first.");
  await sendEmailVerification(auth.currentUser);
};

export const refreshCurrentUser = async () => {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
};

export const requestPasswordReset = (email) =>
  sendPasswordResetEmail(auth, (email || "").trim().toLowerCase());

export const watchAuth = (cb) => onAuthStateChanged(auth, cb);

export async function logoutUser() {
  const uid = auth.currentUser?.uid;
  if (uid) {
    try {
      await setDoc(doc(db, "users", uid), { online: false, lastSeenAt: serverTimestamp() }, { merge: true });
    } catch {}
  }
  await signOut(auth);
}

export async function updateUserProfile(uid, updates) {
  if (!uid) throw new Error("Not signed in.");
  const safe = { ...updates };
  delete safe.role;
  delete safe.blocked;
  delete safe.suspendedUntil;
  delete safe.suspensionReason;
  await setDoc(doc(db, "users", uid), safe, { merge: true });
}

export const saveUserFavorites = (uid, favorites) =>
  setDoc(doc(db, "users", uid), { favorites }, { merge: true });

export const saveUserBlockedPeers = (uid, blockedUsers) =>
  setDoc(doc(db, "users", uid), { blockedUsers }, { merge: true });

export async function fetchPublicProfiles() {
  const snap = await getDocs(collection(db, "users"));
  return snap.docs
    .map((d) => ({ uid: d.id, ...d.data() }))
    .filter((u) => u.role !== "admin" && u.privacy?.showProfile !== false && !u.blocked);
}

export async function sendMessageRequestByUsername({ fromUid, fromUsername, targetUsername }) {
  const fromU = (fromUsername || "").trim().toLowerCase();
  const toU = (targetUsername || "").trim().toLowerCase();
  const threadId = buildThreadId(fromU, toU);
  const id = `${fromU}__${toU}`;
  await setDoc(
    doc(db, "requests", id),
    {
      fromUid,
      fromUsername: fromU,
      toUsername: toU,
      threadId,
      status: "pending",
      createdAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return { id, threadId };
}

export async function respondToRequest(reqId, status, pairMeta = {}) {
  await setDoc(doc(db, "requests", reqId), { status, updatedAt: serverTimestamp() }, { merge: true });
  if (status === "accepted" && pairMeta.threadId) {
    await setDoc(
      doc(db, "matches", pairMeta.threadId),
      {
        pairId: pairMeta.threadId,
        participants: [pairMeta.userA, pairMeta.userB].filter(Boolean),
        status: "confirmed",
        chatEnabled: true,
        requiresConsent: false,
        mode: pairMeta.mode || "friend_accept",
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    for (const u of [pairMeta.userA, pairMeta.userB].filter(Boolean)) {
      await addDoc(collection(db, "notifications"), {
        recipientUsername: String(u).toLowerCase(),
        pairId: pairMeta.threadId,
        type: "request_accepted",
        message: "Request accepted — you are now friends.",
        read: false,
        createdAt: serverTimestamp(),
      });
    }
  }
}

export async function fetchMyRequests(username) {
  const me = (username || "").trim().toLowerCase();
  const [inSnap, outSnap] = await Promise.all([
    getDocs(query(collection(db, "requests"), where("toUsername", "==", me))),
    getDocs(query(collection(db, "requests"), where("fromUsername", "==", me))),
  ]);
  const map = new Map();
  inSnap.docs.forEach((d) => map.set(d.id, { id: d.id, direction: "incoming", ...d.data() }));
  outSnap.docs.forEach((d) => map.set(d.id, { id: d.id, direction: "outgoing", ...d.data() }));
  return Array.from(map.values());
}

export async function fetchMyMatches(username) {
  const me = (username || "").trim().toLowerCase();
  const snap = await getDocs(collection(db, "matches"));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((m) => Array.isArray(m.participants) && m.participants.map((x) => String(x).toLowerCase()).includes(me));
}

export async function sendThreadMessage({
  threadId,
  senderUid,
  senderUsername,
  targetUsername,
  text = "",
  audioDataUrl = "",
  audioDurationSec = 0,
  replyTo = null,
  forwardedFrom = "",
}) {
  await addDoc(collection(db, "chats", threadId, "msgs"), {
    type: audioDataUrl ? "voice" : "text",
    from: senderUid,
    senderUid,
    senderUsername: (senderUsername || "").toLowerCase(),
    targetUsername: (targetUsername || "").toLowerCase(),
    text,
    audioDataUrl,
    audioDurationSec,
    replyTo,
    forwardedFrom,
    createdAt: serverTimestamp(),
  });
}

export function subscribeToThread(threadId, cb) {
  return onSnapshot(collection(db, "chats", threadId, "msgs"), (snap) => {
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    items.sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
    cb(items);
  });
}

export async function submitReportWithLatestMessages({
  reporterUid,
  reporterUsername,
  reportedUsername,
  threadId,
  reason,
  messages = [],
}) {
  const forwarded = messages.slice(-5).map((m) => ({
    msgId: m.id,
    text: m.text || `[${m.type || "media"}]`,
  }));
  const ref = await addDoc(collection(db, "reports"), {
    by: reporterUid,
    reporterUsername: (reporterUsername || "").toLowerCase(),
    reportedUsername: (reportedUsername || "").toLowerCase(),
    threadId,
    reason,
    forwardedMessages: forwarded,
    status: "open",
    createdAt: serverTimestamp(),
  });
  return { id: ref.id, forwardedMessages: forwarded };
}

export async function postConfession({ uid, username, text, isAnonymous, anonLabel }) {
  const ref = await addDoc(collection(db, "confessions"), {
    authorUid: uid,
    authorUsername: username,
    text,
    isAnonymous,
    anonLabel,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export function subscribeConfessions(cb) {
  return onSnapshot(collection(db, "confessions"), (snap) => {
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    items.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    cb(items);
  });
}

export const deleteConfession = (id) => deleteDoc(doc(db, "confessions", id));

export async function fetchCalendarEvents(uid) {
  const snap = await getDocs(collection(db, "users", uid, "calendarEvents"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export const saveCalendarEvent = (uid, ev) =>
  setDoc(doc(db, "users", uid, "calendarEvents", ev.id), ev, { merge: true });

export const deleteCalendarEvent = (uid, id) =>
  deleteDoc(doc(db, "users", uid, "calendarEvents", id));

export async function adminCreateMatch(userA, userB, mode = "admin") {
  const a = (userA || "").trim().toLowerCase();
  const b = (userB || "").trim().toLowerCase();
  if (!a || !b || a === b) throw new Error("Enter two distinct usernames.");
  const pairId = buildThreadId(a, b);
  const batch = writeBatch(db);
  batch.set(
    doc(db, "matches", pairId),
    {
      pairId,
      participants: [a, b],
      status: "confirmed",
      chatEnabled: true,
      requiresConsent: false,
      mode,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  for (const u of [a, b]) {
    const nRef = doc(collection(db, "notifications"));
    batch.set(nRef, {
      recipientUsername: u,
      pairId,
      type: "pair_confirmed",
      message: "You have been paired! You can start chatting right away.",
      read: false,
      createdAt: serverTimestamp(),
    });
  }
  await batch.commit();
  return pairId;
}

export async function fetchAdminModerationData() {
  const [usersSnap, reportsSnap, reqsSnap, trafficSnap, matchesSnap] = await Promise.all([
    getDocs(collection(db, "users")),
    getDocs(collection(db, "reports")),
    getDocs(collection(db, "requests")),
    getDocs(collection(db, "trafficLogs")),
    getDocs(collection(db, "matches")),
  ]);
  return {
    users: usersSnap.docs.map((d) => ({ uid: d.id, ...d.data() })),
    reports: reportsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    requests: reqsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    trafficLogs: trafficSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    matches: matchesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
  };
}

export const setUserBlockedStatus = (uid, blocked) =>
  setDoc(doc(db, "users", uid), { blocked }, { merge: true });

export const setUserSuspension = (uid, { suspendedUntil, suspensionReason }) =>
  setDoc(doc(db, "users", uid), { suspendedUntil, suspensionReason }, { merge: true });

export const setUserAdminNote = (uid, adminNote) =>
  setDoc(doc(db, "users", uid), { adminNote }, { merge: true });

export const resolveReport = (id, status = "resolved") =>
  setDoc(doc(db, "reports", id), { status }, { merge: true });

export const createCallRoom = (callId, data) =>
  setDoc(doc(db, "callRooms", callId), { ...data, updatedAt: serverTimestamp() }, { merge: true });

export const subscribeCallRoom = (callId, cb) =>
  onSnapshot(doc(db, "callRooms", callId), (snap) => cb(snap.exists() ? snap.data() : null));

export const addCallCandidate = (callId, role, candidate) =>
  addDoc(collection(db, "callRooms", callId, `${role}Candidates`), candidate);

export const subscribeCallCandidates = (callId, role, cb) =>
  onSnapshot(collection(db, "callRooms", callId, `${role}Candidates`), (snap) => {
    snap.docChanges().forEach((ch) => {
      if (ch.type === "added") cb(ch.doc.data());
    });
  });

export const endCallRoom = (callId) =>
  setDoc(doc(db, "callRooms", callId), { status: "ended", updatedAt: serverTimestamp() }, { merge: true });
