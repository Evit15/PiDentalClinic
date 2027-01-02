// External harness only. The application and production bundle have no test flag.
import { createServer } from "vite";
import { chromium, webkit, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
export async function parity({ base, initial, google, submit, signal, wait }) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({
    root,
    mode: "test",
    configFile: false,
    envFile: false,
    logLevel: "silent",
    plugins: [
      {
        name: "isolated-auth-result",
        enforce: "pre",
        load(id) {
          if (id.endsWith("/src/google.ts"))
            return "export async function google(){ return window.syntheticProof() }";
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
    const engine = process.env.WEB_ENGINE ?? "chromium";
    const [width, height] = (process.env.WEB_SIZE ?? "1440x900")
      .split("x")
      .map(Number);
    const mobile = width < 1000;
    // Always use isolated Playwright engines, independent of installed personal browsers.
    browser = await (engine === "webkit" ? webkit : chromium).launch();
    const pass = randomUUID();
    async function visit(identity) {
      const page = await browser.newPage({
        viewport: { width, height },
        isMobile: mobile,
        hasTouch: mobile,
      });
      page.setDefaultTimeout(6000);
      page.on("dialog", (d) => d.accept());
      // Obtain fresh emulator proof only after the server starts linking.
      await page.exposeFunction("syntheticProof", () => google(identity));
      await page.goto("http://127.0.0.1:5173/admin");
      const button = async (name) => {
        const menu = page.locator(".menu");
        if (
          (await menu.isVisible()) &&
          (await page
            .locator("nav button")
            .getByText(name, { exact: true })
            .count()) &&
          !(await page.locator("nav").isVisible())
        )
          await menu[mobile ? "tap" : "click"]();
        return page
          .getByRole("button", { name, exact: true })
          [mobile ? "tap" : "click"]();
      };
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

    const a = await visit("parityadmin");
    await a.onboard("parityadmin", initial);
    async function invite(name, role) {
      await a.page
        .getByRole("navigation")
        .getByRole("button", { name: "Thêm nhân viên" })
        .click();
      await a.page.locator("select[name=role]").selectOption(role);
      await a.fill("name", name);
      await a.fill("username", name);
      await a.page.locator("form button").click();
      const invitation = await a.page.locator("aside code").innerText();
      await a.button("Đã lưu an toàn");
      const w = await visit(name);
      await w.onboard(name, invitation);
      return w;
    }
    const desk = await invite("paritydesk", "RECEPTIONIST");
    const d = await invite("paritydoctor", "DOCTOR");
    await a.button("Nhóm dịch vụ");
    await a.button("Tạo mới");
    await a.fill("name", "Nhóm thử");
    await a.button("Lưu");
    await expect(
      a.page.locator(".record").filter({ hasText: "Nhóm thử" }),
    ).toBeVisible();
    await a.button("Dịch vụ");
    await a.button("Tạo mới");
    await a.fill("name", "Dịch vụ thử");
    await a.button("Tra cứu");
    await a.page
      .locator("select[name=categoryId]")
      .selectOption({ label: "Nhóm thử" });
    await a.fill("currentPrice", "150000");
    await a.fill("estimatedDurationMinutes", "30");
    await a.button("Lưu");
    await a.page.locator(".record").filter({ hasText: "Dịch vụ thử" }).click();
    await a.button("Lịch sử giá");
    await a.heading("Lịch sử giá");
    await expect(a.page.getByText("150.000 ₫")).toBeVisible();
    await desk.button("Bệnh nhân");
    await desk.heading("Bệnh nhân");
    await desk.button("Tạo mới");
    await desk.fill("fullName", "Hồ sơ kiểm thử");
    await desk.fill("phoneNumber", "0912345678");

    await desk.button("Lưu");
    await expect(desk.page.locator(".record").first()).toBeVisible();
    await submit();
    const patient = a.page
      .locator(".record")
      .filter({ hasText: "Hồ sơ kiểm thử" });
    await a.button("Liên kết hồ sơ");
    await a.heading("Liên kết hồ sơ");
    await patient.click();
    await a.button("Tra cứu");
    await expect(a.page.locator("[name=patientId] option")).toHaveCount(2);
    await a.page.locator("[name=patientId]").selectOption({ index: 1 });
    const checks = a.page.getByRole("checkbox");
    await expect(checks).toHaveCount(4);
    for (const check of await checks.all()) await check.check();
    await a.page
      .locator("[name=rights]")
      .selectOption({ label: "Xem và đặt lịch" });
    await a.button("Duyệt liên kết");
    await expect(
      a.page.locator(".record").filter({ hasText: "Đã duyệt" }),
    ).toBeVisible();
    await d.button("Lịch bác sĩ");
    await d.heading("Lịch bác sĩ");
    const selector = d.page.getByRole("combobox", {
      name: "Bác sĩ",
      exact: true,
    });
    await expect(
      selector.locator("option").filter({ hasText: "Tôi" }),
    ).toHaveCount(1);
    const own = await selector
      .locator("option")
      .filter({ hasText: "Tôi" })
      .getAttribute("value");
    await selector.selectOption(own);

    const today = new Date(Date.now() + 7 * 3600000);
    await d.fill("date", today.toISOString().slice(0, 10));
    await d.button("Xem lịch");
    await d.button("Sửa lịch tuần");
    await d.button("Thêm ca");
    await d.page
      .locator(".workspace article select")
      .first()
      .selectOption(String(today.getUTCDay() || 7));
    await d.button("Lưu lịch");
    await expect(d.page.getByText("08:00 – 12:00")).toBeVisible();
    await desk.page.setViewportSize({ width: 390, height: 844 });
    await desk.button("Lịch hẹn");
    await desk.button("Đặt lịch");
    const choosePatient = () =>
      desk.page.getByRole("button", { name: /Hồ sơ kiểm thử/ }).click();
    await choosePatient();
    await desk.page.locator("[name=serviceId]").selectOption({ index: 1 });
    await desk.page.locator("[name=doctorId]").selectOption(own);
    const monday = new Date(Date.now() + 7 * 3600000);

    await desk.fill("date", monday.toISOString().slice(0, 10));
    await desk.button("Tìm giờ trống");
    await desk.page.locator("[name=start]").selectOption({ index: 1 });
    await desk.button("Lưu lịch hẹn");
    const visitCard = desk.page
      .locator(".visits article")
      .filter({ hasText: "Hồ sơ kiểm thử" });
    await expect(visitCard).toBeVisible();

    signal("BOOKED");
    await wait("READ");
    await desk.page.setViewportSize({ width: 1440, height: 900 });
    for (const k of ["Xác nhận hẹn", "Tiếp nhận"]) {
      await visitCard.locator("button").click();
      await desk.button(k);
      await desk.button("Lưu · " + k);
    }
    await wait("STARTED");
    await d.page.setViewportSize({ width: 390, height: 844 });
    await d.button("Lịch hẹn");
    await d.button("Trong ngày");
    await d.button("Đang khám");
    await d.page.locator(".visits article button").click();
    await d.button("Mở hồ sơ khám");
    await d.heading("Hồ sơ khám");
    const label = (name) => d.page.getByLabel(name, { exact: true });
    await d.fill("complaint", "Kiểm thử");
    await d.fill("assessment", "Đánh giá thử");
    await d.page
      .getByRole("combobox", { name: "Dị ứng", exact: true })
      .selectOption("NONE");
    await d.page.locator("[name=allergyConfirmed]").check();
    await d.page
      .getByRole("combobox", { name: "Răng FDI", exact: true })
      .selectOption("16");
    await d.page
      .getByRole("combobox", { name: "Thêm ghi nhận", exact: true })
      .selectOption("CARIES");
    await d.page
      .getByRole("combobox", { name: "Mặt răng", exact: true })
      .selectOption("OCCLUSAL");
    await d.button("Thêm chẩn đoán");
    await label("Mô tả chẩn đoán").fill("Chẩn đoán thử");
    await d.button("Lưu nháp khám");
    await expect(
      d.page.getByText("Đã lưu hồ sơ", { exact: true }),
    ).toBeVisible();
    expect(
      await d.page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await d.page.setViewportSize({ width: 768, height: 1024 });
    await d.button("Thủ thuật");
    await d.button("Ghi nhận đã làm");
    await d.page
      .getByRole("combobox", { name: "Dịch vụ thực hiện", exact: true })
      .selectOption({ index: 1 });
    await d.page.locator("[name=diagnosisIds]").check();
    await d.button("Lưu thủ thuật");
    await expect(
      d.page.getByText("Đã lưu hồ sơ", { exact: true }),
    ).toBeVisible();
    await d.page.setViewportSize({ width: 1440, height: 900 });
    await d.button("Khám");
    await d.button("Ký hồ sơ");
    await d.fill("reason", "Lý do thử");
    await d.fill("content", "Bổ sung thử");
    await d.button("Ký bổ sung");
    await expect(
      d.page.getByText("Bổ sung thử", { exact: true }),
    ).toBeVisible();
    await d.button("Dòng thời gian");
    await expect(d.page.getByText(/1 lượt ·/)).toBeVisible();
    await d.button("Về lượt khám");
    await d.button("Đang khám");
    await d.page.locator(".visits article button").click();
    await d.button("Hoàn tất khám");
    await d.button("Lưu · Hoàn tất khám");
    await d.button("Tất cả");
    await expect(
      d.page.locator(".visits article").filter({ hasText: "Hoàn tất" }),
    ).toBeVisible();
    await desk.button("Thu ngân");
    await desk.button("Chọn bệnh nhân");
    await choosePatient();
    const command = async (k) => {
      await desk.button(k);
      await desk.button("Xác nhận · " + k);
    };
    await command("Tạo hóa đơn");
    await desk.button("Thêm thủ thuật");
    await desk.page.locator("[name=procedureId]").selectOption({ index: 1 });
    await desk.button("Xác nhận · Thêm thủ thuật");
    await expect(desk.page.locator(".balance")).toContainText("150.000");

    await desk.page.setViewportSize({ width: 390, height: 844 });
    await command("Phát hành");
    await desk.button("Thu tiền");
    await desk.fill("amount", "150000");
    await desk.page.locator("[name=method]").selectOption("CASH");
    await desk.button("Xác nhận · Thu tiền");
    await expect(desk.page.locator(".balance")).toContainText("Đã thanh toán");
    await a.button("Báo cáo");
    await a.page.locator("[name=view]").selectOption("finance");
    await a.button("Xem báo cáo");
    await expect(a.page.locator(".report")).toContainText("150.000");
    await d.button("Thông báo");
    await expect(d.page.locator(".workspace article").first()).toBeVisible();
    signal("SETTLED");
  } finally {
    await browser?.close();
    await server.close();
  }
}
