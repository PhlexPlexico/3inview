import type { OptionKey } from "../server/types/link_state";
//type OptionKey = "bg" | "screen" | "shell";

const OPTIONS: { key: OptionKey; label: string; hint: string }[] = [
  { key: "bg", label: "Page background", hint: "the area behind the console" },
  { key: "screen", label: "Touch screen", hint: "paints the bottom screen - handy as a chroma key" },
  { key: "shell", label: "Console shell", hint: "recolours the 3DS body" },
];

const byte = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");

function toPickerValue(v: string | null | undefined): string {
  const s = (v ?? "").trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(s)) return `#${[...s].map((c) => c + c).join("")}`;
  if (/^[0-9a-f]{4}$/.test(s)) return `#${[...s].map((c) => c + c).join("").slice(0, 6)}`;
  if (/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(s)) return `#${s.slice(0, 6)}`;

  // Anything else valid CSS: let the browser parse it and read it back as rgb().
  const probe = document.createElement("span");
  probe.style.display = "none";
  probe.style.color = (v ?? "").trim();
  document.body.append(probe);
  const m = getComputedStyle(probe).color.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  probe.remove();
  if (m) return `#${byte(+m[1]!)}${byte(+m[2]!)}${byte(+m[3]!)}`;
  return "#000000";
}

function paintedColour(value: string): string | undefined {
  const trimmedValue = value.trim();
  if (!trimmedValue || trimmedValue === "none" || trimmedValue === "transparent")
    return undefined;

  const probe = document.createElement("span");
  probe.style.color = trimmedValue;

  if (!probe.style.color)
    return undefined;

  document.body.append(probe);
  const computedProbe = getComputedStyle(probe).color.match(
    /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.%]+))?\s*\)/);
  probe.remove();

  if (computedProbe)
    return undefined;

  if (computedProbe[4] && parseFloat(computedProbe[4]) === 0)
    return undefined;

  return `#${byte(+computedProbe[1]!)}${byte(+computedProbe[2]!)}${byte(+computedProbe[3]!)}`;
}

const DEFAULT_ELEMENT: Record<OptionKey, string> = {
  bg: "body",
  screen: ".screen", // the skin's <rect class="screen">
  shell: ".shell",   // the skin's <rect class="shell">
};

const DEFAULT_FALLBACK: Record<OptionKey, string> = {
  bg: "#ffffff",     // a transparent page - white stands in for "no colour"
  screen: "#00ff00",
  shell: "#c6c6c6",  // neutral grey for the 3DS body
};

function cssDefaultColour(key: OptionKey): string {
  const el = document.querySelector(DEFAULT_ELEMENT[key]);
  if (el) {
    const prop = key === "bg" ? "background-color" : "fill";
    const painted = paintedColour(getComputedStyle(el).getPropertyValue(prop));
    if (painted) return painted;
  }
  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) {
        const text = rule.cssText ?? "";
        const decl = text.match(new RegExp(`--${key}\\s*:\\s*([^;}]+)`));
        if (decl) {
          const found = paintedColour(decl[1]!);
          if (found) return found;
        }
        const fb = text.match(new RegExp(`var\\(\\s*--${key}\\s*,\\s*([^)]+)\\)`));
        if (fb) {
          const found = paintedColour(fb[1]!);
          if (found) return found;
        }
      }
    } catch { /* cross-origin sheets throw; skip them */ }
  }
  return DEFAULT_FALLBACK[key];
}

const STYLE = `
#inview-options-button { position: fixed; top: 8px; right: 8px; z-index: 9998; font: 12px system-ui, sans-serif; background: #1d1d1f; color: #f2f2f2; border: 1px solid #48484a; border-radius: 8px; padding: 6px 10px; cursor: pointer; }
#inview-options-button:hover { background: #2c2c2e; }
#inview-options-panel { position: fixed; top: 42px; right: 8px; z-index: 9999; display: none; width: 250px; background: #1d1d1fee; color: #f2f2f2; font: 12px system-ui, sans-serif; border: 1px solid #48484a; border-radius: 10px; padding: 10px 12px; box-shadow: 0 8px 24px #0008; }
#inview-options-panel.open { display: block; }
#inview-options-panel h2 { margin: 0 0 4px; font-size: 13px; font-weight: 600; }
.inview-option { display: flex; align-items: center; gap: 8px; margin: 10px 0; }
.inview-option .name { flex: 1; line-height: 1.2; }
.inview-option .hint { display: block; color: #98989d; font-size: 10px; }
.inview-option input[type="color"] { inline-size: 34px; block-size: 22px; padding: 0; border: 1px solid #48484a; border-radius: 4px; background: none; cursor: pointer; }
.inview-option .clear { font: inherit; background: none; border: none; color: #98989d; cursor: pointer; padding: 2px 4px; }
.inview-option .clear:hover { color: #f2f2f2; }
#inview-options-panel .footer { display: flex; gap: 8px; margin-top: 10px; }
#inview-options-panel .footer button { flex: 1; font: inherit; background: #2c2c2e; color: #f2f2f2; border: 1px solid #48484a; border-radius: 6px; padding: 4px 0; cursor: pointer; }
#inview-options-panel .footer button:hover { background: #3a3a3c; }
`;

export function setupOptionsMenu(params: URLSearchParams, apply: () => void) {
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.append(style);

  const button = document.createElement("button");
  button.id = "inview-options-button";
  button.textContent = "⚙ Options";
  button.title = "Options";
  document.body.append(button);

  // What a picker should show: the URL parameter if there is one, otherwise
  // the page's default colour for that option.
  const pickerValueFor = (key: OptionKey): string =>
    params.has(key) ? toPickerValue(params.get(key)) : cssDefaultColour(key);

  const panel = document.createElement("div");
  panel.id = "inview-options-panel";

  const heading = document.createElement("h2");
  heading.textContent = "Options";
  panel.append(heading);

  const commit = () => {
    apply();
    // Keep the URL in sync so refresh/bookmark/OBS keep the same colours.
    history.replaceState(null, "", `${location.pathname}?${params.toString()}`);
  };

  const syncPickers = () => {
    for (const opt of OPTIONS) {
      const picker = panel.querySelector(`[data-key="${opt.key}"] input[type="color"]`) as HTMLInputElement;
      picker.value = pickerValueFor(opt.key);
    }
  };

  for (const opt of OPTIONS) {
    const row = document.createElement("label");
    row.className = "inview-option";
    row.dataset.key = opt.key;

    const name = document.createElement("span");
    name.className = "name";
    name.append(opt.label);
    const hint = document.createElement("span");
    hint.className = "hint";
    hint.textContent = opt.hint;
    name.append(hint);

    const picker = document.createElement("input");
    picker.type = "color";
    picker.value = pickerValueFor(opt.key);
    picker.title = `${opt.label} (?${opt.key}=)`;
    picker.addEventListener("input", () => {
      params.set(opt.key, picker.value);
      commit();
    });

    const clear = document.createElement("button");
    clear.className = "clear";
    clear.type = "button";
    clear.textContent = "✕";
    clear.title = "Remove this colour (fall back to the default)";
    clear.addEventListener("click", () => {
      params.delete(opt.key);
      picker.value = pickerValueFor(opt.key); // back to the page default
      commit();
    });

    row.append(name, picker, clear);
    panel.append(row);
  }

  const footer = document.createElement("div");
  footer.className = "footer";

  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = "Reset all";
  reset.title = "Clear every colour option";
  reset.addEventListener("click", () => {
    for (const opt of OPTIONS) params.delete(opt.key);
    syncPickers();
    commit();
  });

  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy link";
  copy.title = "Copy this page's URL, colours included";
  copy.addEventListener("click", () => {
    const done = (ok: boolean) => {
      copy.textContent = ok ? "Copied!" : "Copy failed";
      setTimeout(() => { copy.textContent = "Copy link"; }, 1500);
    };
    navigator.clipboard.writeText(location.href).then(
      () => done(true),
      () => done(false),
    );
  });

  footer.append(reset, copy);
  panel.append(footer);
  document.body.append(panel);

  button.addEventListener("click", () => {
    const open = panel.classList.toggle("open");
    if (open) syncPickers();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") panel.classList.remove("open");
  });
}
