"use client";

import { Dialog } from "@base-ui/react/dialog";
import { MessageCircleQuestion, ThumbsDown, ThumbsUp, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Markdown } from "./markdown";

type Source = { slug: string; title: string };
type Exchange = {
  /** The log's entry, when there is one to mark. */
  id?: string;
  useful?: boolean;
  question: string;
  answer: string;
  answered: boolean;
  sources: Source[];
};
type Failure = "LIMIT_PERSON" | "LIMIT_TOTAL" | "UNAVAILABLE";

/** The route's limits for what came before. */
const HISTORY = 3;
const LONGEST = 4000;

/** The floating button and its chat. The conversation lasts until the chat is closed. */
export function Assistant() {
  const t = useTranslations("Assistant");
  const [open, setOpen] = useState(false);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState<string>();
  const [failure, setFailure] = useState<Failure>();
  // Counts conversations, so an answer to one that was closed is dropped.
  const conversation = useRef(0);
  const end = useRef<HTMLDivElement>(null);

  // In braces: scrollIntoView may return a promise, which React would take for a clean-up.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [exchanges, asking, failure, open]);

  function close() {
    conversation.current += 1;
    setOpen(false);
    setExchanges([]);
    setQuestion("");
    setAsking(undefined);
    setFailure(undefined);
  }

  // On a phone the chat hides the page, so following a link puts it away, without ending it.
  function followed() {
    if (window.matchMedia("(max-width: 767px)").matches) setOpen(false);
  }

  async function mark(id: string, useful: boolean) {
    const response = await fetch("/api/help/chat/mark", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, useful }),
    }).catch(() => undefined);
    // Shown as marked only once it is.
    if (response?.ok) setExchanges((all) => all.map((one) => (one.id === id ? { ...one, useful } : one)));
  }

  async function ask(event: FormEvent) {
    event.preventDefault();
    const text = question.trim();
    if (!text || asking) return;
    const asked = conversation.current;
    setAsking(text);
    setQuestion("");
    setFailure(undefined);

    const history = exchanges.slice(-HISTORY).flatMap((exchange) => [
      { role: "user", content: exchange.question },
      { role: "assistant", content: exchange.answer.slice(0, LONGEST) },
    ]);
    const response = await fetch("/api/help/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: text, history }),
    }).catch(() => undefined);
    const body = await response?.json().catch(() => undefined);
    if (asked !== conversation.current) return;

    setAsking(undefined);
    if (response?.ok && body) return setExchanges((before) => [...before, { question: text, ...body }]);
    setFailure(body?.code === "LIMIT_PERSON" || body?.code === "LIMIT_TOTAL" ? body.code : "UNAVAILABLE");
    // So it can be sent again, unless something else was typed meanwhile.
    setQuestion((typed) => typed || text);
  }

  const mine = "ml-8 self-end rounded-lg bg-primary px-3 py-2 whitespace-pre-wrap break-words text-primary-foreground";

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
      modal={false}
      disablePointerDismissal
    >
      <Dialog.Trigger
        render={<Button size="icon" />}
        className="fixed right-4 bottom-4 z-30 size-12 rounded-full shadow-lg"
        aria-label={t("open")}
        title={t("open")}
      >
        <MessageCircleQuestion aria-hidden className="size-6" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Popup className="fixed inset-x-0 bottom-0 z-40 flex h-[85dvh] flex-col border-t bg-background text-sm shadow-2xl md:inset-x-auto md:right-4 md:bottom-4 md:h-[36rem] md:max-h-[calc(100dvh-5rem)] md:w-96 md:rounded-lg md:border">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-2">
            <Dialog.Title className="text-base font-bold">{t("title")}</Dialog.Title>
            <Dialog.Close render={<Button variant="ghost" size="icon" />} aria-label={t("close")} title={t("close")}>
              <X aria-hidden />
            </Dialog.Close>
          </div>
          <div role="log" aria-label={t("conversation")} className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
            <p className="text-muted-foreground">{t("intro")}</p>
            {exchanges.map((exchange, index) => (
              <div key={index} className="flex flex-col gap-3">
                <p className={mine}>{exchange.question}</p>
                <div className="surface flex flex-col gap-3 p-3">
                  <div onClick={(event) => (event.target as Element).closest("a") && followed()}>
                    <Markdown>{exchange.answer}</Markdown>
                  </div>
                  {exchange.sources.length > 0 && (
                    <div className="border-t pt-2">
                      <p className="font-semibold">{t(exchange.answered ? "sources" : "closest")}</p>
                      <ul>
                        {exchange.sources.map((source) => (
                          <li key={source.slug}>
                            <Link href={`/help/${source.slug}`} onClick={followed} className="link underline">
                              {source.title}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {exchange.id && (
                    <div className="flex justify-end gap-1">
                      {[true, false].map((useful) => (
                        <Button
                          key={String(useful)}
                          variant="ghost"
                          size="icon"
                          className="aria-pressed:bg-muted aria-pressed:text-primary"
                          aria-pressed={exchange.useful === useful}
                          aria-label={t(useful ? "useful" : "notUseful")}
                          title={t(useful ? "useful" : "notUseful")}
                          onClick={() => mark(exchange.id!, useful)}
                        >
                          {useful ? <ThumbsUp aria-hidden /> : <ThumbsDown aria-hidden />}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {asking && (
              <>
                <p className={mine}>{asking}</p>
                <p role="status" className="animate-pulse text-muted-foreground">
                  {t("thinking")}
                </p>
              </>
            )}
            {failure && (
              <p role="alert" className="surface p-3">
                {t(`failures.${failure}`)}{" "}
                <Link href="/help" onClick={followed} className="link underline">
                  {t("toHelp")}
                </Link>
              </p>
            )}
            <div ref={end} />
          </div>
          <form onSubmit={ask} className="flex flex-col gap-2 border-t p-3">
            <div className="flex gap-2">
              <Input
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                maxLength={500}
                aria-label={t("question")}
                placeholder={t("question")}
              />
              <Button type="submit" disabled={!question.trim() || Boolean(asking)}>
                {t("send")}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t("notice")}</p>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
