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

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,128}$/;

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

// REAL SIGN-UP: Creates Firebase account, reserves username, sends REAL verification email
export async function signupWithEmailVerification({ email, username, password, confirmPassword }) {
  const check = validateSignupInput({ email, username, password, confirmPassword });
  if (!check.ok) throw new Error(check.error);

  // Check if username is already taken
  const unameRef = doc(db, "usernames", check.username);
  const unameSnap = await getDoc(unameRef);
  if (unameSnap.exists()) {
    throw new Error("That username is already taken. Please choose another.");
  }

  // Create real Firebase Auth user (enforces one email per account automatically)
  const cred = await createUserWithEmailAndPassword(auth, check.email, password);

  // Save user profile and reserve username in Firestore
  const batch = writeBatch(db);
  batch.set(unameRef, { uid: cred.user.uid, createdAt: serverTimestamp() });
  batch.set(doc(db, "users", cred.user.uid), {
    email: check.email,
    username: check.username,
    role: "user",
    phone: "",
    phoneVerified: false,
    bio: "",
    createdAt: serverTimestamp(),
  });
  await batch.commit();

  // Send REAL verification email via Firebase
  await sendEmailVerification(cred.user);

  return {
    user: cred.user,
    username: check.username,
    email: check.email,
  };
}

// Standard User Login
export async function loginUser({ email, password }) {
  const cleanEmail = (email || "").trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  const userSnap = await getDoc(doc(db, "users", cred.user.uid));
  const data = userSnap.exists() ? userSnap.data() : {};

  return {
    uid: cred.user.uid,
    email: cred.user.email,
    emailVerified: cred.user.emailVerified,
    username: data.username || cleanEmail.split("@")[0],
    role: data.role || "user",
  };
}

// Admin Login (restored)
export async function signInAdmin(email, password) {
  const cleanEmail = (email || "").trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  const adminSnap = await getDoc(doc(db, "admins", cred.user.uid));

  if (!adminSnap.exists() || adminSnap.data()?.active !== true) {
    await signOut(auth);
    throw new Error("This account does not have admin access.");
  }

  return {
    uid: cred.user.uid,
    email: cred.user.email,
    emailVerified: cred.user.emailVerified,
    username: "Admin",
    role: "admin",
  };
}

export async function resendVerificationEmail() {
  if (!auth.currentUser) throw new Error("Please log in first.");
  await sendEmailVerification(auth.currentUser);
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
  await setDoc(doc(db, "users", uid), updates, { merge: true });
}
