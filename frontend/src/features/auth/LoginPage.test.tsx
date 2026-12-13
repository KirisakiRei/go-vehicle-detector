import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { LoginPage } from "./LoginPage";

describe("LoginPage", () => {
  it("submits credentials and toggles password visibility", async () => {
    const onLogin = vi.fn().mockResolvedValue(undefined);
    render(<LoginPage onLogin={onLogin} />);

    const userInput = screen.getByLabelText("Username");
    const passInput = screen.getByLabelText("Password");
    const toggleBtn = screen.getByRole("button", { name: "Show password" });

    expect(passInput).toHaveAttribute("type", "password");
    fireEvent.click(toggleBtn);
    expect(passInput).toHaveAttribute("type", "text");

    fireEvent.change(userInput, { target: { value: "op_motor" } });
    fireEvent.change(passInput, { target: { value: "SecretPass123!" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledWith("op_motor", "SecretPass123!");
    });
  });

  it("shows lockout warning when API returns ACCOUNT_LOCKED", async () => {
    const onLogin = vi
      .fn()
      .mockRejectedValue(
        new ApiError(429, "ACCOUNT_LOCKED", "too many failed login attempts; retry in 15 minutes"),
      );
    render(<LoginPage onLogin={onLogin} />);

    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrongpass" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    expect(await screen.findByText("Sign-in temporarily restricted")).toBeInTheDocument();
    expect(screen.getByText(/retry in 15 minutes/i)).toBeInTheDocument();
  });
});
