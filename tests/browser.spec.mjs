import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { prepare, pool, keys, users, code, rpc } from "./db-helper.mjs";
const base = "http://127.0.0.1:54321";
const widths = [320, 375, 390, 430, 768, 1024, 1440];
test.beforeAll(prepare);
test.afterAll(async () => {
  await pool.end();
});
async function client(page, uid) {
  const flags = { fail: false, expired: false };
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await page.route(base + "/**", async (route) => {
    const req = route.request();
    const send = (json, status = 200) =>
      route.fulfill({
        status,
        json,
        headers: { "access-control-allow-origin": "*" },
      });
    if (req.url().includes("/auth/v1/logout")) return send({});
    if (!req.url().includes("/rest/v1/rpc/study")) return send({}, 404);
    const { action, payload } = req.postDataJSON();
    if (flags.fail && action === "answer") {
      flags.fail = false;
      return route.abort("internetdisconnected");
    }
    if (flags.expired)
      return send({ message: "Expired", code: "PGRST301" }, 401);
    try {
      return await send(await rpc(uid, action, payload));
    } catch (e) {
      return send({ code: e.code, message: e.message }, 400);
    }
  });
  await page.goto("/");
  await expect(page.locator(".google")).toBeVisible();
  const sign = async () => {
    await page.evaluate((uid) => {
      localStorage.setItem(
        "sb-127-auth-token",
        JSON.stringify({
          access_token: "fixture",
          refresh_token: "fixture",
          token_type: "bearer",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: {
            id: uid,
            aud: "authenticated",
            role: "authenticated",
            app_metadata: { provider: "google" },
          },
        }),
      );
    }, uid);
    await page.reload();
  };
  await sign();
  return { flags, sign, errors };
}
async function sweep(page, name) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 400 ? 670 : 960 });
    await page.evaluate(() => document.fonts.ready);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    expect(over, name + " " + width).toBeLessThanOrEqual(0);
    if (name === "quiz" || name === "feedback") {
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      expect(
        await page.evaluate(
          () =>
            document.querySelector(".qfoot .btn").getBoundingClientRect()
              .bottom <=
            (innerWidth <= 650
              ? document.querySelector(".bottomnav").getBoundingClientRect().top
              : innerHeight),
        ),
      ).toBeTruthy();
    }
    if (process.env.SHOTS && [320, 390, 1440].includes(width))
      await page.screenshot({
        path: process.env.SHOTS + "/" + name + width + ".png",
      });
    await page.evaluate(() => scrollTo(0, 0));
  }
}
const visibilityChoice = (page, name) =>
  page.getByRole("radio", { name, exact: true });
async function expectTheme(page, theme) {
  const dark = theme === "dark";
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    dark ? "rgb(16, 17, 19)" : "rgb(239, 239, 238)",
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    dark ? "#101113" : "#efefee",
  );
}
async function join(page, name, hidden = false) {
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Invitation code").fill(code);
  await expect(visibilityChoice(page, "Show")).toBeChecked();
  await expect(visibilityChoice(page, "Hide")).not.toBeChecked();
  if (hidden) await visibilityChoice(page, "Hide").check();
  await page.getByText("Join group", { exact: true }).click();
  await expect(page.locator(".stats")).toBeVisible();
}
test("study group flows with simulated auth and PostgreSQL", async ({
  page,
  browser,
}) => {
  await page.goto("/practice");
  await expect(page.locator(".google")).toBeVisible();
  await expectTheme(page, "light");
  await sweep(page, "login");
  const { flags, sign, errors } = await client(page, users[0]);
  await expect(page.getByLabel("Display name")).toBeVisible();
  await sweep(page, "join");
  const privacy = page.locator(".profile-privacy");
  await expect(privacy.locator("p")).toBeHidden();
  await privacy.locator("summary").click();
  await expect(privacy.locator("p")).toContainText("Google profile name");
  await privacy.locator("summary").click();
  await join(page, "Reader One");
  expect((await rpc(users[0], "home")).listed).toBe(true);
  await expect(page.locator(".stat strong").first()).toHaveText("0");
  await sweep(page, "home");
  await page.locator(".sidefoot").click();
  await expect(visibilityChoice(page, "Light")).toBeChecked();
  const hints = page.getByRole("switch", { name: "Highlight correct answers" });
  await expect(hints).toBeChecked();
  await hints.uncheck();
  await visibilityChoice(page, "Dark").check();
  await expectTheme(page, "dark");
  await page.keyboard.press("Escape");
  await expectTheme(page, "light");
  expect((await rpc(users[0], "home")).theme).toBe("light");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".mobilebrand button").click();
  await expect(hints).toBeChecked();
  await visibilityChoice(page, "Dark").check();
  await sweep(page, "dark-profile");
  await page.getByText("Save changes").click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await expectTheme(page, "dark");
  expect(await page.evaluate(() => localStorage.getItem("sophia-theme"))).toBe(
    "dark",
  );
  await sweep(page, "dark-home");
  await page.locator(".hero button").first().click();
  await expect(page.locator(".practicegrid")).toBeVisible();
  await sweep(page, "practice");
  await page.locator(".mixed button").click();
  await expect(page.locator(".option").first()).toBeVisible();
  const initial = await rpc(users[0], "read", {
    session: page.url().split("/").at(-1),
  });
  expect([4, 5]).toContain(initial.options.length);
  await expect(page.locator(".option")).toHaveCount(initial.options.length);
  const hint = page.locator(".option.hint");
  await expect(hint).toHaveCount(1);
  await expect(hint).toBeEnabled();
  await expect(hint).toHaveCSS("background-color", "rgb(65, 65, 65)");
  await expect(page.locator(".question h2")).toHaveCSS(
    "color",
    "rgb(246, 246, 245)",
  );
  await expect(hint.locator("span[lang]")).toHaveText(
    initial.options.find((o) => o.id === keys.get(initial.question)).label,
  );
  await sweep(page, "dark-hint");
  await page.locator(".sidefoot").click();
  await hints.uncheck();
  await page.getByText("Save changes").click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".question h2")).toHaveText(initial.prompt);
  await expect(hint).toHaveCount(0);
  await expect(page.locator(".option:enabled")).toHaveCount(
    initial.options.length,
  );
  await page.locator(".sidefoot").click();
  await expect(hints).not.toBeChecked();
  await hints.check();
  await page.getByText("Save changes").click();
  await expect(hint).toHaveCount(1);
  expect((await rpc(users[0], "home")).attempts).toBe(0);
  await expect(page.locator(".question-language")).toHaveCount(
    initial.promptKk ? 1 : 0,
  );
  await sweep(page, "quiz");
  const sid = page.url().split("/").at(-1);
  const read = () => rpc(users[0], "read", { session: sid });
  const pick = async (ok, sid_ = page.url().split("/").at(-1)) => {
    // Inspect the local fixture without charging a second API request to the
    // student for every simulated click in the full-lecture test.
    const {
      rows: [{ card: s }],
    } = await pool.query("select private.quiz_view($1,$2) as card", [
      users[0],
      sid_,
    ]);
    const idx = s.options.findIndex(
      (o) => (o.id === keys.get(s.question)) === ok,
    );
    await page.locator(".option").nth(idx).click();
    await expect(page.locator(".feedback")).toBeVisible();
  };
  flags.fail = true;
  await page.locator(".option").first().click();
  await expect(page.getByRole("alert")).toBeVisible();
  expect((await read()).feedback).toBeNull();
  await pick(false);
  await expect(hint).toHaveCount(0);
  await sweep(page, "feedback");
  await page.reload();
  await expect(page.locator(".wrong")).toHaveCount(1);
  await expectTheme(page, "dark");
  await expect(page.locator(".option.wrong")).toHaveCSS(
    "background-color",
    "rgb(58, 34, 38)",
  );
  await expect(page.locator(".option.correct")).toHaveCSS(
    "background-color",
    "rgb(25, 53, 44)",
  );
  const device = await browser.newPage();
  await client(device, users[0]);
  await device.getByRole("button", { name: "Resume", exact: true }).click();
  await expectTheme(device, "dark");
  await expect(device.locator(".wrong")).toBeVisible();
  expect(await device.locator(".option").allTextContents()).toEqual(
    await page.locator(".option").allTextContents(),
  );
  await device.close();
  for (let i = 1; i < 10; i++) {
    await page.locator(".qfoot .btn").click();
    await expect(page.locator(".step")).toHaveText(i + 1 + " / 10");
    await pick(true);
  }
  await page.locator(".qfoot .btn").click();
  await expect(page.locator(".summary h2")).toHaveText("9 / 10");
  await sweep(page, "summary");
  await page
    .getByRole("button", { name: "Review answers", exact: true })
    .click();
  await expect(page.locator(".step")).toHaveText("1 / 10");
  await expect(page.locator(".option.wrong")).toBeVisible();
  await expect(page.locator(".option:enabled")).toHaveCount(0);
  await page.locator(".number-strip .question-number").nth(6).click();
  await expect(page.locator(".step")).toHaveText("7 / 10");
  await sweep(page, "review-numbers");
  await page.getByRole("button", { name: "Back to results" }).click();
  await expect(page.locator(".summary h2")).toHaveText("9 / 10");
  await page.getByText("Retry incorrect answers").click();
  await expect(page.locator(".step")).toHaveText("1 / 1");
  await pick(true);
  await page.locator(".qfoot .btn").click();
  await expect(page.locator(".summary")).toBeVisible();
  await page.locator(".nav").getByText("Mistakes").click();
  await expect(page.locator(".mistakeitem")).toContainText("Learning");
  await sweep(page, "mistakes");
  await page.getByLabel("Filter by topic").selectOption({ index: 1 });
  await expect(page.getByText("Review topic")).toBeVisible();
  await expect(page.locator(".mistakeitem")).toHaveCount(1);
  await page.getByText("Review all").click();
  await expect(page.locator(".step")).toHaveText("1 / 1");
  await pick(true);
  await expect(page.locator(".feedback")).toContainText("15 XP");
  await page.locator(".qfoot .btn").click();
  await page.getByText("Back to dashboard").click();
  await expect(page.locator(".reviewbox .circle")).toHaveText("0");
  const second = await browser.newPage();
  await client(second, users[1]);
  await join(second, "Reader Two", true);
  await expectTheme(second, "light");
  expect((await rpc(users[1], "home")).listed).toBe(false);
  expect((await rpc(users[0], "home")).rankings).toHaveLength(1);
  await second.reload();
  await second.locator(".sidefoot").click();
  await expect(visibilityChoice(second, "Hide")).toBeChecked();
  await visibilityChoice(second, "Show").check();
  await second.getByText("Save changes").click();
  await expect(second.locator("dialog")).toHaveCount(0);
  await second.locator(".nav").getByText("Leaderboard").click();
  await expect(second.locator(".rankrow").first()).toContainText("115 XP");
  await page.locator(".nav").getByText("Leaderboard").click();
  await expect(page.locator(".rankrow")).toHaveCount(2);
  await sweep(page, "leaderboard");
  await page.locator(".sidefoot").click();
  await expect(visibilityChoice(page, "Show")).toBeChecked();
  await visibilityChoice(page, "Hide").check();
  await page.getByText("Save changes").click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await second.reload();
  await expect(second.locator(".rankrow")).toHaveCount(1);
  await pool.query("insert into private.app_owner(uid) values ($1)", [
    users[0],
  ]);
  await second.goto("/admin");
  await expect(second.locator(".stats")).toBeVisible();
  await expect(second).toHaveURL("/");
  await second.locator(".sidefoot").click();
  await expect(second.locator("dialog")).toBeVisible();
  await expect(second.getByText("Admin dashboard")).toHaveCount(0);
  await second.close();
  await page.reload();
  await page.setViewportSize({ width: 390, height: 780 });
  await page.locator(".mobilebrand button").click();
  await expect(visibilityChoice(page, "Hide")).toBeChecked();
  await expect(visibilityChoice(page, "Dark")).toBeChecked();
  await page.getByRole("button", { name: "Admin dashboard" }).click();
  await expect(page).toHaveURL("/admin");
  await expect(page.locator(".admin h2")).toHaveText("2 members");
  await expect(page.locator(".admin .split b")).toHaveText(["1", "1"]);
  await expect(page.locator(".admin dd")).toHaveText([
    "6",
    "2",
    "8",
    "1",
    "12",
    "92%",
  ]);
  await expect(page.locator(".empty-topics")).toBeVisible();
  const topic = (await rpc(users[0], "home")).topics.find((t) => t.seen > 0).id;
  for (const uid of users.slice(1, 5)) {
    if (uid !== users[1]) await rpc(uid, "join", { name: "Reader One", code });
    const q = await rpc(uid, "start", {
      mode: "topic",
      topic,
      session: randomUUID(),
    });
    await rpc(uid, "answer", {
      session: q.id,
      question: q.question,
      option: q.options[0].id,
    });
  }
  await page.getByRole("button", { name: "Refresh dashboard" }).click();
  await expect(page.locator(".admin h2")).toHaveText("5 members");
  await expect(page.locator(".difficulty")).toHaveCount(1);
  await expect(page.locator(".admin")).not.toContainText("Reader One");
  await page.reload();
  await expect(page.locator(".admin")).toBeVisible();
  await sweep(page, "admin");
  const memberTable = page.getByRole("table", { name: "Group members" });
  const show = page.getByRole("button", { name: "Show members" });
  await expect(memberTable).toHaveCount(0);
  await show.click();
  const memberRows = memberTable.locator("tbody tr");
  await expect(memberRows).toHaveCount(5);
  await expect(memberRows.first()).toContainText("Оқырман Екі");
  await expect(memberRows.first()).toContainText("#1");
  await expect(memberTable).not.toContainText("@");
  await expect(memberTable).toContainText("Unavailable");
  await page.locator(".directory").scrollIntoViewIfNeeded();
  await sweep(page, "directory");
  await page.setViewportSize({ width: 320, height: 670 });
  const findMember = page.getByRole("searchbox");
  await findMember.fill("  SAM EXAmple ");
  await expect(memberRows).toHaveCount(1);
  await expect(memberRows.first()).toContainText("Reader One");
  await expect(memberRows.first()).toContainText("Hidden");
  await findMember.fill("ОҚЫРМАН");
  await expect(memberRows).toHaveCount(1);
  await expect(memberTable).toContainText("Reader Two");
  await findMember.fill("reader one");
  await expect(memberRows).toHaveCount(4);
  const visibility = page.getByLabel("Leaderboard visibility");
  await visibility.selectOption("ranked");
  await expect(
    page.getByText("No members match", { exact: false }),
  ).toBeVisible();
  await findMember.clear();
  await expect(memberRows).toHaveCount(1);
  await visibility.selectOption("hidden");
  await expect(memberRows).toHaveCount(4);
  await rpc(users[1], "edit", { name: "New nickname", listed: false });
  await page.getByRole("button", { name: "Refresh dashboard" }).click();
  await expect(memberRows).toHaveCount(5);
  await expect(memberTable).toContainText("New nickname");
  await page.getByRole("button", { name: "Hide members" }).click();
  await expect(memberTable).toHaveCount(0);
  await expect(page.locator(".admin")).not.toContainText("Sam Example");
  await page.setViewportSize({ width: 1440, height: 960 });
  await show.click();
  await expect(memberRows).toHaveCount(5);
  await page.locator(".sidefoot").click();
  await page.getByText("Sign out", { exact: true }).click();
  await expect(page.locator(".google")).toBeVisible();
  await expect(page.locator(".admin")).toHaveCount(0);
  await expectTheme(page, "dark");
  await sign();
  await expect(page.locator(".stat strong").first()).toHaveText("12");
  await expectTheme(page, "dark");
  await page.locator(".sidefoot").click();
  await visibilityChoice(page, "Light").check();
  await page.getByText("Save changes").click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await expectTheme(page, "light");
  expect((await rpc(users[0], "home")).theme).toBe("light");
  await page.reload();
  await expect(page.locator(".stats")).toBeVisible();
  await expectTheme(page, "light");
  await page.locator(".topicrow").first().click();
  await expect(page.locator(".step")).toBeVisible();
  const topicLength = (
    await rpc(users[0], "read", { session: page.url().split("/").at(-1) })
  ).total;
  for (let i = 1; i <= topicLength; i++) {
    await expect(page.locator(".step")).toHaveText(i + " / " + topicLength);
    await pick(true);
    await page.locator(".qfoot .btn").click();
  }
  await expect(page.locator(".summary h2")).toHaveText(
    topicLength + " / " + topicLength,
  );
  flags.expired = true;
  await page.locator(".nav").getByText("Practice").click();
  await expect(page.locator(".google")).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("expired");
  expect(errors).toEqual([]);
});

test("jump to unanswered cards, browse the full list and resume at the saved number", async ({
  page,
}) => {
  const uid = randomUUID();
  await pool.query("insert into auth.users(id) values ($1)", [uid]);
  await rpc(uid, "join", { name: "Navigation tester", code, listed: false });
  const quiz = await rpc(uid, "start", {
    session: randomUUID(),
    mode: "mixed",
    length: 0,
  });
  const { errors } = await client(page, uid);
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  const step = page.locator(".step"),
    total = quiz.total;
  const strip = page.locator(".number-strip .question-number");
  const map = page.getByRole("dialog", { name: "All questions" });
  const open = page.getByRole("button", { name: "All questions" });
  await expect(step).toHaveText("1 / " + total);
  await expect(page.locator(".option.hint")).toHaveCSS(
    "background-color",
    "rgb(230, 230, 230)",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await strip.nth(2).click();
  await expect(step).toHaveText("3 / " + total);
  await expect(page.locator(".feedback")).toHaveCount(0);
  await page.locator(".option").first().click();
  await expect(page.locator(".feedback")).toBeVisible();
  await strip.first().click();
  await expect(step).toHaveText("1 / " + total);
  await expect(page.locator(".question h2")).toHaveText(quiz.prompt);
  await expect(page.locator(".feedback")).toHaveCount(0);
  await page.locator(".option").nth(1).click();
  await expect(page.locator(".feedback")).toBeVisible();
  await page.locator(".qfoot .btn").click();
  await expect(step).toHaveText("2 / " + total);
  await sweep(page, "question-rail");
  await page.setViewportSize({ width: 320, height: 680 });
  await open.click();
  await expect(map).toBeVisible();
  await expect(map.locator(".question-number")).toHaveCount(total);
  await expect(map.locator(".map-counts")).toContainText(
    total - 2 + " unanswered",
  );
  await sweep(page, "question-grid");
  await page.setViewportSize({ width: 320, height: 680 });
  if (total > 40) {
    await map.getByLabel("Question number").fill(String(total));
    await map.getByRole("button", { name: "Go", exact: true }).click();
  } else {
    await map.locator(".question-number").last().click();
  }
  await expect(map).toHaveCount(0);
  await expect(step).toHaveText(total + " / " + total);
  await expect(strip.last()).toBeInViewport({ ratio: 0.96 });
  await page.reload();
  await expect(step).toHaveText(total + " / " + total);
  await expect(page.locator(".feedback")).toHaveCount(0);
  await page.locator(".option").first().click();
  await expect(page.locator(".feedback")).toBeVisible();
  await expect(page.locator(".qfoot .btn")).toHaveText("Next unanswered");
  await sweep(page, "last-answered");
  await page.locator(".qfoot .btn").click();
  await expect(step).toHaveText("2 / " + total);
  await open.click();
  await map.locator(".question-number").nth(2).click();
  await expect(step).toHaveText("3 / " + total);
  await expect(page.locator(".option:enabled")).toHaveCount(0);
  await open.click();
  await page.keyboard.press("Escape");
  await expect(map).toHaveCount(0);
  expect((await rpc(uid, "home")).attempts).toBe(3);
  expect(errors).toEqual([]);
});
test("English and Kazakh share one shuffled answer, then the next card starts in English", async ({
  page,
}) => {
  const uid = users[5];
  const makeQuestion = (n) => {
    const labels = ["Бір", "Екі", "Үш", "Төрт", "Бес"];
    const options = ["One", "Two", "Three", "Four", "Five"].map((label, i) => ({
      id: randomUUID(),
      label,
      labelKk: labels[i],
    }));
    return {
      id: "FIVE-" + n,
      topic: "L99",
      prompt: "Select number " + n + ".",
      promptKk: n + " санын таңдаңыз.",
      page: 1,
      difficulty: "easy",
      explanation: "Number " + n + ".",
      explanationKk: "Бұл сан " + n + ".",
      options,
      answer: options[n - 1].id,
    };
  };
  const pack = {
    topics: [
      {
        id: "L99",
        lecture: 99,
        name: "Numbers",
        pages: 1,
        file: "Numbers.pdf",
      },
    ],
    questions: [makeQuestion(4), makeQuestion(5)],
  };
  await pool.query("select private.import_bank($1::jsonb)", [pack]);
  await rpc(uid, "join", { name: "Fifth choice", code });
  const q = await rpc(uid, "start", {
    session: randomUUID(),
    mode: "topic",
    topic: "L99",
  });
  expect(q.feedback).toBeNull();
  expect(q.options).toHaveLength(5);
  const { errors } = await client(page, uid);
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  const language = page.locator(".question-language");
  const labels = page.locator(".option span[lang]");
  const heading = page.locator(".question h2");
  await expect(heading).toHaveText(q.prompt);
  await expect(page.locator(".letter")).toHaveText(Array.from("ABCDE"));
  const highlighted = page.locator(".option.hint span[lang]");
  const expected = q.options.find(
    (o) => o.id === pack.questions.find((r) => r.id === q.question).answer,
  );
  await expect(highlighted).toHaveText(expected.label);
  await language.click();
  await expect(heading).toHaveText(q.promptKk);
  await expect(highlighted).toHaveText(expected.labelKk);
  await expect(labels).toHaveText(q.options.map((o) => o.labelKk));
  await expect(page.locator(".qfoot .btn")).toContainText("Next question");
  await sweep(page, "kazakh");
  await page.locator(".option").nth(4).click();
  await expect(page.locator(".feedback")).toBeVisible();
  await expect(heading).toHaveText(q.promptKk);
  const read = () => rpc(uid, "read", { session: q.id });
  const sent = await read();
  await expect(page.locator(".explanation")).toHaveText(
    sent.feedback.explanationKk,
  );
  expect(sent.feedback.selected).toBe(q.options[4].id);
  expect(sent.feedback.right).toBe(
    pack.questions.find((r) => r.id === q.question).answer,
  );
  await language.click();
  await expect(labels).toHaveText(q.options.map((o) => o.label));
  expect(await read()).toEqual(sent);
  await expect(page.locator(".explanation")).toHaveText(
    sent.feedback.explanation,
  );
  await language.click();
  await page.locator(".qfoot .btn").click();
  await expect(page.locator(".step")).toHaveText("2 / 2");
  const next = await read();
  await expect(heading).toHaveText(next.prompt);
  await expect(language).toHaveText("ҚАЗ");
  const strip = page.locator(".number-strip .question-number");
  await strip.first().click();
  await expect(heading).toHaveText(q.prompt);
  await expect(strip.first()).toHaveAttribute("aria-current", "step");
  await expect(page.locator(".option:disabled")).toHaveCount(5);
  await expect(page.locator(".explanation")).toHaveText(
    sent.feedback.explanation,
  );
  await language.click();
  await expect(page.locator(".explanation")).toHaveText(
    sent.feedback.explanationKk,
  );
  await page.getByRole("button", { name: "Next numbered question" }).click();
  await expect(heading).toHaveText(next.prompt);
  await expect(language).toHaveText("ҚАЗ");
  await page.reload();
  await expect(heading).toHaveText(next.prompt);
  await page.getByRole("button", { name: "Previous question" }).click();
  await expect(heading).toHaveText(q.prompt);
  expect((await rpc(uid, "home")).attempts).toBe(1);
  expect(errors).toEqual([]);
});

test("two source sets keep their numbers, choices and progress separate", async ({
  page,
}) => {
  const uid = randomUUID();
  await pool.query("insert into auth.users(id) values($1)", [uid]);
  await rpc(uid, "join", { name: "Set tester", code, listed: false });
  const before = (await rpc(uid, "home")).topics.reduce(
    (sum, t) => sum + t.total,
    0,
  );
  for (const [id, name, count] of [
    ["L110", "Sample photos", 5],
    ["L111", "Sample.docx", 4],
  ]) {
    const questions = [1, 2, 3].map((page) => {
      const options = Array.from({ length: count }, (_, i) => ({
        id: randomUUID(),
        label: "Answer " + (i + 1),
        labelKk: "Жауап " + (i + 1),
      }));
      return {
        id: id + "-" + page,
        topic: id,
        page,
        options,
        answer: options[page - 1].id,
        difficulty: "easy",
        prompt: name + " " + page,
        promptKk: "Сұрақ " + page,
        explanation: "Reason " + page,
        explanationKk: "Себеп " + page,
      };
    });
    const bank = {
      topics: [
        {
          id,
          name,
          lecture: Number(id.slice(1)),
          file: name.endsWith(".docx") ? name : "Sample.jpg",
          pages: 3,
        },
      ],
      questions,
    };
    await pool.query("select private.import_practice_set($1,$2)", [
      bank,
      "Source sets",
    ]);
  }
  const mix = await rpc(uid, "start", {
    session: randomUUID(),
    mode: "mixed",
    length: 0,
  });
  expect(mix.total).toBe(before);
  const { errors } = await client(page, uid);
  const practice = page
    .locator("aside .nav button")
    .filter({ hasText: "Practice" });
  await practice.click();
  const items = page.locator(".set-item");
  await expect(items).toHaveCount(2);
  await expect(page.locator(".practicegrid")).not.toContainText("Sample");
  await expect(page.locator(".mixed")).toContainText(before + " available");
  await sweep(page, "sets");
  await items.first().click();
  await expect(page.locator(".question h2")).toHaveText("Sample photos 1");
  await expect(page.locator(".option.hint .letter")).toHaveText("A");
  await page.locator(".number-strip button").last().click();
  await expect(page.locator(".question h2")).toHaveText("Sample photos 3");
  await expect(page.locator(".option.hint .letter")).toHaveText("C");
  await page.locator(".option.hint").click();
  await expect(page.locator(".feedback")).toContainText("Question 3");
  await practice.click();
  await expect(items.first()).toContainText("1 mastered");
  await expect(items.first()).toContainText("Resume");
  await items.last().click();
  await expect(page.locator(".question h2")).toHaveText("Sample.docx 1");
  await expect(page.locator(".option")).toHaveCount(4);
  await page.locator(".question-language").click();
  await page.locator(".option.hint").click();
  await expect(page.locator(".explanation")).toHaveText("Себеп 1");
  await practice.click();
  await items.first().click();
  await expect(page.locator(".question h2")).toHaveText("Sample photos 3");
  await expect(page.locator(".feedback")).toContainText("Correct");
  expect(errors).toEqual([]);
});
