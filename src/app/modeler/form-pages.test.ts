import {
  applyPageAction,
  convertToPages,
  createPage,
  deletePage,
  moveFieldToPage,
  movePage,
  renamePage,
} from "./form-pages";
import { toJsonSchema, validatePages, documentPages } from "./form-schema-codec";
import { FormJsSchema } from "../models/form.model";

/**
 * The pure wizard-page operations: create / rename / move / delete pages,
 * move a field between pages, one-click conversion, and action dispatch.
 * Plain node script, same shape as the codec tests (`npm run test:pages`).
 */

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) {
    pass++;
    console.log("PASS:", name);
  } else {
    fail++;
    console.log("FAIL:", name, detail === undefined ? "" : JSON.stringify(detail));
  }
}

const flatDoc = (): FormJsSchema => ({
  type: "default",
  keyed: true,
  components: [
    { id: "firstName", key: "firstName", type: "textfield", label: "First name" },
    { id: "lastName", key: "lastName", type: "textfield", label: "Last name" },
  ],
});

// --- createPage ---------------------------------------------------------------

{
  const next = createPage(flatDoc(), "Applicant", ["firstName"], { titleAm: "የአመልካች መረጃ" });
  const pages = documentPages(next);
  check("createPage adds one page", pages.length === 1, pages);
  check("createPage derives the page key from the title", pages[0]?.key === "applicant", pages[0]?.key);
  check("createPage carries the Amharic title", pages[0]?.titleAm === "የአመልካች መረጃ", pages[0]?.titleAm);
  check("createPage keeps the field list", JSON.stringify(pages[0]?.fields) === JSON.stringify(["firstName"]), pages[0]?.fields);
}

// --- renamePage / movePage / deletePage ----------------------------------------

{
  const first = createPage(flatDoc(), "Applicant", ["firstName"]);
  const second = createPage(first, "Passport", ["lastName"]);
  const renamed = renamePage(second, "passport", { title: "Passport details" });
  check(
    "renamePage renames the title",
    documentPages(renamed).some((page) => page.key === "passport" && page.title === "Passport details"),
    documentPages(renamed),
  );

  const moved = movePage(second, "applicant", 1);
  const movedPages = documentPages(moved);
  check("movePage moves a page down", movedPages[0]?.key === "passport", movedPages.map((p) => p.key));

  const removed = deletePage(second, "passport");
  check("deletePage removes a page", documentPages(removed).length === 1, documentPages(removed));
}

// --- moveFieldToPage -----------------------------------------------------------

{
  const first = createPage(flatDoc(), "Applicant", ["firstName"]);
  const second = createPage(first, "Passport", ["lastName"]);
  const moved = moveFieldToPage(second, "applicant", "passport", "firstName");
  const pages = documentPages(moved);
  check(
    "moveFieldToPage moves a field to another page",
    JSON.stringify(pages[0]?.fields) === JSON.stringify([]) && JSON.stringify(pages[1]?.fields) === JSON.stringify(["lastName", "firstName"]),
    pages.map((p) => [p.key, p.fields]),
  );
}

// --- convertToPages ------------------------------------------------------------

{
  const converted = convertToPages(flatDoc(), 2);
  check("convertToPages creates a review page", converted.pages.length === 2, converted.pages);
  check("convertToPages marks the last page as review", converted.pages[1]?.review === true, converted.pages[1]);
  check(
    "convertToPages stores flat properties on the converted doc",
    Object.keys(((toJsonSchema(converted.schema) as Record<string, unknown>)["properties"] ?? {}) as object).length === 2,
    toJsonSchema(converted.schema),
  );
  const issues = validatePages(converted.schema);
  check("converted wizard has no page issues", issues.length === 0, issues);
}

// --- renamePage metadata patches ------------------------------------------------

{
  const first = createPage(flatDoc(), "Applicant", ["firstName"]);
  const patched = renamePage(first, "applicant", {
    description: "Tell us who you are",
    visibleWhen: "= data.context == null",
    review: true,
  });
  const page = documentPages(patched)[0];
  check("renamePage patches description", page?.description === "Tell us who you are", page);
  check("renamePage patches visibility", page?.visibleWhen === "= data.context == null", page);
  check("renamePage patches review flag", page?.review === true, page);
}

// --- applyPageAction -----------------------------------------------------------

{
  const added = applyPageAction(flatDoc(), { type: "add-page", title: "Documents" });
  check("applyPageAction add-page creates a page", documentPages(added).length === 1, documentPages(added));

  const deleted = applyPageAction(added, { type: "delete-page", key: "documents" });
  check("applyPageAction delete-page removes the page", documentPages(deleted).length === 0, documentPages(deleted));
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) {
  process.exit(1);
}
