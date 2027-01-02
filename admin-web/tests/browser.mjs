import { markScreens, watchScreens } from "./ui-audit.mjs";
// External harness only. The application and production bundle have no test flag.
import { createServer } from "vite";
import { chromium, webkit, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
export async function checkBrowser({
  metric,
  doctor,
  base,
  initial,
  uid,
  admin,
  totp,
}) {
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
        transform: markScreens,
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
    const engine = process.env.WEB_ENGINE ?? "chromium";
    const [width, height] = (process.env.WEB_SIZE ?? "1440x900")
      .split("x")
      .map(Number);
    const mobile = width < 1000;
    // Always use isolated Playwright engines, independent of installed personal browsers.
    browser = await (engine === "webkit" ? webkit : chromium).launch();
    const preview = await browser.newPage({ viewport: { width, height } });
    await preview.goto("http://127.0.0.1:5173/tests/select.html");
    const combo = preview.getByRole("combobox");
    expect((await combo.boundingBox()).height).toBeGreaterThanOrEqual(48);
    await expect(combo).toHaveValue("");
    await expect(combo).toHaveCSS("color", "rgb(82, 103, 125)");
    const load = preview.getByText("Tải");
    await load.hover();
    const resting = await load.boundingBox();
    await preview.mouse.down();
    expect(await load.boundingBox()).toEqual(resting);
    await preview.mouse.up();
    await expect(combo).toHaveValue("a");
    await expect(combo).toHaveCSS("color", "rgb(16, 43, 78)");
    await combo.focus();
    await expect(combo).toBeFocused();
    await expect(combo.locator("option").last()).toHaveCSS(
      "color",
      "rgb(16, 43, 78)",
    );
    await combo.selectOption("b");
    await preview.getByText("Khóa").click();
    await expect(combo).toBeDisabled();
    await expect(combo).toHaveValue("b");
    await expect(combo).toHaveCSS("opacity", "1");
    await expect(combo).toHaveCSS("border-top-color", "rgb(153, 41, 36)");
    await preview.close();
    const pass = randomUUID();
    async function visit(proof) {
      const page = await browser.newPage({
        viewport: { width, height },
        isMobile: mobile,
        hasTouch: mobile,
      });
      page.setDefaultTimeout(6000);
      await watchScreens(page, engine);
      let cancel = false;
      page.on("dialog", (dialog) =>
        cancel ? dialog.dismiss() : dialog.accept(),
      );
      // Exercise synthetic confirmation paths without performing the action.
      async function dismiss(name) {
        cancel = true;
        try {
          const [dialog] = await Promise.all([
            page.waitForEvent("dialog"),
            button(name),
          ]);
          expect(dialog.type()).toBe("confirm");
        } finally {
          cancel = false;
        }
      }
      await page.addInitScript((id) => {
        window.syntheticProof = id;
      }, proof);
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
        const target = page.getByRole("button", { name, exact: true });
        if (process.env.PI_UI_AUDIT === "1") {
          await expect(target).toBeEnabled();
          await page.evaluate(() => window.piInspect?.());
        }
        return target[mobile ? "tap" : "click"]();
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
      return { page, button, dismiss, fill, login, onboard, heading };
    }
    const a = await visit(admin);
    const logo = a.page.getByRole("img", { name: "Pi Dental Clinic" });
    await expect(logo).toBeVisible();
    await expect
      .poll(() => logo.evaluate((el) => el.naturalWidth))
      .toBeGreaterThan(0);
    await expect(
      a.page.locator('link[rel="icon"][type="image/svg+xml"]'),
    ).toHaveAttribute("href", "/branding/favicon.svg");
    const submit = a.page.getByRole("button", {
      name: "Đăng nhập",
      exact: true,
    });
    await expect(submit).toHaveCSS("background-color", "rgb(18, 104, 179)");
    await expect(submit).toHaveCSS("color", "rgb(255, 255, 255)");
    expect(
      await submit.evaluate((b) => b.getBoundingClientRect().height),
    ).toBeGreaterThanOrEqual(48);
    if (!mobile) {
      await a.page.locator("[name=username]").click();
      await a.page.keyboard.press("Tab");
      await expect(a.page.locator("[name=password]")).toBeFocused();
      await expect(a.page.locator("[name=password]")).toHaveCSS(
        "outline-style",
        "solid",
      );
      await a.page.keyboard.press("Shift+Tab");
      await expect(a.page.locator("[name=username]")).toBeFocused();
    }
    await a.onboard("operator", initial);
    await a.page.reload();
    await a.heading("Bảo mật cá nhân");
    metric("authentication");
    await a.button("Bệnh nhân");
    await a.heading("Bệnh nhân");
    await a.button("Tạo mới");
    await a.fill("fullName", "Hồ sơ kiểm thử");
    await a.fill("phoneNumber", "0912345678");
    if (!mobile) {
      for (const [w, h] of [
        [320, 568],
        [360, 800],
        [390, 844],
        [430, 932],
        [768, 1024],
        [1280, 800],
        [1440, 900],
        [1920, 1080],
        [844, 390],
      ]) {
        await a.page.setViewportSize({ width: w, height: h });
        if (process.env.PI_UI_AUDIT === "1")
          await a.page.evaluate(() => window.piInspect());
        await expect(
          w < 1000 ? a.page.locator(".menu") : a.page.getByRole("navigation"),
        ).toBeVisible();
        await expect(a.page.getByLabel("Họ và tên")).toHaveValue(
          "Hồ sơ kiểm thử",
        );
        const save = a.page.getByRole("button", { name: "Lưu", exact: true });
        await save.scrollIntoViewIfNeeded();
        await expect(save).toBeInViewport();
        expect(
          await save.evaluate((el) => el.getBoundingClientRect().height),
        ).toBeGreaterThanOrEqual(48);
        expect(
          await a.page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(w);
      }
      await a.page.setViewportSize({ width, height });
      // Simulate 200% content zoom without changing the host browser settings.
      await a.page.evaluate(() => (document.body.style.zoom = "2"));
      await expect(a.page.getByLabel("Họ và tên")).toHaveValue(
        "Hồ sơ kiểm thử",
      );
      expect(
        await a.page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await a.page.evaluate(() => (document.body.style.zoom = ""));
    }
    expect(
      await a.page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await expect(a.page.getByLabel("Họ và tên")).toHaveValue("Hồ sơ kiểm thử");
    metric("responsive");
    await a.button("Lưu");
    const patient = a.page
      .locator(".record")
      .filter({ hasText: "Hồ sơ kiểm thử" });
    async function inspectHistory() {
      if (process.env.PI_UI_AUDIT !== "1") return;
      await a.button("Nhật ký");
      await a.heading("Nhật ký");
      await a.button("← Quay lại");
    }
    if (process.env.PI_UI_AUDIT === "1") {
      await expect(patient).toBeVisible();
      await a.button("Tạo mới");
      await a.fill("fullName", "Hồ sơ kiểm thử");
      await a.fill("phoneNumber", "0912345678");
      await a.dismiss("Lưu");
      await a.button("← Quay lại");
    }
    await patient.click();
    await a.button("Chỉnh sửa");
    await a.fill("address", "Địa chỉ thử");
    if (process.env.PI_UI_AUDIT === "1") {
      await a.dismiss("← Quay lại");
      await a.dismiss("Đăng xuất");
    }
    await a.button("Lưu");
    await patient.click();
    await expect(a.page.getByText("Địa chỉ thử")).toBeVisible();
    if (process.env.PI_UI_AUDIT === "1") {
      await a.dismiss("Lưu trữ");
    }
    await inspectHistory();
    await a.button("Quyền truy cập");
    await a.heading("Quyền đang cấp");
    metric("patients");
    await a.button("Nhóm dịch vụ");
    await a.button("Tạo mới");
    await a.fill("name", "Nhóm thử");
    await a.button("Lưu");
    await expect(
      a.page.locator(".record").filter({ hasText: "Nhóm thử" }),
    ).toBeVisible();
    if (process.env.PI_UI_AUDIT === "1") {
      await a.page.locator(".record").filter({ hasText: "Nhóm thử" }).click();
      await inspectHistory();
    }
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
    await inspectHistory();
    await a.button("Lịch sử giá");
    await a.heading("Lịch sử giá");
    await expect(a.page.getByText("150.000 ₫")).toBeVisible();
    metric("catalog");
    await a.button("Thành viên");
    await expect(a.page.locator(".record").first()).toBeVisible();
    if (process.env.PI_UI_AUDIT === "1") {
      await a.button("Thêm thành viên");
      await a.fill("userId", "00000000-0000-4000-8000-000000000001");
      await a.dismiss("Lưu");
      await a.button("← Quay lại");
      await a.page.locator(".record").first().click();
      await a.dismiss("Thay đổi vai trò");
      await a.dismiss("Thu hồi vĩnh viễn");
      await a.button("← Quay lại");
    }
    metric("directory");
    await a.button("Liên kết hồ sơ");
    await a.heading("Liên kết hồ sơ");
    await patient.click();
    await inspectHistory();
    if (process.env.PI_UI_AUDIT === "1") {
      await a.page.locator("[name=decision]").selectOption("question/IDENTITY");
      await a.dismiss("Gửi quyết định");
      await a.dismiss("Đánh dấu hết hạn");
    }
    await a.button("Tra cứu");
    await expect(a.page.locator("[name=patientId] option")).toHaveCount(2);
    await a.page.locator("[name=patientId]").selectOption({ index: 1 });
    const checks = a.page.getByRole("checkbox");
    await expect(checks).toHaveCount(4);
    for (const check of await checks.all()) await check.check();
    await a.button("Duyệt liên kết");
    await expect(
      a.page.locator(".record").filter({ hasText: "Đã duyệt" }),
    ).toBeVisible();
    await a.button("Bệnh nhân");
    await patient.click();
    await a.button("Quyền truy cập");
    await a.page.locator("[name=reason]").selectOption("CONSENT_WITHDRAWN");
    await a.button("Thu hồi quyền");
    await expect(patient).toBeVisible();
    metric("family");
    await a.button("Thêm nhân viên");
    await a.page.locator("select[name=role]").selectOption("DOCTOR");
    await a.fill("name", "Bác sĩ thử");
    await a.fill("username", "testdoctor");
    await a.page.locator("form button").click();
    const invitation = await a.page.locator("aside code").innerText();
    await a.button("Đã lưu an toàn");
    const d = await visit(doctor);
    await d.onboard("testdoctor", invitation);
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
    await d.fill("date", "2035-01-01");
    await d.button("Xem lịch");
    await d.button("Sửa lịch tuần");
    await d.button("Thêm ca");
    if (process.env.PI_UI_AUDIT === "1") {
      await d.dismiss("Hủy chỉnh sửa");
    }
    await d.button("Lưu lịch");
    await expect(d.page.getByText("08:00 – 12:00")).toBeVisible();
    await d.button("Ngoại lệ 2035-01-01");
    await d.button("Lưu lịch");
    await expect(d.page.getByText("Nghỉ cả ngày")).toBeVisible();
    await d.button("Ngoại lệ 2035-01-01");
    await d.button("Xóa ngoại lệ");
    await expect(d.page.getByText("08:00 – 12:00")).toBeVisible();
    await d.button("Xem khung giờ");
    await expect(d.page.getByText(/08:00–08:30/)).toBeVisible();
    await expect(d.page.getByText("Lưu cấu hình")).toHaveCount(0);
    expect(
      await d.page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await a.button("Lịch bác sĩ");
    if (process.env.PI_UI_AUDIT === "1") {
      await a.dismiss("Lưu cấu hình");
    }
    await a.button("Nhật ký lịch");
    await expect(
      a.page.getByText(/DOCTOR_WEEKLY_SCHEDULE_UPDATED/),
    ).toBeVisible();
    metric("scheduling");
    await a.button("Lịch hẹn");
    if (process.env.PI_UI_AUDIT === "1") {
      await a.button("Khách đến");
      await a.button("Nhật ký");
    }
    await a.button("Đặt lịch");
    const choosePatient = () =>
      a.page.getByRole("button", { name: /Hồ sơ kiểm thử/ }).click();
    await choosePatient();
    if (process.env.PI_UI_AUDIT === "1") {
      await a.dismiss("Ngày");
    }
    await a.page.locator("[name=serviceId]").selectOption({ index: 1 });
    await a.page.locator("[name=doctorId]").selectOption(own);
    const monday = new Date(Date.now() + 7 * 3600000);
    monday.setUTCDate(monday.getUTCDate() + 8 - monday.getUTCDay());
    await a.fill("date", monday.toISOString().slice(0, 10));
    await a.button("Tìm giờ trống");
    await a.page.locator("[name=start]").selectOption({ index: 1 });
    await a.button("Lưu lịch hẹn");
    const visitCard = a.page
      .locator(".visits article")
      .filter({ hasText: "Hồ sơ kiểm thử" });
    await expect(visitCard).toBeVisible();
    await a.button("Tuần");
    await visitCard.locator("button").click();
    await a.button("Lịch sử lượt");
    await a.heading("Lịch sử");
    await a.button("Đổi lịch");
    await a.button("Tìm giờ trống");
    await a.page.locator("[name=start]").selectOption({ index: 2 });
    await a.page.locator("[name=reason]").selectOption("PATIENT_REQUEST");
    await a.button("Lưu · Đổi lịch");
    await expect(visitCard).toBeVisible();
    await a.button("Đến trực tiếp");
    await choosePatient();
    await visitCard.locator("button").click();
    await a.button("Phân công");
    await a.page.locator("[name=doctorId]").selectOption(own);
    await a.button("Lưu · Phân công");
    await expect(visitCard).toContainText("Đã phân công");
    await d.button("Lịch hẹn");
    await expect(d.page.getByText("Đặt lịch", { exact: true })).toHaveCount(0);
    await d.button("Trong ngày");
    await d.button("Đang chờ");
    await d.page.locator(".visits article button").click();
    await d.button("Lịch sử lượt");
    await d.heading("Lịch sử");
    await expect(
      d.page.getByText("Bắt đầu khám", { exact: true }),
    ).toBeVisible();
    expect(
      await d.page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await visitCard.locator("button").click();
    await a.button("Hủy lượt");
    await a.page.locator("[name=reason]").selectOption("OTHER");
    await a.button("Lưu · Hủy lượt");
    await expect(visitCard).toContainText("Đã hủy lượt");
    metric("appointments");
    await a.button("Đến trực tiếp");
    await choosePatient();
    const waiting = visitCard.filter({ hasText: "Đang chờ" });
    await waiting.locator("button").click();
    await a.button("Phân công");
    await a.page.locator("[name=doctorId]").selectOption(own);
    await a.button("Lưu · Phân công");
    await expect(visitCard.filter({ hasText: "Đã phân công" })).toBeVisible();
    await d.button("Trong ngày");
    await d.button("Đang chờ");
    await d.page.locator(".visits article button").click();
    await d.button("Bắt đầu khám");
    await d.button("Lưu · Bắt đầu khám");
    await d.button("Đang khám");
    await d.page.locator(".visits article button").click();
    await d.button("Mở hồ sơ khám");
    await d.heading("Hồ sơ khám");
    const label = (name) => d.page.getByLabel(name, { exact: true });
    await d.fill("complaint", "Kiểm thử");
    await d.fill("assessment", "Đánh giá thử");
    if (process.env.PI_UI_AUDIT === "1") {
      await d.dismiss("Thủ thuật");
      await d.page
        .getByRole("combobox", { name: "Dị ứng", exact: true })
        .selectOption("KNOWN");
      await d.button("Thêm dị nguyên");
    }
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
    ).toBeLessThanOrEqual(width);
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
    await d.button("Kế hoạch");
    await d.button("Tạo kế hoạch");
    await label("Tên kế hoạch").fill("Kế hoạch thử");
    await label("Căn cứ kế hoạch").fill("Căn cứ thử");
    await d.button("Thêm giai đoạn");
    await label("Tên giai đoạn").fill("Giai đoạn thử");
    await d.button("Thêm hạng mục");
    await d.page
      .getByRole("combobox", { name: "Dịch vụ kế hoạch", exact: true })
      .selectOption({ index: 1 });
    await label("Chỉ định").fill("Thử");
    await d.button("Lưu kế hoạch");
    for (const k of [
      "Đề xuất",
      "Chấp nhận",
      "Bắt đầu hạng mục",
      "Gắn thủ thuật",
      "Hoàn tất hạng mục",
      "Hoàn tất kế hoạch",
    ]) {
      await d.button(k);
      if (k === "Chấp nhận")
        await d.page.locator("[name=method]").selectOption("IN_PERSON");
      if (k === "Gắn thủ thuật") {
        await d.page.locator("[name=procedureId]").selectOption({ index: 1 });
        await d.fill("units", "1");
      }
      await d.button("Lưu kế hoạch");
    }
    await expect(
      d.page.getByText("Hoàn tất · 1/1 đơn vị", { exact: true }),
    ).toBeVisible();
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
    await d.button("Báo cáo");
    await expect(d.page.locator("[name=view] option")).toHaveCount(1);
    await expect(d.page.locator(".report h2")).toContainText("Cá nhân");
    await d.button("Thông báo");
    await expect(
      d.page.getByText("Chưa đọc · 3", { exact: true }),
    ).toBeVisible();
    await d.page.getByRole("button", { name: "Mở thông báo" }).first().click();
    await expect(
      d.page.getByRole("button", { name: "Mở hồ sơ khám" }),
    ).toBeVisible();
    await d.button("Về thông báo");
    await expect(
      d.page.getByText("Chưa đọc · 2", { exact: true }),
    ).toBeVisible();
    await d.button("Đọc tất cả");
    await expect(
      d.page.getByText("Chưa đọc · 0", { exact: true }),
    ).toBeVisible();
    await d.button("Đăng xuất");
    metric("clinical");
    await a.button("Thu ngân");
    await a.button("Chọn bệnh nhân");
    await choosePatient();
    const command = async (k) => {
      await a.button(k);
      await a.button("Xác nhận · " + k);
    };
    await command("Tạo hóa đơn");
    await a.button("Thêm thủ thuật");
    await a.page.locator("[name=procedureId]").selectOption({ index: 1 });
    await a.button("Xác nhận · Thêm thủ thuật");
    await expect(a.page.locator(".balance")).toContainText("150.000");
    await a.button("Giảm giá");
    await a.page.locator("[name=discountKind]").selectOption("BPS");
    await a.fill("value", "1000");
    await a.fill("reason", "Thử");
    await a.button("Xác nhận · Giảm giá");
    await expect(a.page.locator(".balance")).toContainText("135.000");
    await command("Phát hành");
    const pay = async (k, amount) => {
      await a.button(k);
      await a.fill("amount", amount);
      if (k !== "Dùng tiền cọc")
        await a.page.locator("[name=method]").selectOption("CASH");
      await a.button("Xác nhận · " + k);
    };
    await a.page.route(
      "**/finance/payment",
      async (route) => {
        const response = await route.fetch();
        expect(response.status()).toBe(201);
        await route.abort();
      },
      { times: 1 },
    );
    await pay("Thu tiền", "100000");
    await a.button("Kiểm tra lại cùng mã yêu cầu");
    await expect(a.page.locator(".balance")).toContainText(
      "Còn phải thu 35.000",
    );
    await pay("Nhận cọc", "50000");
    await a.button("Các khoản cọc");
    await pay("Dùng tiền cọc", "35000");
    await expect(a.page.locator(".balance")).toContainText("Đã thanh toán");
    await expect(a.page.locator(".balance")).toContainText("15.000");
    await a.button("Lịch sử thu chi");
    await a.button("Đảo phân bổ");
    await a.fill("reason", "Thử đảo");
    await a.button("Xác nhận · Đảo phân bổ");
    await expect(a.page.locator(".balance")).toContainText(
      "Còn phải thu 35.000",
    );
    await a.button("Nhật ký tài chính");
    await expect(
      a.page.locator(".workspace article").filter({ hasText: "Thử đảo" }),
    ).toHaveCount(1);
    expect(
      await a.page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await a.button("Nhật ký hóa đơn");
    await expect(
      a.page.locator(".workspace article").filter({ hasText: "Phát hành" }),
    ).toHaveCount(1);
    metric("billing");
    await a.button("Thông báo");
    await expect(a.page.locator(".workspace [role=status]")).toContainText(
      "Chưa đọc",
    );
    await a.button("Báo cáo");
    await a.page.evaluate(() => {
      Object.defineProperty(navigator, "canShare", { value: () => true });
      Object.defineProperty(navigator, "share", {
        value: async (data) => {
          window.testShare = [
            data.text.startsWith("PiDental"),
            data.files?.[0]?.type,
          ];
        },
      });
    });
    for (const view of [
      "operations",
      "management",
      "finance",
      "doctors",
      "services",
      "outstanding",
    ]) {
      await a.page.locator("[name=view]").selectOption(view);
      await a.button("Xem báo cáo");
      await expect(a.page.locator(".report h2")).toBeVisible();
      await a.button("Xem trước văn bản");
      const text = a.page.locator(".report pre");
      await expect(text).toContainText("pidental-dev://reports/open?version=1");
      await expect(text).toContainText("type=" + view + "&from=");
      await expect(text).not.toContainText("Hồ sơ kiểm thử");
      await expect(text).not.toContainText("Dịch vụ thử");
      if (view === "finance") {
        if (
          process.env.PI_UI_AUDIT === "1" &&
          (await a.page.evaluate(() => !!navigator.clipboard))
        )
          await a.dismiss("Sao chép");
        await a.button("Chia sẻ ngay");
        await expect
          .poll(() => a.page.evaluate(() => window.testShare?.[0]))
          .toBe(true);
      }
      await a.button("Đóng xem trước");
    }
    await a.button("Xem trước PNG");
    await expect
      .poll(() =>
        a.page.locator(".report img").evaluate((el) => el.naturalWidth),
      )
      .toBe(1080);
    await a.button("Chia sẻ ngay");
    await expect
      .poll(() => a.page.evaluate(() => window.testShare?.[1]))
      .toBe("image/png");
    expect(
      await a.page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await a.button("Đóng xem trước");
    metric("dashboard");
    await a.button("Thêm nhân viên");
    await a.page.locator("select[name=role]").selectOption("ASSISTANT");
    await a.fill("name", "Nhân viên thử");
    await a.fill("username", "staff");
    await a.page.locator("form button").click();
    const temporary = await a.page.locator("aside code").innerText();
    await a.button("Đã lưu an toàn");
    const b = await visit(uid);
    await b.onboard("staff", temporary);
    await expect(b.page.locator("nav button")).toHaveCount(1);
    const denied = await b.page.evaluate(
      async () =>
        (
          await fetch("/api/v1/staff/workspace/patients/list", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-pidental": "admin",
            },
            body: "{}",
          })
        ).status,
    );
    expect(denied).toBe(403);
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
    if (process.env.PI_UI_AUDIT === "1") await a.dismiss("Cấp quyền");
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
    metric("security");
    console.log(
      engine,
      width,
      height,
      "PASS onboarding, refresh, staff, MFA policy, suspension, audit and recovery",
    );
  } finally {
    await browser?.close();
    await server.close();
  }
}
