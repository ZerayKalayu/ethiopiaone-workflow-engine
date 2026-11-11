# Discovery Summary for Editable Code Panels

## Current State
- **XML panel** (`xml-panel/xml-panel.component.ts`): Read-only `<pre>` with Copy/Close only
- **Form JSON panel** (`form-json-panel/form-json-panel.component.ts`): Read-only `<pre>` showing `toJsonSchema` output, Copy/Close only
- Both panels hosted on `bpmn-modeler-page.component.ts` template lines ~472-510

## What Needs to Change
1. Make both panels **editable CodeMirror 6** editors with syntax highlighting and line numbers
2. Add two-way sync: visual editor ↔ code panel
3. Add Apply/Revert buttons, status line, keyboard shortcuts
4. Install missing dependencies: `@codemirror/lang-xml`, `bpmn-auto-layout`
5. Implement import/validation/service per document kind

## Missing Dependencies (to install)
- `@codemirror/lang-xml` 6.1.0 — XML language support for CodeMirror
- `bpmn-auto-layout` 1.3.0 — auto-layout left-to-right for BPMN/DMN

## Architecture Plan
1. **Create shared `CodeEditorComponent`** with CodeMirror 6 that accepts `language` (xml/json) and `value` signal, emits `valueChanged`
2. **Replace XML panel** with CodeEditorComponent in xml language mode
3. **Replace Form JSON panel** with CodeEditorComponent in json language mode (show raw form-js document, not toJsonSchema output)
4. **Page wiring**: 
   - `toggleXml()` → refresh code panel on open
   - `onDiagramChanged()` / `onDmnChanged()` / `onFormSchemaChanged()` → sync code panel after visual edit
   - `Apply` → validate + replace model; `Revert` → restore pre-Apply snapshot
5. **Import service per kind**:
   - BPMN: `modeler.importXML(xml)` 
   - DMN: `dmnModeler.importXML(xml)` 
   - Form: `formEditor.importSchema(schema)` (raw form-js document)
6. **Validation**: 
   - BPMN/DMN: parse XML, check for ethio: elements presence
   - Form: try `importSchema`, surface schema errors
7. **Security**: 
   - Disable DTD/external entities in CodeMirror (use `undefined` schema)
   - 2 MB paste limit
   - No HTML rendering

## Key Signals Already Present
- `xmlVisible`, `xmlContent` — already track XML panel state
- `jsonVisible`, `formSchema`, `jsonSchema` — already track form JSON state
- `currentContent()`, `serialize()` — already serialize for capture
- `markDirty()`, `markDmnDirty()`, `markFormDirty()` — already track changes

## Buttons Required per Panel
- Apply — validates and replaces the model
- Revert — restores snapshot from before last Apply
- Format — CodeMirror format
- Copy — to clipboard
- Download — download current document
- Import from file — drag-drop or file picker
- Status line: "Valid" / "Errors (n)" / "Modified, not applied"

## Keyboard
- Ctrl+Enter = Apply
- Esc = close (prompt if unapplied changes)

## Acceptance Checks 1-6 (from requirements)
1. ✅ BPMN XML panel editable + two-way synced
2. ✅ DMN XML panel editable + two-way synced  
3. ✅ Form JSON panel editable + two-way synced (raw form-js doc, not Schema)
4. ✅ Syntax-highlighted, line-numbered CodeMirror 6, offline
5. ✅ Buttons: Apply, Revert, Format, Copy, Download, Import from file
6. ✅ Ctrl+Enter=Apply, Esc=close with prompt

## Files to Create/Modify
- `src/app/modeler/code-editor/code-editor.component.ts` — shared CodeMirror 6 editor
- `src/app/modeler/xml-panel/xml-panel.component.ts` — make editable
- `src/app/modeler/form-json-panel/form-json-panel.component.ts` — make editable, show raw doc
- `src/app/modeler/bpmn-modeler-page.component.ts` — wire Apply/Revert, sync signals
- `package.json` — add @codemirror/lang-xml and bpmn-auto-layout
- Unit tests for round-trip, rollback, missing DI, ethio