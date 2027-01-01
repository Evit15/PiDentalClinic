import { initializeApp, getApps } from "firebase/app";
import {
  initializeAuth,
  browserPopupRedirectResolver,
  inMemoryPersistence,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from "firebase/auth";

function create() {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECTID,
    appId = import.meta.env.VITE_FIREBASE_APPID,
    apiKey = import.meta.env.VITE_FIREBASE_APIKEY,
    authDomain = import.meta.env.VITE_FIREBASE_AUTHDOMAIN;
  if (
    !appId ||
    !projectId ||
    !apiKey ||
    authDomain !== projectId + ".firebaseapp.com" ||
    import.meta.env.MODE === "test"
  )
    throw Error("config");
  const app =
    getApps()[0] ?? initializeApp({ projectId, appId, apiKey, authDomain });
  if (app.options.projectId !== projectId || app.options.appId !== appId)
    throw Error("config");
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
