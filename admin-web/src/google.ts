import { initializeApp, getApps } from "firebase/app";
import {
  initializeAuth,
  browserPopupRedirectResolver,
  inMemoryPersistence,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from "firebase/auth";
const env = import.meta.env;
function create() {
  const projectId = env.VITE_FIREBASE_PROJECTID,
    appId = env.VITE_FIREBASE_APPID,
    apiKey = env.VITE_FIREBASE_APIKEY,
    authDomain = env.VITE_FIREBASE_AUTHDOMAIN;
  if (
    !appId ||
    !projectId ||
    !apiKey ||
    authDomain !== projectId + ".firebaseapp.com" ||
    (env.DEV ? projectId !== "examplegcm123" : projectId === "examplegcm123")
  )
    throw Error("config");
  const app =
    getApps()[0] ?? initializeApp({ projectId, appId, apiKey, authDomain });
  return initializeAuth(app, {
    persistence: inMemoryPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  });
}
let auth: ReturnType<typeof create>;
export async function google() {
  auth ??= create();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    const { user } = await signInWithPopup(auth, provider);
    if (
      !user.emailVerified ||
      !user.email ||
      !confirm(
        "Liên kết tài khoản " +
          user.email +
          " để đăng nhập PiDental trên điện thoại? Không thể tự gỡ liên kết.",
      )
    )
      return;
    return await user.getIdToken(true);
  } finally {
    await signOut(auth);
  }
}
