// Окно «Сообщение»: текст на экран пользователям (msg). Одному сеансу, выбранным
// или всем видимым в списке. Последние тексты хранит backend (до 5).
import { api } from "../bridge";
import { icons } from "./icons";
import { toast } from "./toast";

export interface MessageTarget {
  sid: number;
  name: string;
  server: string;
}

const MAX_LEN = 255; // как MESSAGE_MAX в backend/actions.py
const TIMES: { sec: number; label: string }[] = [
  { sec: 60, label: "1 мин" },
  { sec: 300, label: "5 мин" },
  { sec: 1800, label: "30 мин" },
  { sec: 28800, label: "8 ч" },
];

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
}

/**
 * targets — кому; subject — подпись «кому» в окне (HTML не допускается).
 * onDone вызывается после отправки (например, снять выделение).
 */
export async function openMessageDialog(targets: MessageTarget[], subject: string, onDone?: () => void): Promise<void> {
  if (targets.length === 0) return;
  const recent = await api.getRecentMessages().catch(() => [] as string[]);
  const many = targets.length > 1;

  const ov = document.createElement("div");
  ov.className = "overlay overlay-top open";
  ov.innerHTML = `
    <div class="modal msg-modal" role="dialog" aria-modal="true" aria-labelledby="msgTitle">
      <div class="m-head"><div class="m-ic accent" aria-hidden="true">${icons.message}</div><h2 id="msgTitle">Сообщение на экран</h2></div>
      <div class="m-body">
        <p class="msg-to">Кому: <b>${esc(subject)}</b></p>
        <textarea class="txt msg-text" data-text rows="4" maxlength="${MAX_LEN}" placeholder="Текст сообщения"></textarea>
        <div class="msg-meta"><span data-len>0 / ${MAX_LEN}</span></div>
        ${recent.length ? `<div class="msg-recent"><span class="msg-label">Недавние:</span>${recent.map((m, i) =>
          `<button class="msg-chip" data-recent="${i}" title="${esc(m)}">${esc(m)}</button>`).join("")}</div>` : ""}
        <div class="msg-time" role="group" aria-label="Сколько показывать">
          <span class="msg-label">Показывать:</span>
          ${TIMES.map((t) => `<button class="msg-tg${t.sec === 300 ? " on" : ""}" data-sec="${t.sec}">${t.label}</button>`).join("")}
        </div>
        <div class="warnline">${icons.alert}<span>Пользователь увидит окно «Сообщение от администратора» с кнопкой OK.${many ? ` Сообщение получат ${targets.length} сеансов.` : ""}</span></div>
      </div>
      <div class="m-foot"><button class="mbtn" data-c>Отмена</button><button class="mbtn primary" data-ok disabled>Отправить</button></div>
    </div>`;
  document.body.appendChild(ov);

  const text = ov.querySelector<HTMLTextAreaElement>("[data-text]")!;
  const ok = ov.querySelector<HTMLButtonElement>("[data-ok]")!;
  const len = ov.querySelector<HTMLElement>("[data-len]")!;
  let seconds = 300;

  const sync = () => {
    len.textContent = `${text.value.length} / ${MAX_LEN}`;
    ok.disabled = !text.value.trim();
  };
  const close = () => { ov.remove(); document.removeEventListener("keydown", onKey, true); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); close(); }
    else if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !ok.disabled) { e.preventDefault(); send(); }
  };

  const send = async () => {
    const body = text.value.trim();
    if (!body) return;
    ok.disabled = true;
    ok.textContent = "Отправка…";
    let sent = 0;
    const errors: string[] = [];
    for (const t of targets) {
      const res = await api.sendMessage(t.sid, body, t.server, seconds, t.name);
      res.ok ? sent++ : errors.push(res.message);
    }
    close();
    if (!many) toast(errors[0] ?? `Сообщение для ${targets[0].name} отправлено`, errors.length ? "err" : "ok");
    else toast(`Отправлено: ${sent} из ${targets.length}${errors.length ? `. Первая ошибка: ${errors[0]}` : ""}`, errors.length ? "err" : "ok");
    onDone?.();
  };

  text.addEventListener("input", sync);
  ov.querySelectorAll<HTMLElement>("[data-recent]").forEach((b) => b.addEventListener("click", () => {
    text.value = recent[Number(b.dataset.recent)] ?? "";
    sync(); text.focus();
  }));
  ov.querySelectorAll<HTMLElement>("[data-sec]").forEach((b) => b.addEventListener("click", () => {
    seconds = Number(b.dataset.sec);
    ov.querySelectorAll(".msg-tg").forEach((x) => x.classList.toggle("on", x === b));
  }));
  ov.querySelector("[data-c]")!.addEventListener("click", close);
  ok.addEventListener("click", send);
  ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
  document.addEventListener("keydown", onKey, true);
  text.focus();
}
