// External harness only. The application and production bundle have no test flag.
import { createServer } from "vite";
import { chromium, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
export async function checkBrowser({ base, initial, uid, admin, totp }) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({
    root,
    configFile: false,
    envFile: false,
    logLevel: "silent",
    plugins: [
      {
        name: "isolated-auth-result",
        enforce: "pre",
        load(id) {
          if (id.endsWith("/src/google.ts"))
            return "export async function google(){ return window.syntheticProof }";
        },
      },
    ],
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      cors: false,
      proxy: { "/api": new URL(base).origin },
    },
  });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ channel: "chrome", headless: true });
    const pass = randomUUID();
    async function visit(proof) {
      const page = await browser.newPage();
      page.setDefaultTimeout(6000);
      page.on("dialog", (d) => d.accept());
      await page.addInitScript((id) => {
        window.syntheticProof = id;
      }, proof);
      await page.goto("http://127.0.0.1:5173/admin");
      const button = (name) =>
        page.getByRole("button", { name, exact: true }).click();
      const fill = (key, value) =>
        page.locator("[name=" + key + "]").fill(value);
      const heading = (name) =>
        expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
      async function login(name, password) {
        await fill("username", name);
        await fill("password", password);
        await button("Đăng nhập");
      }
      async function onboard(name, password) {
        await login(name, password);
        await heading("Đổi mật khẩu ban đầu");
        await fill("password", pass);
        await button("Đổi mật khẩu ban đầu");
        await button("Bắt đầu liên kết");
        await button("Chọn tài khoản Google");
        await button("Kích hoạt");
        await heading("Bảo mật cá nhân");
      }
      await heading("Đăng nhập");
      return { page, button, fill, login, onboard, heading };
    }
    const a = await visit(admin);
    await a.onboard("operator", initial);
    await a.page.reload();
    await a.heading("Bảo mật cá nhân");
    await a.button("Thêm nhân viên");
    await a.fill("name", "Nhân viên thử");
    await a.fill("username", "staff");
    await a.page.locator("form button").click();
    const temporary = await a.page.locator("aside code").innerText();
    await a.button("Đã lưu an toàn");
    const b = await visit(uid);
    await b.onboard("staff", temporary);
    await expect(b.page.locator("nav button")).toHaveCount(1);
    await a.button("Bảo mật cá nhân");
    await a.button("Thiết lập MFA");
    const key = await a.page.locator("code").innerText();
    await a.fill("code", totp(key));
    await a.button("Xác nhận mã");
    const codes = (await a.page.locator("aside code").innerText()).split("\n");
    await a.button("Đã lưu an toàn");
    await a.button("Chính sách MFA");
    await a.button("Bật yêu cầu MFA");
    await expect(a.page.getByText("Tắt yêu cầu MFA")).toBeVisible();
    await b.page.reload();
    await b.heading("Thiết lập xác thực hai bước");
    await a.button("Tắt yêu cầu MFA");
    await a.button("Nhân viên");
    await a.page
      .locator("summary")
      .filter({ hasText: "Nhân viên thử" })
      .click();
    await a.button("Tạm dừng");
    await b.page.reload();
    await b.heading("Đăng nhập");
    await a.button("Nhật ký bảo mật");
    await expect(a.page.locator("summary").first()).toBeVisible();
    await a.button("Đăng xuất");
    await a.login("operator", pass);
    await a.heading("Xác minh đăng nhập");
    await a.fill("code", codes[0]);
    await a.button("Xác minh");
    await a.heading("Bảo mật cá nhân");
    console.log(
      "PASS Chrome onboarding, refresh, staff, MFA policy, suspension, audit and recovery",
    );
  } finally {
    await browser?.close();
    await server.close();
  }
}
