import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { LanguageProvider, LanguageToggle, useI18n } from "./i18n";

function SampleConsumer() {
  const { locale, t } = useI18n();
  return (
    <div>
      <span data-testid="locale">{locale}</span>
      <span data-testid="heading">{t("cal.countingLines")}</span>
      <span data-testid="interpolated">{t("cal.points", { count: 4 })}</span>
      <LanguageToggle />
    </div>
  );
}

describe("i18n LanguageProvider & LanguageToggle", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("switches between EN and ID and persists choice to localStorage", () => {
    render(
      <LanguageProvider>
        <SampleConsumer />
      </LanguageProvider>,
    );

    expect(screen.getByTestId("locale").textContent).toBe("en");
    expect(screen.getByTestId("heading").textContent).toBe("Counting Lines");
    expect(screen.getByTestId("interpolated").textContent).toBe("4 points");

    fireEvent.click(screen.getByRole("button", { name: /^id$/i }));

    expect(screen.getByTestId("locale").textContent).toBe("id");
    expect(screen.getByTestId("heading").textContent).toBe("Garis Hitung");
    expect(screen.getByTestId("interpolated").textContent).toBe("4 titik");
    expect(window.localStorage.getItem("go-detector-lang")).toBe("id");
  });

  it("restores persisted Indonesian locale on initial mount", () => {
    window.localStorage.setItem("go-detector-lang", "id");

    render(
      <LanguageProvider>
        <SampleConsumer />
      </LanguageProvider>,
    );

    expect(screen.getByTestId("locale").textContent).toBe("id");
    expect(screen.getByTestId("heading").textContent).toBe("Garis Hitung");
  });
});
