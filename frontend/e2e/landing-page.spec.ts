import { expect, test } from "@playwright/test";

test("renewal home explains exchange and sends event creation to login", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "행사 네트워킹을 더 쉽고 재밌게" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "서로를 알아가는 세 단계" }),
  ).toBeVisible();
  await expect(page.getByText("행사 사례").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /데모 체험하기/ })).toHaveCount(
    0,
  );
  await expect(page.getByLabel("화면 테마")).toHaveCount(0);
  await page
    .getByRole("link", { name: "행사 관리", exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/organizer$/);
  await expect(
    page.getByRole("heading", { name: "로그인", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Google로 계속하기" }),
  ).toBeVisible();
});
