import { test, expect } from "@playwright/test";

test("쉘터 아트, 수경 재배실과 주민 선택, 일시정지·도시 복귀", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator(".city-canvas canvas[data-camera]").waitFor();
  await page.getByRole("button", { name: "서린 안내 접기", exact: true }).click();
  const cityFocus = page.getByRole("button", { name: "선택 건물 중심", exact: true });
  await cityFocus.click();
  await expect(page.locator(".city-selection")).toContainText("하부 환승 쉘터");
  await page.getByRole("button", { name: "내부 보기", exact: true }).click();
  const view = page.getByTestId("building-view");
  const canvas = page.locator(".building-canvas");
  await expect(view).toHaveAttribute("data-ready", "true");
  await expect(canvas).toHaveAttribute("data-hydro-art", "refuge");
  await expect(canvas).toHaveAttribute(
    "data-district-rooms",
    "entry,generator,housing,hydro,infirmary,pump,repair,security,stores,workshop",
  );
  await page.getByText("층과 방", { exact: true }).click();
  await page.getByRole("button", { name: /기초 수경 재배실/ }).click();
  await expect(page.getByLabel("내부 선택 정보")).toContainText("ROOM / HYDRO");
  await page.getByText("층과 방", { exact: true }).click();
  await page.locator(".interior-lists summary").filter({ hasText: /현장 주민/ }).click();
  const residentButton = page.locator(".interior-lists details").nth(1).getByRole("button").first();
  await residentButton.click();
  await expect(page.getByLabel("내부 선택 정보")).toContainText("RESIDENT /");
  await page.getByRole("button", { name: "1배속", exact: true }).click();
  await expect.poll(async () => Number(await view.getAttribute("data-motion-ticks"))).toBeGreaterThan(0);
  await page.getByRole("button", { name: "일시정지", exact: true }).click();
  await expect(view).toHaveAttribute("data-paused", "true");
  await page.getByRole("button", { name: "오버레이 닫기", exact: true }).click();
  await expect(page.locator("[data-overlay]")).toHaveAttribute("data-overlay", "none");
  await page.getByRole("button", { name: "내부 보기", exact: true }).click();
  await expect(view).toHaveAttribute("data-ready", "true");
  await expect(canvas).toHaveAttribute("data-hydro-art", "refuge");
  expect(errors).toEqual([]);
});

test("수경 재배실 이미지에 실패해도 기존 도형으로 내부 입장 가능", async ({ page }) => {
  await page.route(/refuge-hydro-[^/]+\.webp/, (route) => route.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator(".city-canvas canvas[data-camera]").waitFor();
  await page.getByRole("button", { name: "서린 안내 접기", exact: true }).click();
  await page.getByRole("button", { name: "내부 보기", exact: true }).click();
  await expect(page.getByTestId("building-view")).toHaveAttribute("data-ready", "true");
  await expect(page.locator(".building-canvas")).toHaveAttribute("data-hydro-art", "default");
});
