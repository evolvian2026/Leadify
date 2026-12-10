import { describe, expect, it } from "vitest";
import { csvCell, parseCsv, toCsv } from "./csv";
import { autoMap, leadsToRows, rowsToInputs } from "./lead-csv";
import { generateDataset } from "./seed";

describe("CSV", () => {
  it("round-trips quotes, commas and new lines", () => {
    const rows = [
      ["Name", "Notes"],
      ['Asha "A" Rao', "line 1\nline 2, more"],
      ["", "x"],
    ];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });

  it("handles a BOM, CRLF and blank lines", () => {
    expect(parseCsv("﻿a,b\r\n\r\n1,2\r\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("neutralises formulas but keeps phone numbers", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+cmd")).toBe("'+cmd");
    expect(csvCell("+91 98765 43210")).toBe("+91 98765 43210");
  });
});

describe("lead import mapping", () => {
  const data = generateDataset({ leads: 20 });
  const ctx = { programs: data.programs, stages: data.stages, users: data.users };

  it("guesses columns from common header names", () => {
    expect(autoMap(["Student Name", "E-mail", "Mobile Number", "Course", "Lead Source", "Notes"])).toEqual([
      "fullName",
      "email",
      "phone",
      "programme",
      "source",
      "",
    ]);
  });

  it("validates rows and explains each problem", () => {
    const mapping = autoMap(["Name", "Email", "Phone", "Programme", "Source"]);
    const { valid, errors } = rowsToInputs(
      [
        ["Asha Rao", "asha@example.com", "", "mba", "referral"],
        ["Ravi", "", "", "", ""],
        ["Meena K", "not-an-email", "", "Astrophysics", "Radio"],
      ],
      mapping,
      ctx,
    );
    expect(valid).toHaveLength(1);
    expect(valid[0].input).toMatchObject({ firstName: "Asha", lastName: "Rao", programId: "prg_mba", source: "Referral" });
    expect(errors.map((e) => e.line)).toEqual([3, 4]);
    expect(errors[0].message).toMatch(/email or a phone/);
    expect(errors[1].message).toMatch(/Unknown programme “Astrophysics”.*Unknown source “Radio”.*valid email/);
  });

  it("re-imports its own export", () => {
    const rows = leadsToRows(data.leads, ctx);
    const { valid, errors } = rowsToInputs(rows.slice(1).map((r) => r.map((c) => String(c ?? ""))), autoMap(rows[0].map(String)), ctx);
    expect(errors).toEqual([]);
    expect(valid).toHaveLength(20);
  });
});
