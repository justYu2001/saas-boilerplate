"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { useTheme } from "next-themes";
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
  type RefObject,
} from "react";

import { env } from "@/env";
import { cn } from "@/lib/utils";

export interface TurnstileChallengeHandle {
  /**
   * Runs a fresh challenge and resolves with its token.
   *
   * Tokens are single-use, so every request that needs one calls this again
   * rather than reusing a previous answer. Rejects when the challenge errors,
   * expires, or times out waiting for the visitor — the caller decides what to
   * tell them.
   */
  getToken: () => Promise<string>;
}

interface TurnstileChallengeProps {
  ref: Ref<TurnstileChallengeHandle>;
  className?: string;
}

interface PendingChallenge {
  resolve: (token: string) => void;
  reject: (reason: Error) => void;
}

type Outcome = { token: string } | { error: Error };

/** Hands the outcome to whoever is waiting, at most once. */
const settlePending = (
  pendingRef: RefObject<PendingChallenge | null>,
  outcome: Outcome,
) => {
  const pending = pendingRef.current;
  pendingRef.current = null;

  if (!pending) return;

  if ("token" in outcome) {
    pending.resolve(outcome.token);
    return;
  }

  pending.reject(outcome.error);
};

/**
 * Cloudflare Turnstile, run on demand rather than on page load.
 *
 * `execution: "execute"` keeps the widget idle until {@link
 * TurnstileChallengeHandle.getToken} is called — i.e. until the visitor
 * actually asks for a code — so merely opening the login page sends nothing to
 * Cloudflare. `appearance: "interaction-only"` keeps it invisible for the
 * common case where Cloudflare is satisfied without a click; the checkbox only
 * appears, in place, for visitors it wants to look at more closely.
 *
 * The widget's own callbacks are the source of truth for the outcome. The
 * library's `getResponsePromise` was not used because it rejects immediately
 * when no token exists yet, which is exactly the state an interactive
 * challenge spends most of its life in.
 */
export const TurnstileChallenge = ({
  ref,
  className,
}: TurnstileChallengeProps) => {
  const { resolvedTheme } = useTheme();
  const widgetRef = useRef<TurnstileInstance>(null);
  const pendingRef = useRef<PendingChallenge | null>(null);
  /*
   * Whether Cloudflare has asked the visitor to interact. Until then the
   * widget is a zero-size box that still occupies a slot in the parent's
   * layout, so it is exposed as `data-interactive` for the parent to collapse
   * whatever spacing it gives that slot.
   */
  const [isInteractive, setIsInteractive] = useState(false);

  const settle = (outcome: Outcome) => settlePending(pendingRef, outcome);

  /*
   * Built once (empty deps): it reaches everything through refs, so there is
   * nothing to go stale. Stability matters because a caller may hold the
   * handle in state through a callback ref — a new object every render would
   * set that state every render.
   */
  useImperativeHandle(
    ref,
    () => ({
      getToken: () => {
        const widget = widgetRef.current;

        if (!widget) {
          return Promise.reject(new Error("Turnstile has not loaded yet."));
        }

        // A newer request wins; the older caller is told it was superseded
        // rather than being left waiting on a token that will go elsewhere.
        settlePending(pendingRef, {
          error: new Error("Superseded by a newer challenge."),
        });

        // A fresh challenge starts invisible; it reports again if it needs
        // the visitor this time too.
        setIsInteractive(false);

        return new Promise<string>((resolve, reject) => {
          pendingRef.current = { resolve, reject };
          // `reset` discards the spent token from the previous send; `execute`
          // then runs a new challenge against the cleared widget.
          widget.reset();
          widget.execute();
        });
      },
    }),
    [],
  );

  // Nobody is left to read a token once the form is gone.
  useEffect(
    () => () => {
      pendingRef.current?.reject(new Error("Turnstile was unmounted."));
      pendingRef.current = null;
    },
    [],
  );

  return (
    <Turnstile
      ref={widgetRef}
      siteKey={env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
      data-interactive={isInteractive || undefined}
      className={cn("flex justify-center", className)}
      options={{
        execution: "execute",
        appearance: "interaction-only",
        size: "flexible",
        theme: resolvedTheme === "dark" ? "dark" : "light",
        // The token travels in a header; a hidden `cf-turnstile-response`
        // input would only sit in the form unread.
        responseField: false,
      }}
      onBeforeInteractive={() => setIsInteractive(true)}
      onSuccess={(token) => settle({ token })}
      onError={() => settle({ error: new Error("Turnstile errored.") })}
      onExpire={() => settle({ error: new Error("Turnstile token expired.") })}
      onTimeout={() =>
        settle({ error: new Error("Turnstile challenge timed out.") })
      }
    />
  );
};
