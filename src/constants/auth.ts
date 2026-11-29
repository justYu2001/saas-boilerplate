import type { ComponentType, SVGProps } from "react";

import GoogleIcon from "@/components/icons/google-icon";
import { DASHBOARD_PATH } from "@/constants/dashboard";

export const LOGIN_CODE_LENGTH = 4;

export const LOGIN_CODE_TTL_MINUTES = 10;

/**
 * How long a freshly sent code must age before another can be requested.
 *
 * Short enough that a genuinely lost email isn't punished, long enough that
 * the inbox doesn't fill with codes that invalidate each other.
 */
export const LOGIN_RESEND_COOLDOWN_SECONDS = 30;

/**
 * How many wrong guesses one code tolerates before Better Auth discards it and
 * the user has to request another.
 *
 * This is the primary defence, not the rate limit below. A 4-digit code is one
 * of only 10,000, so what keeps it safe is that a given code dies after three
 * misses — an attacker gets three guesses per code they cannot see, not three
 * guesses per second against a code that stays valid for ten minutes.
 * Lengthening {@link LOGIN_CODE_LENGTH} is the lever to pull if that trade
 * isn't right for your product; raising this number is not.
 */
export const LOGIN_CODE_MAX_ATTEMPTS = 3;

/**
 * Server-side ceiling on how often one caller may ask for a code.
 *
 * The client cooldown in {@link LOGIN_RESEND_COOLDOWN_SECONDS} is a courtesy —
 * it survives neither a page reload nor a script. This is the version that
 * holds, and it exists to stop an inbox being used as a weapon rather than to
 * pace an honest user, so it is set a little looser than the cooldown.
 *
 * Better Auth stores these counters in memory by default, which means one
 * bucket per running instance. On a single container that is exact; behind
 * several it is only approximate, and a deployment that cares should move
 * `rateLimit.storage` to `"database"` or a shared secondary store.
 */
export const LOGIN_CODE_SEND_RATE_LIMIT = {
  windowSeconds: 60,
  maxRequests: 3,
} as const;

/**
 * Better Auth routes that require a Cloudflare Turnstile token, sent by the
 * client in {@link CAPTCHA_RESPONSE_HEADER}.
 *
 * Every route the email-OTP plugin exposes that sends an email, not just the
 * one the login form calls. The password-reset routes come with the plugin
 * whether or not the app uses them, and they would otherwise be an unguarded
 * side door for flooding a known address. The app never calls anything but
 * the first, so guarding the rest costs nothing. `request-email-change` is
 * also inert while `changeEmail` is off; it is listed so that turning it on
 * later can't open a gap.
 *
 * Paths are relative to Better Auth's base path (`/api/auth`). When upgrading
 * Better Auth, grep the plugin for new routes that call `sendVerificationOTP`.
 */
export const LOGIN_CAPTCHA_ENDPOINTS = [
  "/email-otp/send-verification-otp",
  "/email-otp/request-password-reset",
  "/forget-password/email-otp",
  "/email-otp/request-email-change",
] as const;

/** The request header Better Auth's `captcha` plugin reads the token from. */
export const CAPTCHA_RESPONSE_HEADER = "x-captcha-response";

/**
 * Where a successful login lands.
 *
 * Re-exported from {@link DASHBOARD_PATH} rather than spelled out, so moving
 * the app shell moves the redirect with it.
 */
export const LOGIN_REDIRECT_PATH = DASHBOARD_PATH;

/** The single authentication entry point every marketing CTA points at. */
export const LOGIN_PATH = "/login";

/**
 * The two marketing entrances into the product.
 *
 * Signed out, both lead to {@link LOGIN_PATH}, because there is only one page
 * to lead to: `disableSignUp` is left at its default in the Better Auth config,
 * so a first-time address gets an account on the way through the code flow and
 * no separate sign-up route exists. The pair is a copy decision, not a routing
 * one — returning and first-time visitors scan the header for different words,
 * and a lone "Log in" reads as members-only to someone who has never been
 * here, which turns them away from a door that would have let them in.
 *
 * Signed in, {@link AUTH_NAV_COPY.logIn} is dropped and
 * {@link AUTH_NAV_COPY.signUp} re-points at {@link LOGIN_REDIRECT_PATH}. The
 * label survives the state change because it never described the account, only
 * the intent: get me into the product. See `@/components/layout/navbar`.
 *
 * A fork that sets `disableSignUp: true` should reword
 * {@link AUTH_NAV_COPY.signUp} for its signed-out state; inviting a stranger to
 * get started is a lie once the send endpoint stops creating accounts.
 */
export const AUTH_NAV_COPY = {
  logIn: "Log in",
  signUp: "Get started",
} as const;

/**
 * How many times the One Tap prompt may be re-attempted before the client
 * gives up and reports through `onPromptNotification`.
 *
 * Lower than Better Auth's default of five. A retry only happens for reasons
 * the user did not choose — an explicit dismissal or a tap outside stops the
 * sequence immediately — but each one waits an exponentially longer delay, so
 * a high ceiling means a prompt that can still appear well over a minute after
 * the landing page settled. Two attempts covers the transient cases without
 * letting the prompt ambush someone who has started reading.
 */
export const ONE_TAP_MAX_PROMPT_ATTEMPTS = 2;

export interface OAuthProvider {
  /** Matches the key under `socialProviders` in the Better Auth config. */
  id: "google";
  /** Full button label. Google requires "Continue with Google" or similar. */
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/** Social providers offered on the login page, in display order. */
export const OAUTH_PROVIDERS: readonly OAuthProvider[] = [
  { id: "google", label: "Continue with Google", icon: GoogleIcon },
];

/**
 * Every user-facing string on the login page.
 *
 * Kept in one place so a fork can rebrand the surface without touching markup.
 */
export const LOGIN_COPY = {
  /*
   * Names both audiences on purpose. This page creates accounts as readily as
   * it opens them — see the note on {@link AUTH_NAV_COPY} — so a title that
   * addressed only returning users would be telling a first-time visitor they
   * were in the wrong place while quietly signing them up.
   */
  title: "Log in or create your account",
  subtitle: "New or returning, the same code gets you in.",
  dividerLabel: "or",
  emailLabel: "Email",
  emailPlaceholder: "you@domain.com",
  submit: "Continue with email",
  submitPending: "Sending code",
  helper: `We'll email you a ${LOGIN_CODE_LENGTH}-digit code. No password.`,
  sentTitle: "Check your inbox",
  sentBodyPrefix: `We sent a ${LOGIN_CODE_LENGTH}-digit code to `,
  sentBodySuffix: `. It expires in ${LOGIN_CODE_TTL_MINUTES} minutes.`,
  sentReset: "Use a different email",
  genericError: "We couldn't send that code. Try again in a moment.",
  /*
   * Shown when the Turnstile challenge itself fails or times out, before any
   * request for a code is made. Kept apart from `genericError` because the
   * remedy differs — the user can act on this one right away.
   */
  challengeError: "We couldn't confirm you're human. Try again.",
  codeLabel: `${LOGIN_CODE_LENGTH}-digit code`,
  verifySubmit: "Log in",
  verifySubmitPending: "Verifying",
  verifyError: "We couldn't verify that code. Try again in a moment.",
  resendPrompt: "Didn't get a code?",
  resendAction: "Resend code",
  resendPending: "Sending",
  /** Rests in the resend control for as long as the cooldown runs. */
  resendCooldown: (seconds: number) => `Resend in ${seconds}s`,
  /**
   * Announced to assistive technology only. Sighted users read the countdown
   * as the receipt; a countdown that ticks every second must never be a live
   * region, so the confirmation is delivered once, here.
   */
  resendSuccess: (seconds: number) =>
    `New code sent. You can request another in ${seconds} seconds.`,
} as const;
