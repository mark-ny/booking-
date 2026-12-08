import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
export async function browserCases(origin, inbox) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    const guest = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    const staff = await browser.newPage();
    const day = (n) =>
      new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    await guest.goto(origin + "/v/reeds-house");
    await guest.getByRole("link", { name: "Request a quote" }).first().click();
    assert.ok(
      await guest.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await guest.getByLabel("Your name").fill("Mobile Pilot Guest");
    await guest.getByLabel("Phone or email").fill("guest@example.test");
    await guest.getByLabel("Event type").fill("Reception");
    await guest.getByLabel("Number of guests").fill("30");
    await guest.getByLabel("Start · Nairobi").fill(day(60) + "T17:00");
    await guest.getByLabel("End · Nairobi").fill(day(60) + "T22:00");
    await guest.getByRole("button", { name: "Send enquiry" }).click();
    await expect(
      guest
        .getByRole("status")
        .or(guest.getByText(/Enquiry received\. The venue/))
        .first(),
    ).toBeVisible();
    await staff.goto(origin + "/staff");
    await staff.getByLabel("Invited email").fill("owner@example.test");
    await staff.getByRole("button", { name: "Email a sign-in code" }).click();
    await expect
      .poll(() => inbox.length, { timeout: 15000 })
      .toBeGreaterThan(0);
    const code = inbox.at(-1).match(/code is\s+(\d{6,10})/i)?.[1];
    assert.ok(code, "Local SMTP must receive the test sign-in code");
    await staff
      .getByLabel("Email address", { exact: true })
      .fill("owner@example.test");
    await staff.getByLabel("Email code").fill(code);
    await staff.getByRole("button", { name: "Sign in", exact: true }).click();
    await staff
      .getByRole("link", { name: "Mobile Pilot Guest · Reception" })
      .click();
    await staff.getByLabel("Optional extras").fill("Lighting | 250.50");
    await staff.getByLabel("Required deposit (KES)").fill("5000");
    await staff
      .getByLabel("Cancellation terms")
      .fill("Contact the venue team before cancelling.");
    await staff
      .getByLabel("Quote expiry · Nairobi", { exact: true })
      .fill(day(10) + "T18:00");
    await staff
      .getByRole("button", { name: "Issue quote", exact: true })
      .click();
    const link = await staff.getByLabel("Private quote link").inputValue();
    assert.ok(link.startsWith(origin + "/quote#"));
    await guest.goto(link);
    await expect(guest.getByText("quote held", { exact: true })).toBeVisible();
    const headers = (await guest.request.get(origin + "/quote")).headers();
    assert.match(headers["cache-control"], /no-store/);
    assert.match(headers["x-robots-tag"], /noindex/);
    await guest.getByLabel("M-Pesa reference").fill("FAKE000101");
    await guest.getByLabel("Amount paid (KES)").fill("5000");
    await guest.getByRole("button", { name: "Report payment" }).click();
    await expect(
      guest.getByText("Payment reported · awaiting staff verification"),
    ).toBeVisible();
    await expect(guest.getByText("confirmed", { exact: true })).toHaveCount(0);
    await staff.reload();
    await staff.getByLabel("Reference from venue ledger").fill("FAKE000101");
    await staff.getByLabel("Actual received (KES)").fill("5000");
    await staff
      .getByRole("button", { name: "Verify against venue records" })
      .click();
    await expect(staff.getByText("verified · KES 5,000")).toBeVisible();
    await staff
      .getByRole("button", { name: "Confirm verified booking" })
      .click();
    await expect(staff.locator("#booking .status").first()).toHaveText(
      "confirmed",
    );
    await guest.getByRole("button", { name: "Refresh quote status" }).click();
    await expect(guest.getByText("confirmed", { exact: true })).toBeVisible();
    await expect(guest.getByText("KES 30,250.50")).toBeVisible();
    const api = (data, headers = {}) =>
      guest.request.post(origin + "/api/action", {
        headers: { origin, ...headers },
        data,
      });
    assert.equal((await api({ action: "block" })).status(), 401);
    assert.equal((await api({ action: "view", token: "bad" })).status(), 422);
    assert.equal(
      (
        await api(
          { action: "view", token: "x".repeat(43) },
          { origin: "https://other.example" },
        )
      ).status(),
      403,
    );
    const duplicate = await api({
      action: "report",
      token: link.split("#")[1],
      reference: "FAKE000101",
      amount: "5000",
    });
    assert.equal(duplicate.status(), 409);
    let last;
    for (let i = 0; i < 17; i++)
      last = await api({ action: "enquire", slug: "reeds-house" });
    assert.equal(last.status(), 429);
    console.log(
      "PASS · Mobile enquiry, real Supabase email-code login, staff quote, private report, verification, confirmation and balance",
    );
    console.log(
      "PASS · Private headers, validation, rate limits, denied staff action, cross-origin request and duplicate receipt",
    );
  } finally {
    await browser.close();
  }
}
