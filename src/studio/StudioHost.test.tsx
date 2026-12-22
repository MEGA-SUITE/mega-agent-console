import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { StudioHost } from "./StudioHost";
import { studioBus } from "./studioBus";

// jsdom has no WebGL, so this also covers the path taken by machines without it.
vi.mock("../components/ambient/useAmbientBus", () => ({
  useAmbientBus: () => ({ motionPref: "off", reducedMotion: true }),
  useAmbientSuspend: () => undefined,
}));

function Page() {
  return (
    <>
      <button type="button" onClick={(e) => studioBus.open("shop", e.currentTarget)}>View in 3D</button>
      <StudioHost />
    </>
  );
}

const setup = () => {
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  render(<Page />, { container: root });
  return root;
};
const openIt = async () => {
  const trigger = screen.getByRole("button", { name: "View in 3D" });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "3D Engineering Studio" });
  await waitFor(() => expect(dialog.dataset.phase).toBe("open"), { timeout: 8000 });
  return { trigger, dialog };
};
const gone = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

// The first import compiles three.js; on a busy machine that alone can exceed one test's time limit.
beforeAll(() => import("./StudioApp"), 60_000);
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(async () => {
  cleanup();
  act(() => studioBus.close());
  await new Promise((r) => setTimeout(r, 10));
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("StudioHost", () => {
  it("renders nothing until it is asked for", () => {
    setup();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the page mounted but inert, and explains a missing WebGL", async () => {
    const root = setup();
    const { trigger } = await openIt();
    expect(root).toHaveAttribute("inert");
    expect(trigger.isConnected).toBe(true);
    expect(await screen.findByRole("alert")).toHaveTextContent("Live 3D is not available here");
    expect(await screen.findByText("Manway cover and davit")).toBeInTheDocument();
  });

  it("leaves on Escape and gives focus back", async () => {
    const root = setup();
    const { trigger } = await openIt();
    fireEvent.keyDown(window, { key: "Escape" });
    await gone();
    expect(root).not.toHaveAttribute("inert");
    expect(document.documentElement).not.toHaveClass("studio-lock");
    expect(trigger).toHaveFocus();
  });

  it("leaves on the Exit button and can be opened again", async () => {
    setup();
    await openIt();
    fireEvent.click(await screen.findByRole("button", { name: /Exit studio/ }));
    await gone();
    await openIt();
  });

  it("stays open when reopened while the browser is still stepping back", async () => {
    setup();
    for (const wait of [0, 1, 3, 8]) {
      await openIt();
      fireEvent.keyDown(window, { key: "Escape" });
      await gone();
      await new Promise((r) => setTimeout(r, wait));
      await openIt();
      await act(() => new Promise((r) => setTimeout(r, 60)));
      expect(screen.queryByRole("dialog"), `reopened after ${wait} ms`).not.toBeNull();
      expect(history.state?.studio).toBe(studioBus.get()!.serial);
      fireEvent.keyDown(window, { key: "Escape" });
      await gone();
      await new Promise((r) => setTimeout(r, 60));
      expect(history.state?.studio).toBeUndefined();
    }
  });

  it("leaves on browser Back", async () => {
    setup();
    await openIt();
    act(() => window.dispatchEvent(new PopStateEvent("popstate")));
    await gone();
  });
});
