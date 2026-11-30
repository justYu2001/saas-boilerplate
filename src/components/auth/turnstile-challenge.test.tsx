import type {
  TurnstileInstance,
  TurnstileProps,
} from "@marsidev/react-turnstile";
import { act, render } from "@testing-library/react";
import { createRef, useImperativeHandle, type Ref } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  TurnstileChallenge,
  type TurnstileChallengeHandle,
} from "./turnstile-challenge";

const { widget, latestProps } = vi.hoisted(() => {
  const latestProps: { current?: TurnstileProps } = {};

  return { widget: { reset: vi.fn(), execute: vi.fn() }, latestProps };
});

/*
 * The real component injects Cloudflare's script, which jsdom cannot run. The
 * stand-in records the props it was given — so a test can fire the callbacks
 * Cloudflare would — and exposes the two instance methods the wrapper drives.
 */
vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: ({
    ref,
    ...props
  }: TurnstileProps & { ref?: Ref<TurnstileInstance> }) => {
    latestProps.current = props;
    // A partial `TurnstileInstance`: only the methods the wrapper calls. The
    // cast is confined to this test double; a missing method would surface as
    // a "not a function" failure in the test that needs it.
    useImperativeHandle(ref, () => widget as unknown as TurnstileInstance);

    return null;
  },
}));

const props = () => {
  if (!latestProps.current) throw new Error("Turnstile was never rendered.");

  return latestProps.current;
};

const renderChallenge = () => {
  const ref = createRef<TurnstileChallengeHandle>();
  render(<TurnstileChallenge ref={ref} />);

  if (!ref.current) throw new Error("Handle was not attached.");

  return ref.current;
};

beforeEach(() => {
  latestProps.current = undefined;
});

describe("TurnstileChallenge", () => {
  it("should stay idle until a token is asked for", () => {
    renderChallenge();

    expect(props().options).toMatchObject({
      execution: "execute",
      appearance: "interaction-only",
    });
    expect(widget.execute).not.toHaveBeenCalled();
  });

  it("should run a fresh challenge and resolve with its token", async () => {
    const handle = renderChallenge();

    const token = handle.getToken();
    act(() => props().onSuccess?.("token-1"));

    await expect(token).resolves.toBe("token-1");
    expect(widget.reset).toHaveBeenCalledTimes(1);
    expect(widget.execute).toHaveBeenCalledTimes(1);
  });

  it("should reset before executing so a spent token is never reused", () => {
    const handle = renderChallenge();

    // Never settled; unmounting rejects it, which is expected and ignored.
    handle.getToken().catch(() => undefined);

    expect(widget.reset.mock.invocationCallOrder[0]).toBeLessThan(
      widget.execute.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it.each([
    ["errors", () => props().onError?.("300030")],
    ["expires", () => props().onExpire?.("stale-token")],
    ["times out", () => props().onTimeout?.()],
  ])("should reject when the challenge %s", async (_, fire) => {
    const handle = renderChallenge();

    const token = handle.getToken();
    act(fire);

    await expect(token).rejects.toThrow();
  });

  it("should tell an earlier caller it was superseded by a newer request", async () => {
    const handle = renderChallenge();

    const first = handle.getToken();
    const second = handle.getToken();
    act(() => props().onSuccess?.("token-2"));

    await expect(first).rejects.toThrow(/superseded/i);
    await expect(second).resolves.toBe("token-2");
  });

  it("should ignore a stray success when nobody is waiting", () => {
    renderChallenge();

    expect(() => act(() => props().onSuccess?.("unasked"))).not.toThrow();
  });
});
