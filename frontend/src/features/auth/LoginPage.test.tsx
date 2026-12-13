import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { Toaster, toast } from "../../components/ui/Toast";
import { LoginPage } from "./LoginPage";

describe("LoginPage", () => {
  afterEach(() => {
    toast.clear();
  });

  it("submits credentials and toggles password visibility", async () => {
    const onLogin = vi.fn().mockResolvedValue(undefined);
    render(
      <>
        <Toaster />
        <LoginPage onLogin={onLogin} />
      </>,
    );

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

  it("shows stacked toast warning and disables Sign In with countdown when rate-limited", async () => {
    const onLogin = vi
      .fn()
      .mockRejectedValue(
        new ApiError(
          429,
          "ACCOUNT_LOCKED",
          "too many failed login attempts; try again in 15 minutes",
          { retry_after_seconds: 900 },
          900,
        ),
      );
    render(
      <>
        <Toaster />
        <LoginPage onLogin={onLogin} />
      </>,
    );

    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrongpass" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    expect(await screen.findByText("Sign-in temporarily restricted")).toBeInTheDocument();
    expect(screen.getByText(/Try again in 15 minutes/i)).toBeInTheDocument();

    const submitBtn = screen.getByRole("button", { name: /Try again in 15m/i });
    expect(submitBtn).toBeDisabled();
  });
});
