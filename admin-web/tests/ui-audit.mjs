// Used only by the isolated Vite fixture. No page text, forms or URLs in metadata.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const enabled =
  process.env.PI_UI_AUDIT === "1" && process.env.APP_ENV === "test";
const views = {
  workspace:
    'history ? (route.endsWith("grants") ? "grants" : route.endsWith("prices") ? "prices" : "history") : editing ? "editor" : row ? "detail" : "list"',
  billing:
    'pending ? "retry" : action ? "action" : audit ? "audit" : history ? "history" : invoice ? "invoice" : patient ? "patient" : "list"',
  schedule:
    'mode === "week" ? "week" : mode ? "day" : audit ? "audit" : slots ? "preview" : "list"',
  appointments: 'selected ? "detail" : mode',
  clinical:
    'tab === "Dòng thời gian" ? "history" : tab === "Thủ thuật" ? "procedure" : signed ? "signed" : "draft"',
  dashboard: 'props.area === "reports" ? (preview ? "preview" : view) : "list"',
};
export function markScreens(code, id) {
  if (!enabled) return;
  const file = id.match(/\/src\/(\w+)\.tsx$/)?.[1];
  if (!file) return;
  code = code.replace(/\bconfirm\(/g, (_, offset) => {
    const line = code.slice(0, offset).split("\n").length;
    return '(window.piDialog?.("confirm:' + file + ":" + line + '"),confirm)(';
  });
  if (file === "main")
    return code.replace(
      "<main className=",
      '<main data-screen={screen} data-roles={user?.businessRoles?.join(",")} className=',
    );
  if (file === "plans")
    return code.replace("<section>", '<section data-panel="plans">');
  if (views[file])
    return code.replace(
      /<section(\s+className="(?:workspace(?: report)?|record-view)")/g,
      "<section data-panel={" + views[file] + "}$1",
    );
  return code;
}

function inspect() {
  const root = document.querySelector("main[data-screen]");
  if (!root) return null;
  const area = root.dataset.screen;
  const section = root.querySelector(".record-view") ? "clinical" : area;
  const panel = [...root.querySelectorAll("[data-panel]")].at(-1)?.dataset
    .panel;
  const role =
    (root.dataset.roles || "")
      .split(",")
      .filter((x) =>
        ["ADMIN", "DOCTOR", "RECEPTIONIST", "ASSISTANT"].includes(x),
      )
      .join(",") || "staff";
  const selector = "input:not([type=hidden]),textarea,select,button";
  const nodes = [...root.querySelectorAll(selector)].filter(
    (n) => n.getClientRects().length,
  );
  const issues = new Set(),
    states = new Set();
  const visible = (n) => n.getBoundingClientRect();
  const rgb = (color) => color.match(/[\d.]+/g)?.map(Number);
  function luminance(rgb) {
    return rgb
      .slice(0, 3)
      .reduce(
        (s, v, i) =>
          s +
          [0.2126, 0.7152, 0.0722][i] *
            (v <= 10.314 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4),
        0,
      );
  }
  const mask = getComputedStyle(document.body, "::before");
  if (
    !(mask.maskImage || mask.webkitMaskImage || "").includes("pi-pattern.svg")
  )
    issues.add("pattern");
  if (
    getComputedStyle(document.documentElement)
      .getPropertyValue("--primary")
      .trim() !== "#1268b3"
  )
    issues.add("palette");
  if (document.documentElement.scrollWidth > innerWidth + 1)
    issues.add("horizontal-overflow");
  if (root.querySelector("[role=alert], [aria-invalid=true]"))
    states.add("error");
  if (root.querySelector("fieldset[disabled]:not(.record-view fieldset)"))
    states.add("loading");
  if (/Chưa có|Không có kết quả/.test(root.innerText)) states.add("empty");
  const rows = [];
  for (const n of nodes) {
    const r = visible(n),
      style = getComputedStyle(n);
    if (n.matches(":disabled")) states.add("disabled");
    if (n.readOnly) states.add("read-only");
    const check = n.matches("[type=checkbox],[type=radio]");
    const target =
      check && n.closest("label") ? visible(n.closest("label")) : r;
    if (Math.min(target.width, target.height) < 47.5)
      issues.add(
        "small-target-" +
          n.tagName +
          "-" +
          Math.round(target.width) +
          "x" +
          Math.round(target.height),
      );
    if (!check) {
      if (
        n.matches("input,textarea,select") &&
        (rgb(style.backgroundColor)?.[3] ?? 1) < 1
      )
        issues.add("transparent-field-" + n.tagName);
      if (
        n.matches("select") &&
        (n.selectedIndex < 0 ||
          !n.selectedOptions[0]?.textContent.trim() ||
          Number(style.opacity) < 0.99)
      )
        issues.add("select-visibility");
      if (n.matches("button") && n.scrollWidth > n.clientWidth + 2)
        issues.add("clipping");
      for (const other of rows) {
        if (n.parentElement !== other.node.parentElement) continue;
        const x = Math.max(r.left - other.r.right, other.r.left - r.right),
          y = Math.max(r.top - other.r.bottom, other.r.top - r.bottom);
        if ((x < 0 && y < 7.5) || (y < 0 && x < 7.5))
          issues.add("control-gap-" + n.parentElement.tagName);
      }
      rows.push({ r, node: n });
    }
  }
  for (const n of root.querySelectorAll(
    "label,h1,h2,h3,p,button,select,input,textarea,dd,dt",
  )) {
    if (!n.getClientRects().length) continue;
    const style = getComputedStyle(n);
    const fg = rgb(style.color);
    let bg,
      parent = n;
    while (parent) {
      bg = rgb(getComputedStyle(parent).backgroundColor);
      if (bg && (bg[3] ?? 1) === 1) break;
      parent = parent.parentElement;
    }
    if (!bg || !fg || !parent) continue;
    const l = [luminance(fg), luminance(bg)].sort((a, b) => a - b);
    const large =
      parseFloat(style.fontSize) >= 24 ||
      (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700);
    if ((l[1] + 0.05) / (l[0] + 0.05) < (large ? 3 : 4.5))
      issues.add("contrast");
  }
  return {
    section,
    panel,
    role,
    states: [...states],
    issues: [...issues],
    controls: nodes.length,
    viewport: innerWidth + "x" + innerHeight,
    scroll: document.documentElement.scrollHeight > innerHeight,
  };
}

export async function watchScreens(page, engine) {
  if (!enabled) return;
  const folder = join(process.env.PI_UI_FOLDER, "web", randomUUID());
  await mkdir(folder, { recursive: true });
  await page.exposeFunction("piDialog", async (key) => {
    if (/^confirm:[a-z]+:[0-9]+$/.test(key))
      await writeFile(
        join(folder, randomUUID() + ".json"),
        JSON.stringify({ dialog: key, engine, viewport: process.env.WEB_SIZE }),
      );
  });
  const seen = new Set();
  let queue = Promise.resolve();
  const origin = "http://127.0.0.1:5173/admin";
  async function observe() {
    if (page.url() !== origin || page.isClosed()) return;
    try {
      const info = await page.evaluate(inspect);
      if (!info || !/^[a-zA-Z]+$/.test(info.section)) return;
      const key = [
        info.section,
        info.viewport,
        info.panel,
        info.role,
        info.states.join(","),
      ].join("/");
      if (seen.has(key)) return;
      seen.add(key);
      const base = join(folder, String(seen.size));
      const business = [
        "appointments",
        "clinical",
        "patients",
        "access",
        "services",
        "categories",
        "reports",
        "schedule",
        "billing",
        "inbox",
        "members",
      ];
      // Never capture credential/MFA, invitation, staff or recovery surfaces.
      if (business.includes(info.section) && !info.states.includes("loading")) {
        const png = await page.screenshot({
          timeout: 2500,
          mask: [
            page.locator(
              "aside,code,canvas,[type=password],input[autocomplete=one-time-code]",
            ),
          ],
        });
        const current = await page.evaluate(inspect);
        if (
          current?.section === info.section &&
          current?.panel === info.panel &&
          page.url() === origin
        )
          await writeFile(base + ".png", png);
      }
      await writeFile(base + ".json", JSON.stringify({ ...info, engine }));
    } catch {
      if (!page.isClosed()) console.warn("UI audit observation incomplete");
    }
  }
  // Explicit checkpoints wait behind any mutation already being measured.
  await page.exposeFunction("piInspect", () => {
    queue = queue.then(observe);
    return queue;
  });
  await page.addInitScript(() => {
    let waiting = false;
    new MutationObserver(() => {
      if (waiting) return;
      waiting = true;
      setTimeout(() => {
        waiting = false;
        void window.piInspect();
      }, 32);
    }).observe(document, {
      subtree: true,
      attributes: true,
      childList: true,
      characterData: true,
    });
  });
}
