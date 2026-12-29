"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { BackIcon, InfoIcon } from "@/components/icons";
import { useSavedTheme } from "@/hooks/useOnDevice";
import { focusArrival } from "@/lib/focusArrival";
import { loadPage } from "@/lib/loadPage";
import { enterRoom, leaveRoom } from "@/lib/online/places";
import { CODE_LENGTH, MAX_PLAYER_NAME, MAX_ROOM_NAME } from "@/lib/online/protocol";
import { ROOM_ERRORS, noticeText, typedCode } from "@/lib/online/roomText";
import { loadSavedRoom, saveRoom } from "@/lib/online/savedRoom";
import { HOME_URL, finishResuming } from "@/lib/savedGame";
import { CupBehind } from "./CupBehind";
import { OnlineShell } from "./OnlineShell";

const TABS = [
  ["join", "Entrar numa sala"],
  ["create", "Criar uma sala"],
] as const;

/** Joining a room or creating one. `link` is what came in the address. */
export function EntryScreen({ link }: { link: URLSearchParams }) {
  const [theme] = useSavedTheme();
  const router = useRouter();
  const linked = typedCode(link.get("codigo") ?? "");
  const [tab, setTab] = useState<"join" | "create">("join");
  const [code, setCode] = useState(linked);
  const [name, setName] = useState(() => loadSavedRoom().name);
  const [roomName, setRoomName] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(() => noticeText(link.get("aviso")));
  const busy = useRef(false);
  const id = useId();
  /** The link is of the room this phone is in. */
  const [already] = useState(() => linked.length === CODE_LENGTH && linked === loadSavedRoom().code);

  useEffect(() => {
    if (already) router.replace("/sala");
  }, [already, router]);

  useEffect(() => router.prefetch("/sala"), [router]);
  useEffect(finishResuming, []);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => focusArrival(title.current), []);

  const creating = tab === "create";
  const wrongCode = error === ROOM_ERRORS["room-not-found"];
  const wrongName = error === ROOM_ERRORS["name-taken"];
  const ready = Boolean(name.trim() && (creating ? roomName.trim() : code.length === CODE_LENGTH));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy.current || !ready) return;
    busy.current = true;
    setSending(true);
    setError(null);
    const playerName = name.trim();
    const answer = creating
      ? await enterRoom("/api/rooms", { roomName: roomName.trim(), playerName })
      : await enterRoom(`/api/rooms/${code}/join`, { playerName });
    if ("error" in answer) {
      busy.current = false;
      setSending(false);
      setError(ROOM_ERRORS[answer.error]);
      return;
    }
    // Blocked until the page changes, so that one tap can't become two rooms.
    const before = loadSavedRoom().code;
    saveRoom({ name: playerName, code: answer.view.code });
    if (before && before !== answer.view.code) leaveRoom(before);
    router.replace("/sala");
  };

  const edit = (set: (value: string) => void) => (value: string) => {
    set(value);
    setError(null);
  };

  const failure = error && (
    <p id={`${id}-error`} role="alert" className="entry-error">
      <InfoIcon />
      {error}
    </p>
  );

  if (already) return <OnlineShell theme={theme} />;

  return (
    <OnlineShell theme={theme}>
      <CupBehind theme={theme} lower={Boolean(error)} />
      <div className="frame">
        <div className="column entry">
          <header className="header">
            <button
              type="button"
              className="icon-button back"
              aria-label="Voltar para o início"
              onClick={() => loadPage(HOME_URL, { replace: true })}
            >
              <BackIcon />
            </button>
          </header>
          <main>
            <h1 ref={title} className="title" tabIndex={-1}>
              Jogar online
            </h1>
            <div className="entry-tabs" role="group" aria-label="Entrar ou criar sala">
              {TABS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className="entry-tab"
                  aria-pressed={tab === value}
                  onClick={() => edit(() => setTab(value))("")}
                >
                  {label}
                </button>
              ))}
            </div>
            <form onSubmit={submit} autoComplete="off">
              {creating ? (
                <label className="field">
                  Nome da sala
                  <input
                    value={roomName}
                    onChange={(event) => edit(setRoomName)(event.target.value)}
                    maxLength={MAX_ROOM_NAME}
                    placeholder="Sexta do perudo"
                  />
                </label>
              ) : (
                <div className="code">
                  <label htmlFor={`${id}-code`}>Código da sala</label>
                  <div className="code-field" data-wrong={wrongCode || undefined}>
                    {Array.from({ length: CODE_LENGTH }, (_, i) => (
                      <span
                        key={i}
                        className="code-box"
                        data-next={i === Math.min(code.length, CODE_LENGTH - 1) || undefined}
                        aria-hidden="true"
                      >
                        {code[i]}
                      </span>
                    ))}
                    {/* No maxLength: what is pasted is cleaned before it is cut. */}
                    <input
                      id={`${id}-code`}
                      value={code}
                      onChange={(event) => edit(setCode)(typedCode(event.target.value))}
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      aria-invalid={wrongCode || undefined}
                      aria-describedby={wrongCode ? `${id}-error` : undefined}
                    />
                  </div>
                  {failure}
                </div>
              )}
              <label className="field">
                Seu nome
                <input
                  value={name}
                  onChange={(event) => edit(setName)(event.target.value)}
                  maxLength={MAX_PLAYER_NAME}
                  placeholder="Como a mesa chama você"
                  aria-invalid={wrongName || undefined}
                  aria-describedby={wrongName ? `${id}-error` : undefined}
                />
              </label>
              {creating && failure}
              <button type="submit" className="button primary" disabled={!ready} aria-disabled={sending || undefined}>
                {creating ? "Criar sala" : "Entrar na sala"}
              </button>
            </form>
          </main>
        </div>
      </div>
    </OnlineShell>
  );
}
