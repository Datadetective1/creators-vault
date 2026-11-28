import { expect, test } from "@playwright/test";

/**
 * Public-surface checks. These run without any Supabase or Paddle
 * configuration, so they are the suite that guards a preview deployment.
 */

test("landing page shows the full story", async ({ page }) => {
  await page.goto("/");

  // Ravi's three lines are all present in the h1 at once — the animation only
  // changes which one is emphasised, so none of them may be missing from the
  // DOM at any point.
  const h1 = page.getByRole("heading", { level: 1 });
  for (const line of ["Content = $$$", "Content = Time", "Content = Brand"]) {
    await expect(h1).toContainText(line);
  }

  // Every section the pilot needs in order to explain itself.
  for (const heading of [
    "Why your business is at risk right now:",
    "The Solution",
    "Upload. Secure. Retrieve.",
    "All of this can live in your private library.",
    "One plan. 100 GB. ₹399/month.",
    "Questions creators ask first.",
  ]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }

  // One plan only: Creator, ₹399/month, 100 GB. No free storage tier.
  await expect(page.getByRole("heading", { name: "Creator", exact: true })).toBeVisible();
  await expect(page.getByTestId("creator-price")).toHaveText("₹399");
  await expect(page.getByText("/month", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Local currency may be shown at checkout outside India.").first()).toBeVisible();
  await expect(page.getByText("100 GB of private storage").first()).toBeVisible();
  const pricing = page.locator("#pricing");
  await expect(pricing.getByText(/Start free|5 GB|\$4|20 GB/)).toHaveCount(0);
  await expect(pricing.getByRole("heading", { name: "Free", exact: true })).toHaveCount(0);
});

test("/pricing is a real pricing page, linked from the nav and footer", async ({ page }) => {
  const response = await page.goto("/pricing");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(page.getByRole("heading", { level: 1, name: "One plan. 100 GB. ₹399/month." })).toBeVisible();
  await expect(page.getByTestId("creator-price")).toHaveText("₹399");
  await expect(page.getByText("/month", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("100 GB of private storage").first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText("$4");
  await expect(page.locator("main")).not.toContainText("Start free");
  await expect(page.getByRole("heading", { name: "How billing works" })).toBeVisible();
  await expect(page.locator("main a[href='/refunds']").first()).toBeVisible();
  await expect(page.locator("main a[href='/terms']").first()).toBeVisible();

  await page.goto("/");
  await expect(page.locator("footer").getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "/pricing");
  await expect(page.locator("header").getByRole("link", { name: "Pricing" }).first()).toHaveAttribute("href", "/pricing");
});

test.describe("policies", () => {
  const POLICIES = [
    { href: "/terms", link: "Terms of Service", heading: "Terms of Service" },
    { href: "/privacy", link: "Privacy Policy", heading: "Privacy Policy" },
    { href: "/refunds", link: "Refund Policy", heading: "Refund Policy" },
  ];

  for (const policy of POLICIES) {
    test(`${policy.href} is public and linked from the footer`, async ({ page }) => {
      await page.goto("/");
      const link = page.locator("footer").getByRole("link", { name: policy.link });
      await expect(link).toHaveAttribute("href", policy.href);
      // Under a parallel run a click can land before hydration, and the client
      // router then starts navigating late; give it realistic headroom.
      await link.click();
      await expect(page).toHaveURL(new RegExp(`${policy.href}$`), { timeout: 15_000 });
      await expect(page.getByRole("heading", { level: 1, name: policy.heading })).toBeVisible();

      // Every business detail is now confirmed: no placeholder may remain.
      const body = (await page.textContent("main")) ?? "";
      expect(body).not.toContain("[To be confirmed");
    });
  }

  test("sign-up links the Terms and Privacy Policy", async ({ page }) => {
    await page.goto("/signup");
    const agreement = page.getByText("By creating an account you agree to our");
    await expect(agreement.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/terms");
    await expect(agreement.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
  });

  test("refunds are 14 days and go through Paddle", async ({ page }) => {
    await page.goto("/refunds");
    await expect(page.getByRole("heading", { name: "1. Refund window" })).toBeVisible();
    await expect(page.getByText(/within 14 days of being charged/)).toBeVisible();
    await expect(page.getByRole("link", { name: "paddle.net" })).toHaveAttribute("href", "https://paddle.net");
  });

  test("Creator Lock is the public brand; the legal operator appears only on legal pages", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("footer")).toContainText("Creator Lock. All rights reserved.");
    expect((await page.textContent("body")) ?? "").not.toMatch(/CREATORLOCK LLC|MERIDIAN VERTEX/i);
    expect((await page.textContent("body")) ?? "").not.toContain("MacArthur");

    for (const href of ["/terms", "/privacy"]) {
      await page.goto(href);
      const main = (await page.textContent("main")) ?? "";
      expect(main).toContain("CREATORLOCK LLC");
      expect(main).not.toMatch(/MERIDIAN VERTEX/i);
      expect(main).toContain("Texas, United States");
      expect(main).toContain("817 S MacArthur Blvd, Ste 115 #1040, Coppell, TX 75019, USA");
    }

    await page.goto("/refunds");
    expect((await page.textContent("main")) ?? "").not.toContain("MacArthur");
  });

  test("each policy routes people to the right confirmed inbox", async ({ page }) => {
    const expectMail = async (address: string) =>
      expect(page.locator(`main a[href="mailto:${address}"]`).first()).toBeVisible();

    await page.goto("/terms");
    await expectMail("support@creatorlock.app");
    await expectMail("legal@creatorlock.app");
    await expectMail("billing@creatorlock.app");

    await page.goto("/privacy");
    await expectMail("privacy@creatorlock.app");
    await expectMail("security@creatorlock.app");

    await page.goto("/refunds");
    await expectMail("refunds@creatorlock.app");
    await expectMail("billing@creatorlock.app");

    await page.goto("/");
    const footer = page.locator("footer");
    await expect(footer.getByRole("link", { name: "Email support" })).toHaveAttribute("href", "mailto:support@creatorlock.app");
    await expect(footer.getByRole("link", { name: "Report a security issue" })).toHaveAttribute("href", "mailto:security@creatorlock.app");
  });

  test("security.txt points researchers at the security inbox", async ({ request }) => {
    const response = await request.get("/.well-known/security.txt");
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain("Contact: mailto:security@creatorlock.app");
  });

  test("the confirmed policy terms are published as final", async ({ page }) => {
    for (const href of ["/terms", "/privacy", "/refunds"]) {
      await page.goto(href);
      expect((await page.textContent("main")) ?? "").not.toContain("pending confirmation");
    }

    await page.goto("/terms");
    await expect(page.getByText(/at least 16 years old/)).toBeVisible();
    await expect(page.getByText(/at least 30 days before the new price applies/)).toBeVisible();
    await expect(page.getByText(/at least 30 days’ notice so you can download your files, and refund any unused prepaid period where applicable/)).toBeVisible();
    await expect(page.getByText(/the amount you paid us in the 12 months before it arose, or US\$50, whichever is greater/)).toBeVisible();
    await expect(page.getByText(/governed by the laws of the State of Texas, United States\./)).toBeVisible();

    await page.goto("/privacy");
    await expect(page.getByText(/delete your account data and files within 30 days/)).toBeVisible();
    await expect(page.getByText(/We will reply within 30 days/)).toBeVisible();
    await expect(page.getByText(/not intended for anyone under 16/)).toBeVisible();
  });
});

test("the retired 500 GB Pro tier is gone from the product", async ({ page }) => {
  await page.goto("/");
  const body = (await page.textContent("body")) ?? "";

  // Not merely hidden from the pricing section — removed from the plan model,
  // so it cannot reappear anywhere the definitions are read.
  expect(body).not.toContain("500 GB");
  expect(body).not.toMatch(/\bPro\b/);
});

test("Sovereign Security makes no unsupported legal claim", async ({ page }) => {
  await page.goto("/");
  const body = (await page.textContent("body")) ?? "";

  // The heading is Ravi's and stays.
  expect(body).toContain("Sovereign Security");

  // The paragraph under it is the factual replacement, exactly.
  expect(body).toContain(
    "Keep an independent copy of your content outside the social platforms where you publish it.",
  );
  expect(body).toContain(
    "Your archive is stored separately from your social accounts, helping you reduce dependence on platform policy changes, account restrictions, and unexpected takedowns.",
  );

  // None of the claims the product cannot substantiate may return.
  for (const forbidden of [
    "completely insulated",
    "unpredictable domestic laws",
    "regulatory overreach",
    "off-shore",
    "offshore",
    "independent jurisdiction",
  ]) {
    expect(body.toLowerCase()).not.toContain(forbidden.toLowerCase());
  }
});

test("hero carries Ravi's exact wording", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByText(
      "Secure your content from platform censorship and shifting regulations",
      { exact: true },
    ),
  ).toBeVisible();

  // Upload -> Secure -> Retrieve anytime, in order, as one process.
  const steps = page.locator("ol li").filter({ hasText: /^(Upload|Secure|Retrieve anytime)$/ });
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toHaveText("Upload");
  await expect(steps.nth(1)).toHaveText("Secure");
  await expect(steps.nth(2)).toHaveText("Retrieve anytime");
});

test("the risk and solution sections use the reviewed copy", async ({ page }) => {
  await page.goto("/");
  const body = (await page.textContent("body")) ?? "";

  for (const line of [
    "Your content is a vital business asset.",
    "You surrender exclusive ownership upon upload.",
    "Platform censorship and regulations can freeze you out instantly.",
    "You are one glitch away from losing everything.",
    "Sovereign Security",
    "On-Demand Freedom",
  ]) {
    expect(body).toContain(line);
  }
});

test("the confusing duplicate three-step explainer is gone", async ({ page }) => {
  await page.goto("/");
  const body = (await page.textContent("body")) ?? "";

  // The old headline and the phone-to-vault diagram it sat above both went;
  // the page must explain the flow exactly once.
  expect(body).not.toContain("Three steps. No technical setup.");
  expect(body).not.toContain("Choose your valuable content");
  expect(body).not.toContain("Upload to your private vault");

  // 01 / 02 / 03 paired with the right words, in the right order — a digit
  // appearing anywhere on the page is not evidence the labels survived.
  const cards = page.locator("#how-it-works article");
  await expect(cards).toHaveCount(3);
  for (const [index, [number, label]] of [
    ["01", "Upload"],
    ["02", "Secure"],
    ["03", "Retrieve"],
  ].entries()) {
    const card = cards.nth(index);
    await expect(card).toContainText(number!);
    await expect(card.getByRole("heading")).toHaveText(label!);
  }
});

test("no adoption metric is claimed anywhere", async ({ page }) => {
  await page.goto("/");
  const body = ((await page.textContent("body")) ?? "").toLowerCase();

  // We have no verified users. Nothing may imply otherwise.
  expect(body).not.toContain("thousands of");
  expect(body).not.toMatch(/join \d/);
  expect(body).not.toMatch(/\d+[,\d]*\+? (creators|users|customers) (already|trust|use)/);

  // The platform strip must disclaim affiliation rather than imply it.
  expect(body).toContain("not affiliated with, endorsed by, or partnered with");
});

test("the page makes no claim to import from social platforms", async ({ page }) => {
  await page.goto("/");
  const body = (await page.textContent("body")) ?? "";

  // Positioning guardrail: the pilot must not imply automatic backup.
  expect(body).toContain("upload them yourself");
  expect(body.toLowerCase()).not.toContain("automatically back up your instagram");
});

test("primary calls to action reach sign-up", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("link", { name: "Protect My Content" }).first().click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
});

test("auth pages render and link to each other", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();

  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
});

test("FAQ entries expand", async ({ page }) => {
  await page.goto("/#faq");
  const question = page.getByText("Can anyone else see my files?");
  await question.click();
  await expect(
    page.getByText("Your files are private.", { exact: false }),
  ).toBeVisible();
});

test.describe("protected routes are closed while signed out", () => {
  for (const path of ["/dashboard", "/dashboard/files", "/dashboard/vault", "/dashboard/upload", "/dashboard/billing"]) {
    test(`${path} redirects to login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
      await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    });
  }
});

test("vault API rejects anonymous callers", async ({ request }) => {
  const list = await request.get("/api/assets");
  expect(list.status()).toBe(401);

  const uploadUrl = await request.post("/api/assets/upload-url", {
    data: { filename: "a.jpg", mimeType: "image/jpeg", sizeBytes: 1024 },
  });
  expect(uploadUrl.status()).toBe(401);

  const remove = await request.delete("/api/assets/00000000-0000-0000-0000-000000000000");
  expect(remove.status()).toBe(401);
});

test("paddle webhook refuses unsigned requests", async ({ request }) => {
  const response = await request.post("/api/paddle/webhook", {
    data: { event_type: "subscription.created" },
  });
  // Deployed, a non-Paddle address is refused first (403); locally the IP
  // allowlist is off and the missing signature is refused (400). Never 2xx.
  expect([400, 403]).toContain(response.status());
});

test("paddle webhook refuses non-Paddle addresses when the allowlist is enforced", async ({ request }) => {
  test.skip(!process.env.E2E_BASE_URL, "The allowlist is enforced on the deployed site.");
  const response = await request.post("/api/paddle/webhook", {
    headers: { "paddle-signature": "ts=1;h1=00" },
    data: { event_type: "subscription.created" },
  });
  expect(response.status()).toBe(403);
});

test("admin route is indistinguishable from one that does not exist", async ({ page }) => {
  // A redirect to /login would confirm the route exists. Both must 404.
  const admin = await page.goto("/admin");
  const nonexistent = await page.goto("/adminx");

  expect(admin?.status()).toBe(404);
  expect(nonexistent?.status()).toBe(404);
  await expect(page.getByText("Pilot stats")).toHaveCount(0);
});

test.describe("?next= cannot redirect off-site after login", () => {
  // A backslash resolves like a slash in a relative Location, so a naive
  // startsWith("/") guard would let these through and send a freshly
  // authenticated user to an attacker's copy of the login page.
  const ATTACKS = ["/%5Cevil.com", "//evil.com", "https://evil.com", "/%5C/evil.com"];

  for (const attack of ATTACKS) {
    test(`rejects ${attack}`, async ({ page }) => {
      await page.goto(`/login?next=${attack}`);
      const value = await page.locator('input[name="next"]').inputValue();
      expect(value).toBe("/dashboard");
    });
  }

  test("keeps a legitimate internal path, query string included", async ({ page }) => {
    await page.goto("/login?next=/dashboard/files%3Ftab%3Drecent");
    await expect(page.locator('input[name="next"]')).toHaveValue("/dashboard/files?tab=recent");
  });
});

test.describe("the redesign's media and motion", () => {
  test("hero ships a muted, looping, inline background video with a poster", async ({ page }) => {
    await page.goto("/");
    const video = page.locator("video").first();

    await expect(video).toHaveAttribute("poster", /hero-creator-poster\.webp$/);
    await expect(video).toHaveJSProperty("muted", true);
    await expect(video).toHaveJSProperty("loop", true);
    await expect(video).toHaveJSProperty("playsInline", true);
    // Real footage ships as VP9 with an H.264 fallback, so Safari gets a
    // playable source too instead of a frozen poster.
    await expect(video.locator('source[type="video/webm"]')).toHaveAttribute("src", /hero-creator\.webm$/);
    await expect(video.locator('source[type="video/mp4"]')).toHaveAttribute("src", /hero-creator\.mp4$/);
    // `muted` is what guarantees silence — a muted element keeps volume at 1.
    // Also assert the page ships no audio element at all.
    expect(await page.locator("audio").count()).toBe(0);
  });

  test("content tiles render as real images, lazily below the fold", async ({ page }) => {
    await page.goto("/");

    const tiles = page.locator("figure.media-tile img");
    expect(await tiles.count()).toBeGreaterThan(8);

    // Hero tiles are eager; the content wall must not be.
    const lazy = page.locator('figure.media-tile img[loading="lazy"]');
    expect(await lazy.count()).toBeGreaterThan(5);
  });

  test("every section becomes visible when scrolled", async ({ page }) => {
    // The reveal animation starts at opacity 0. Playwright's visibility check
    // ignores opacity, so this asserts it explicitly — a stuck observer would
    // otherwise ship a page that looks blank to a real visitor.
    await page.goto("/");
    // The page uses scroll-behavior: smooth, which makes programmatic scrolling
    // animate and never settle inside one task. Disable it for the sweep.
    await page.addStyleTag({ content: "html{scroll-behavior:auto !important}" });

    // Re-read the height each step: lazy images keep growing the page, so a
    // fixed-length loop stops before the footer.
    for (let y = 0, i = 0; i < 400; i += 1, y += 320) {
      const height = await page.evaluate(() => document.body.scrollHeight);
      if (y > height) break;
      await page.evaluate((v) => window.scrollTo(0, v), y);
      await page.waitForTimeout(70);
    }
    await page.waitForTimeout(1500);

    const stuck = await page.evaluate(() =>
      [...document.querySelectorAll(".reveal")]
        .filter((el) => (el as HTMLElement).checkVisibility())
        .filter((el) => parseFloat(getComputedStyle(el).opacity) < 0.99).length,
    );
    expect(stuck).toBe(0);
  });

  test("reduced motion shows everything immediately, with no scrolling", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    try {
      await page.goto("/");
      await page.waitForTimeout(600);

      const stuck = await page.evaluate(() =>
        [...document.querySelectorAll(".reveal")]
          .filter((el) => (el as HTMLElement).checkVisibility())
          .filter((el) => parseFloat(getComputedStyle(el).opacity) < 0.99).length,
      );
      expect(stuck).toBe(0);

      // The hero footage is a person moving; under reduced motion it must hold
      // on its first frame rather than loop.
      const video = page.locator("video").first();
      await expect(video).toHaveJSProperty("paused", true);
      await expect(video).toHaveJSProperty("autoplay", false);
    } finally {
      await context.close();
    }
  });

  test("content stays readable even if the reveal styles never un-hide", async ({ page }) => {
    // Simulates the bundle failing to run: without data-js the hidden state
    // must not apply at all.
    await page.goto("/");
    // Kill transitions first, so removing the attribute takes effect instantly
    // instead of leaving elements mid-fade when the assertion runs.
    await page.addStyleTag({ content: "*{transition:none !important}" });
    await page.waitForTimeout(200);
    await page.evaluate(() => document.documentElement.removeAttribute("data-js"));
    await page.waitForTimeout(200);

    const stuck = await page.evaluate(() =>
      [...document.querySelectorAll(".reveal")]
        .filter((el) => (el as HTMLElement).checkVisibility())
        .filter((el) => parseFloat(getComputedStyle(el).opacity) < 0.99).length,
    );
    expect(stuck).toBe(0);
  });
});

test("phone viewport shows media above the fold, not just text", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForTimeout(400);

  // At least one content tile must intersect the first screen.
  const aboveFold = await page.evaluate(() =>
    [...document.querySelectorAll("figure.media-tile")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top < window.innerHeight && r.bottom > 0;
    }).length,
  );
  expect(aboveFold).toBeGreaterThan(0);
});

test("layout holds up on a phone viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  await expect(page.getByRole("link", { name: "Protect My Content" }).first()).toBeVisible();
});
