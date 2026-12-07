/* eslint-disable no-console */
import { readFile, rename, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_PATH = path.join(ROOT, "src/data/github-activity.config.json");
const OUTPUT_PATH = path.join(ROOT, "src/data/github-contributions.json");
const LEVELS = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const isoDate = date => date.toISOString().slice(0, 10);
const utcDate = value => new Date(`${value}T00:00:00Z`);
const addDays = (date, days) => {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
};

function emptyDay(date) {
  return {
    date,
    count: 0,
    level: 0,
    weekday: utcDate(date).getUTCDay(),
  };
}

function normalizeWeeks(weeks, limit) {
  return weeks
    .map(week => {
      const firstDay = utcDate(week.first_day);
      const byDate = new Map(
        (week.days ?? []).map(day => [
          day.date,
          {
            date: day.date,
            count: Number(day.count) || 0,
            level: Number(day.level) || 0,
            weekday: utcDate(day.date).getUTCDay(),
          },
        ])
      );
      const observedDates = [...byDate.keys()].sort();
      const startDate = observedDates[0] ?? isoDate(firstDay);
      const endDate = observedDates.at(-1) ?? startDate;
      const daySpan =
        Math.round(
          (utcDate(endDate).getTime() - utcDate(startDate).getTime()) /
            86_400_000
        ) + 1;

      return {
        first_day: isoDate(firstDay),
        days: Array.from({ length: daySpan }, (_, index) => {
          const date = isoDate(addDays(utcDate(startDate), index));
          return byDate.get(date) ?? emptyDay(date);
        }),
      };
    })
    .sort((a, b) => a.first_day.localeCompare(b.first_day))
    .slice(-limit);
}

export function groupDaysIntoWeeks(days, limit = 52) {
  const weeks = new Map();

  for (const day of days) {
    const date = utcDate(day.date);
    const weekStart = isoDate(addDays(date, -date.getUTCDay()));
    const week = weeks.get(weekStart) ?? { first_day: weekStart, days: [] };
    week.days.push({
      date: day.date,
      count: Number(day.count) || 0,
      level: Number(day.level) || 0,
      weekday: date.getUTCDay(),
    });
    weeks.set(weekStart, week);
  }

  return normalizeWeeks([...weeks.values()], limit);
}

function getAttribute(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return match?.[1] ?? "";
}

function parseContributionCount(tooltip) {
  const match = tooltip.replace(/<[^>]+>/g, " ").match(/([\d,]+)\s+contribution/i);
  return match ? Number(match[1].replaceAll(",", "")) : 0;
}

export function parsePublicContributionsHtml(html, limit = 52) {
  const tooltips = new Map();
  for (const match of html.matchAll(
    /<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([\s\S]*?)<\/tool-tip>/g
  )) {
    tooltips.set(match[1], match[2]);
  }

  const days = [];
  for (const match of html.matchAll(/<td\b[^>]*\bdata-date="[^"]+"[^>]*>/g)) {
    const tag = match[0];
    const date = getAttribute(tag, "data-date");
    const id = getAttribute(tag, "id");
    const level = Number(getAttribute(tag, "data-level"));
    if (!date || !id) continue;

    days.push({
      date,
      count: parseContributionCount(tooltips.get(id) ?? ""),
      level: Number.isFinite(level) ? level : 0,
    });
  }

  return groupDaysIntoWeeks(days, limit);
}

function summarize(weeks, username, status = "ok", reason = "") {
  const total = weeks.reduce(
    (weekTotal, week) =>
      weekTotal + week.days.reduce((dayTotal, day) => dayTotal + day.count, 0),
    0
  );
  const firstWeek = weeks[0];
  const lastWeek = weeks.at(-1);

  return {
    generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    username,
    total_contributions: total,
    status,
    reason,
    range: {
      weeks: weeks.length,
      from: firstWeek?.first_day ?? "",
      to: lastWeek?.days.at(-1)?.date ?? "",
    },
    weeks,
  };
}

async function graphqlPayload({ username, token, weeks }) {
  const end = new Date();
  const start = addDays(end, -(weeks * 7 - 1));
  const query = `
    query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          contributionCalendar {
            weeks {
              firstDay
              contributionDays {
                date
                contributionCount
                contributionLevel
              }
            }
          }
        }
      }
    }
  `;

  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    signal: AbortSignal.timeout(20_000),
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "jdeng-blog-github-activity",
    },
    body: JSON.stringify({
      query,
      variables: {
        login: username,
        from: `${isoDate(start)}T00:00:00Z`,
        to: `${isoDate(end)}T23:59:59Z`,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`GitHub GraphQL returned ${response.status}`);
  }

  const payload = await response.json();
  if (payload.errors?.length) {
    throw new Error(payload.errors[0]?.message ?? "GitHub GraphQL error");
  }

  const calendar = payload.data?.user?.contributionsCollection?.contributionCalendar;
  if (!calendar?.weeks?.length) {
    throw new Error(`No contribution calendar returned for ${username}`);
  }

  const normalizedWeeks = normalizeWeeks(
    calendar.weeks.map(week => ({
      first_day: week.firstDay,
      days: week.contributionDays.map(day => ({
        date: day.date,
        count: day.contributionCount,
        level: LEVELS[day.contributionLevel] ?? 0,
      })),
    })),
    weeks
  );

  return summarize(normalizedWeeks, username);
}

async function publicHtmlPayload({ username, weeks }) {
  const response = await fetch(
    `https://github.com/users/${encodeURIComponent(username)}/contributions`,
    {
      signal: AbortSignal.timeout(20_000),
      headers: {
        Accept: "text/html",
        "User-Agent": "Mozilla/5.0 (compatible; jdeng-blog-github-activity)",
      },
    }
  );

  if (!response.ok) {
    throw new Error(`GitHub contributions page returned ${response.status}`);
  }

  const html = await response.text();
  const normalizedWeeks = parsePublicContributionsHtml(html, weeks);
  if (!normalizedWeeks.length) {
    throw new Error("No contribution cells found on the GitHub profile page");
  }

  return summarize(normalizedWeeks, username);
}

async function readJson(filePath) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch {
    return null;
  }
}

function hasValidWeeks(payload, username) {
  return (
    payload?.username === username &&
    Array.isArray(payload.weeks) &&
    payload.weeks.length > 0
  );
}

function signature(payload) {
  return JSON.stringify({
    username: payload.username,
    status: payload.status,
    total_contributions: payload.total_contributions,
    weeks: payload.weeks,
  });
}

async function writeJsonAtomically(filePath, payload) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  await rename(tempPath, filePath);
}

async function main() {
  const config = await readJson(CONFIG_PATH);
  const username = (process.env.GITHUB_CONTRIB_USERNAME || config?.username || "").trim();
  const weeks = Number(config?.desktopWeeks) || 52;
  const token = (process.env.GITHUB_CONTRIB_TOKEN || process.env.CONTRIB_TOKEN || "").trim();
  const previous = await readJson(OUTPUT_PATH);

  let payload = null;
  let fetchError = "";

  if (token) {
    try {
      payload = await graphqlPayload({ username, token, weeks });
    } catch (error) {
      fetchError = `GraphQL: ${error instanceof Error ? error.message : String(error)}`;
      console.warn(`warning: ${fetchError}; trying public contribution data.`);
    }
  }

  if (!payload) {
    try {
      payload = await publicHtmlPayload({ username, weeks });
    } catch (error) {
      fetchError =
        `${fetchError ? `${fetchError}; ` : ""}public page: ` +
        (error instanceof Error ? error.message : String(error));
    }
  }

  if (payload) {
    if (hasValidWeeks(previous, username) && signature(previous) === signature(payload)) {
      console.log(`GitHub activity is unchanged for ${username}.`);
      return;
    }

    await writeJsonAtomically(OUTPUT_PATH, payload);
    console.log(
      `Fetched GitHub activity for ${username}: ${payload.total_contributions} contributions across ${payload.weeks.length} weeks.`
    );
    return;
  }

  const reason = fetchError || "GitHub contribution data is unavailable.";
  if (hasValidWeeks(previous, username) && previous.status !== "fallback") {
    console.warn(
      `warning: ${reason}; keeping the last successful snapshot unchanged.`
    );
    return;
  }

  const fallback = summarize([], username, "fallback", reason);
  await writeJsonAtomically(OUTPUT_PATH, fallback);
  console.warn(`warning: ${reason}; no cached GitHub activity was available.`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
