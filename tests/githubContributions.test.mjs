import assert from "node:assert/strict";
import test from "node:test";
import {
  groupDaysIntoWeeks,
  parsePublicContributionsHtml,
} from "../scripts/fetch-github-contributions.mjs";

test("parsePublicContributionsHtml reads dates, levels and contribution counts", () => {
  const html = `
    <td data-date="2026-12-06" id="day-a" data-level="0"></td>
    <tool-tip for="day-a">No contributions on December 6th.</tool-tip>
    <td data-date="2026-12-07" id="day-b" data-level="1"></td>
    <tool-tip for="day-b">1 contribution on December 7th.</tool-tip>
    <td data-date="2026-12-08" id="day-c" data-level="4"></td>
    <tool-tip for="day-c">20 contributions on December 8th.</tool-tip>
  `;

  const weeks = parsePublicContributionsHtml(html, 52);
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0].first_day, "2026-12-06");
  assert.deepEqual(
    weeks[0].days.map(day => [day.date, day.count, day.level]),
    [
      ["2026-12-06", 0, 0],
      ["2026-12-07", 1, 1],
      ["2026-12-08", 20, 4],
    ]
  );
});

test("groupDaysIntoWeeks keeps partial edge weeks and fills internal gaps", () => {
  const weeks = groupDaysIntoWeeks(
    [
      { date: "2026-12-06", count: 0, level: 0 },
      { date: "2026-12-08", count: 3, level: 2 },
    ],
    1
  );

  assert.equal(weeks.length, 1);
  assert.deepEqual(
    weeks[0].days.map(day => [day.date, day.count]),
    [
      ["2026-12-06", 0],
      ["2026-12-07", 0],
      ["2026-12-08", 3],
    ]
  );
});
