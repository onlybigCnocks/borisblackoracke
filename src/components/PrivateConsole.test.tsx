import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PrivateConsole from "./PrivateConsole";
const identity = vi.hoisted(() => ({ capability: false, token: "test-session", fail: false }));
vi.mock("@/lib/auth", () => ({ getSavedToken: () => identity.token, authHeaders: () => ({ Authorization: `Bearer ${identity.token}` }), apiGetMe: async () => { if (identity.fail) throw new Error("offline"); return { user: { capabilities: { private_console: identity.capability } } }; } }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); identity.capability = false; identity.fail = false; });
it("keeps private controls absent without authoritative permission", async () => {
  const request = vi.fn(); vi.stubGlobal("fetch", request);
  await act(async () => { render(<PrivateConsole />); });
  expect(screen.queryByRole("button")).not.toBeInTheDocument(); expect(request).not.toHaveBeenCalled();
});
it("sets the authenticated cookie session before mounting private assets and revokes the frame", async () => {
  identity.capability = true;
  const request = vi.fn().mockResolvedValue(new Response("{}", { status: 200 })); vi.stubGlobal("fetch", request);
  await act(async () => { render(<PrivateConsole />); });
  expect(screen.queryByTitle("Private console")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Private console" }));
  const frame = await screen.findByTitle("Private console");
  expect(frame).toHaveAttribute("src", "https://api.black-oracle.com/api/private-admin/");
  expect(request).toHaveBeenCalledWith("https://api.black-oracle.com/api/private-admin/session", expect.objectContaining({ method: "POST", credentials: "include", headers: { Authorization: "Bearer test-session" }, cache: "no-store" }));
  identity.capability = false; await act(async () => { window.dispatchEvent(new Event("boris-auth-change")); });
  expect(screen.queryByTitle("Private console")).not.toBeInTheDocument();
});
it("does not mount assets after a rejected session", async () => {
  identity.capability = true; vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 403 })));
  await act(async () => { render(<PrivateConsole />); }); fireEvent.click(screen.getByRole("button", { name: "Private console" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Private console unavailable");
  expect(screen.queryByTitle("Private console")).not.toBeInTheDocument();
});
