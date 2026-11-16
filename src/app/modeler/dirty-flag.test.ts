import { isDocumentDirty, normalizeXml } from "./dirty-flag";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) {
    pass++;
    console.log("PASS:", name);
  } else {
    fail++;
    console.log("FAIL:", name, detail === undefined ? "" : JSON.stringify(detail));
  }
}

// ------------------------------------------------------------------ normalizeXml

{
  check("normalizeXml trims whitespace", normalizeXml("  <a/>  ") === "<a/>");
  check("normalizeXml normalizes CRLF", normalizeXml("<a/>\r\n<b/>\r\n") === "<a/>\n<b/>");
  check("normalizeXml normalizes lone CR", normalizeXml("<a/>\r<b/>\r") === "<a/>\n<b/>");
  check("normalizeXml normalizes mixed line endings", normalizeXml("<a/>\r\n<b/>\r<c/>\n") === "<a/>\n<b/>\n<c/>");
  check("normalizeXml empty string", normalizeXml("") === "");
  check("normalizeXml null-ish", normalizeXml(null as unknown as string) === "");
  check("normalizeXml only whitespace", normalizeXml(" \r\n ") === "");
}

// ------------------------------------------------------------------ isDocumentDirty

{
  const synced = "<bpmn:definitions><bpmn:process id=\"P\"/></bpmn:definitions>";

  check("not dirty when content equals last synced XML", isDocumentDirty(synced, synced) === false);
  check("not dirty when only line endings differ", isDocumentDirty(synced + "\r\n", synced + "\n") === false);
  check("not dirty when only surrounding whitespace differs", isDocumentDirty("  " + synced + "  ", synced) === false);
  check("dirty when user appended text", isDocumentDirty(synced + "<bpmn:task/>", synced) === true);
  check("dirty when user removed text", isDocumentDirty("<bpmn:definitions/>", synced) === true);
  check("dirty when content changed", isDocumentDirty("<other/>", synced) === true);
  check("not dirty when both empty", isDocumentDirty("", "") === false);
  check("dirty when content set but synced empty", isDocumentDirty("<a/>", "") === true);
  check("not dirty when content empty but synced empty", isDocumentDirty("", "") === false);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) {
  process.exit(1);
}
