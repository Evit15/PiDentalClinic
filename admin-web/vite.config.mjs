import { defineConfig, loadEnv } from "vite";
const dev = {
  project: "examplegcm123",
  app: "1:400953476170:web:9b2fc7fd0ed3886da592b3",
};
const prod = {
  project: "first-scarab-454506-e4",
  app: "1:350103281731:web:131ed82c4ab3f1325e74f6",
};
export function validate(mode, env, production = prod) {
  const target =
    mode === "development"
      ? dev
      : mode === "production"
        ? production
        : undefined;
  const fields = ["PROJECTID", "APPID", "APIKEY", "AUTHDOMAIN"].map(
    (k) => "VITE_FIREBASE_" + k,
  );
  if (
    Object.keys(env).some((k) => k.startsWith("VITE_") && !fields.includes(k))
  )
    throw Error("Unexpected public build setting");
  if (
    !target?.app ||
    (mode === "production" &&
      (target.project !== prod.project || target.app === dev.app)) ||
    env.VITE_FIREBASE_PROJECTID !== target.project ||
    env.VITE_FIREBASE_APPID !== target.app ||
    !env.VITE_FIREBASE_APIKEY ||
    env.VITE_FIREBASE_AUTHDOMAIN !== target.project + ".firebaseapp.com"
  )
    throw Error("Missing or mismatched " + mode + " Firebase registration");
}
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  if (mode === "test") {
    if (command !== "build" || Object.keys(env).length)
      throw Error("Isolated build required");
  } else validate(mode, env);
  if (command === "serve" && mode !== "development")
    throw Error("Development server only");
  return {
    plugins: [
      {
        name: "public-assets",
        transformIndexHtml(html) {
          return mode === "development"
            ? html.replace("<title>PiDental", "<title>PiDental DEV")
            : html;
        },
        generateBundle(_, bundle) {
          for (const asset of Object.values(bundle)) {
            const data = asset.code ?? String(asset.source);
            if (
              /postgres(?:ql)?:\/\/|BEGIN (?:RSA )?PRIVATE KEY|STAFF_TOTP_KEY|LINK_HMAC_KEY|GOOGLE_APPLICATION_CREDENTIALS/.test(
                data,
              ) ||
              (mode === "production" &&
                /examplegcm123|10\.0\.2\.2:8080|localhost:8080/.test(data))
            )
              throw Error("Unsafe Web asset");
          }
        },
      },
    ],
    server: {
      host: "localhost",
      port: 5173,
      strictPort: true,
      cors: false,
      proxy: { "/api": "http://127.0.0.1:8080" },
    },
  };
});
