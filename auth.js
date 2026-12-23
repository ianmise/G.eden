import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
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

export async function requestPasswordReset(email) {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function signInAdmin(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  const adminSnap = await getDoc(doc(db, "admins", cred.user.uid));

  if (!adminSnap.exists() || adminSnap.data()?.active !== true) {
    await signOut(auth);
    throw new Error("This account does not have admin access.");
  }

  return cred.user;
}

export async function changeUsername(uid, oldUsername, newUsername) {
  const oldName = oldUsername.trim().toLowerCase();
  const newName = newUsername.trim().toLowerCase();

  if (!/^[a-z0-9_]{3,20}$/.test(newName)) {
    throw new Error("Username must be 3–20 lowercase letters, numbers, or _.");
  }
  if (oldName === newName) return;

  const newRef = doc(db, "usernames", newName);
  const existing = await getDoc(newRef);
  if (existing.exists()) {
    throw new Error("That username is already taken.");
  }

  const batch = writeBatch(db);
  if (oldName) {
    batch.delete(doc(db, "usernames", oldName));
  }
  batch.set(newRef, { uid, createdAt: serverTimestamp() });
  batch.update(doc(db, "users", uid), { username: newName });
  await batch.commit();
}
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

export function watchAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function signOutUser() {
  await signOut(auth);
}