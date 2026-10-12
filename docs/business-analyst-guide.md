# Business Analyst Guide — Model · Deploy · Apply

This guide walks a **business analyst** through the full lifecycle of a public
service using only the browser:

1. **Model** a process (BPMN), its citizen form (Form) and its decision rules
   (DMN) in the **Malam Workflow Modeler**.
2. **Deploy** the three as one versioned *Process Model* and bind it to a
   catalog service.
3. **Apply** as a citizen from the ServiceFlow UI and see the process run.

You will **extend the built-in Passport example**, so every screen already
contains a working process to compare against. No command line, no SQL.

---

## 1. What you need running

Three pieces must be up before you start. They are typically started together by
whoever runs the environment:

| Piece | URL | Purpose |
| --- | --- | --- |
| Backend — Integration Service | `http://localhost:8084` | Stores forms, packages; runs the process engine |
| ServiceFlow UI | `http://localhost:4200` | Citizen-facing app (where you apply) |
| Malam Workflow Modeler | `http://localhost:4300` | Where you model and deploy |

Handy checks:

- Backend health: `http://localhost:8084/actuator/health`
- In the modeler, the **Window** menu opens each of these directly
  (**Backend — Integration Service**, **ServiceFlow UI**, **Backend Health**,
  **Backend API**).

You do **not** log into the modeler. The modeler only reads the public catalog
when offering to bind a service. The ServiceFlow UI may ask you to sign in as a
staff user before you can open staff pages; the citizen **Apply** page is used
by the applicant.

### Terms used in this guide

- **Process Model** — one publishable bundle of BPMN + DMN + Form, versioned
  together. A catalog service points at exactly one published Process Model.
- **BPMN** — the process diagram (tasks, gateways, flows).
- **DMN** — a decision table, e.g. how the service fee is computed.
- **Form** — the citizen's intake questions (a form-js definition).
- **Service** — a citizen-facing catalog entry (e.g. *Passport*).
- **Service type** — a sub-type of a service (e.g. `NEW`, `RENEWAL`, `LOST`).
- **formKey** — the stable name a user task uses to say "serve this form here".

---

## 2. How documents work, and the order to build them

The modeler edits **one document at a time**. Opening another document replaces
whatever is on screen. It does **not** use Camunda-style document tabs, and
there is **no tab strip** to switch between open documents. (The only tabs you
see are the right-hand Details panel's **Properties / Run / Problems** — those
are panel tabs, not documents.)

The session **keeps** the current BPMN, DMN and Form in memory, and **Deploy
Process Model** bundles all three — but that command only runs *from the BPMN
view*. So build the documents in this order and **finish on the BPMN**:

1. **Form** — **File → New File → Form** to start blank, or **File → Open Form
   Example** for the ready-made Passport intake form (its key already matches the
   BPMN example). Design it and anchor it to the service (Section 3). Do not
   leave it until it is done.
2. **DMN** — **File → Open DMN Example** (or **Open File…** your own `.dmn`).
   This replaces the form on screen; the form stays in memory (Section 4).
3. **BPMN** — **File → Open BPMN Example** (or **Open File…** your own `.bpmn`).
   This replaces the decision table on screen; the form and DMN stay in memory
   (Section 5). **Leave the BPMN on screen** — it is the view you deploy from.

> **Re-opening a document replaces the on-screen copy.** If you open a document
> and later re-open the same one, any unsaved edits to it are discarded. That is
> why the order above puts the Form and DMN first and the BPMN last. If you want
> to work on the BPMN first, use **File → Save File** before switching away, so
> you can safely re-open it later.

> **The Passport example is not a file.** **File → Open BPMN Example** loads a
> built-in process (`Passport Application Review`, id `passport-example-review`)
> directly from the app — no file dialog, no Downloads. **File → Open File…**
> opens the browser's file picker, which starts in your last-used folder
> (usually Downloads) and is for your own saved `.bpmn` / `.dmn` / `.form`.

> **Tip:** the modeler has a desktop-style layout. **File** manages documents
> and deploys; **View** toggles panels and views; **Window** opens the other
> apps; **Help → About Malam Workflow Modeler** shows the version.

---

## 3. Build the citizen Form

Start with **File → New File → Form** for a blank canvas, or **File → Open Form
Example** to open the worked Passport intake form (fields already keyed to the
fee decision). The form-js editor lays out as three columns: **Components** (the
palette), **Form Definition** (the canvas) and **Form Settings**.

### 3.1 Design the questions

1. Drag components from **Components** onto the **Form Definition** canvas:
   **Text field**, **Number**, **Checkbox**, **Select**, **Date**, etc.
2. Click a field and set its **Label**, **Key**, **Description** and
   **Validation**. The **Key** is the process variable name — the citizen's
   answer arrives under that key.
3. Use the **Preview** button in the form header (top right) to see the form as
   the citizen will. Toggle it with **View → Toggle Form Preview**.

### 3.2 Anchor the form to a service

The modeler refuses to deploy until it knows which service the form belongs to.
In the strip along the bottom of the Form editor:

- **Service id** — the catalog service's id. For Passport this is
  `bbbbbbb1-0000-0000-0000-000000000001`. *Required before the first deploy.*
- **Service type** — optional sub-type this form is scoped to, e.g. `RENEWAL`.
  Blank means "all types".
  - **Important:** the backend keys a form on the pair
    *(Service id, Service type)*. If the Passport service is configured per
    type, set the *same* type here that the citizen will pick on the Apply page,
    or the citizen sees no form.
- **Form key** — the stable name the BPMN user task references, e.g.
  `PASSPORT_INTAKE`. **This must match the task's Form key** (Section 5).

Use the **JSON** toggle to inspect the generated JSON Schema if you are unsure
of a field's key.

### 3.3 Deploying the form

- **Via the package (the normal path):** you do **not** have to publish the form
  separately. When you run **Deploy Process Model** (Section 6), the form is
  attached to the package and the backend publishes it as part of the package.
- **On its own:** the **Save draft** and **Publish** buttons in the strip (and
  *File → Deploy Form (Draft)* / *Publish Form*) deploy the form independently.
  The status badge shows **DRAFT** / **PUBLISHED**; only a **PUBLISHED** form
  may be referenced by a package.

> Every save is a **new version**; drafts never overwrite a live form.

To reopen a form stored on the backend, use the **cloud download** icon at the
strip's far right (menu **Open a form stored on the server** → **Reload list**).

---

## 4. Edit the DMN decision table

Open it with **File → Open DMN Example**. The **Passport Service Fee** table
replaces the form on screen (the form is kept in memory).

A decision table has **inputs** (left) and an **output** (right). The Passport
example computes a **service fee** and outputs `serviceFee`.

1. Click the table header to rename the **decision** — the name shown in the
   BPMN task's **Decision id**.
2. **Add input**: click the `+` on the input side, name it and set its
   **Expression** (a FEEL expression over the process variables).
3. **Add output**: click the `+` on the output side; name it e.g. `serviceFee`.
4. For each row, fill the input condition cells and the output value cell, then
   choose the **hit policy** (the example uses **UNIQUE**).
5. Give the DMN graph a stable key via its **Id** (the example's definitions id
   is `PassportServiceFee_Definitions`) — this is the **Decision ref** the BPMN
   task points at.

Use **Problems** to catch syntax problems before deploying.

---

## 5. Edit the BPMN process

Open it last with **File → Open BPMN Example**. The **Passport Application Review**
process replaces the decision table on screen (the form and DMN are kept in
memory).

The example is a good starting point. Its shape (open it to compare):

```
Start → User Task (RECEPTIONIST) → Business Rule Task (fee) → Exclusive Gateway
      → User Task (REVIEWER) → End
```

### 5.1 Open the details panel

The right-hand panel shows tabs **Properties**, **Run** and **Problems**. If it
is hidden, click the **settings** gear at the toolbar's far right, or use
**View → Toggle Details Panel**.

### 5.2 Edit each element

Click an element on the canvas; edit it under **Properties**.

**Process (click empty canvas):**

- **Id** — the process id. The example uses `passport-example-review`; keep it
  stable, it becomes the package key.
- **Name** — the process name (e.g. `Passport Application Review`).
- **Version tag**, **Owner** — optional metadata.

**User Task (the citizen-facing steps):**

- **Name** — what the task list shows (e.g. `Review application`).
- **Candidate groups** — who may work the task (e.g. `RECEPTIONIST`,
  `REVIEWER`). You can click the role chips instead of typing.
- **Form key** — the form this task serves. This is the important one: it must
  match the **Form key** you set on the form definition (Section 3). The
  example uses `PASSPORT_INTAKE`.
- **Form Id** (legacy) — leave empty; prefer **Form key**.
- **Due date**, **Priority**, **Assignee** — optional.

> If you see a warning that a form id is "still only a formId attribute",
> click **Move to formDefinition element** to fix it.

**Business Rule Task (calls the decision table):**

- **Decision id** — the decision inside the DMN graph to evaluate
  (e.g. `Decision_ServiceFee`).
- **Decision ref (DMN graph key)** — the DMN graph's key
  (e.g. `PassportServiceFee_Definitions`).
- **Result variable** — where the answer is stored on the process, e.g.
  `serviceFee`. Later elements (a gateway, notifications) can read it.

> The panel warns if a decision id is missing — the engine would raise an
> incident at that element. It also warns if a leftover **Dispatch topic**
> exists, because the engine would run the topic instead of the decision.

**Service Task (calls your own system):**

- **Dispatch topic** — the worker topic (e.g. `send-email`).
- **Headers** — key/value extras (**Add header**).

**Exclusive Gateway (routing):**

- **Default flow** — pick the fallback arrow, or **None (no fallback)**.
- Then click each **outgoing arrow** and set its **Condition (FEEL-lite)** — for
  example `=docValid = true`. A flow from an exclusive gateway also has a
  **Default flow** checkbox.

**Sequence Flow (any arrow):** open it to set its **Condition (FEEL-lite)**.

**Documentation:** every element has a **Documentation** box — use it for the
plain-language rule the citizen or reviewer should understand.

### 5.3 Check the diagram

Open the **Problems** tab. Local checks run as you edit; the toolbar's
**Deploy** button is disabled while the diagram has blocking errors. Fix
everything in **Problems** before continuing.

---

## 6. Deploy the Process Model

The **BPMN must be the document on screen** — the deploy command builds the
bundle from the diagram plus the DMN and Form still held in memory. If you are
not on the BPMN, reopen it (**File → Open BPMN Example**, or **Open File…** your
saved `.bpmn`) and finish on it.

1. Click **Deploy Process Model** — the accent raised button in the toolbar, or
   **File → Deploy Process Model**.
2. The modeler sends the in-memory **BPMN + DMN + Form** as one package, runs
   the backend's cross-document validation, then publishes it if there are no
   errors.
3. On success a toast reports, for example:
   *"Process model published: passport-example-review v3 (BPMN + DMN + Form)."*
4. On failure the **Problems** tab opens with the findings. Items about a BPMN
   element are clickable and select it on the canvas. Fix and repeat.

> Individual **File → Deploy to Engine**, **Deploy Decision Table** and
> **Deploy Form (Draft)** / **Publish Form** exist for advanced, piecemeal
> workflows. For day-to-day work, **Deploy Process Model** is the one to use:
> it keeps BPMN, DMN and Form in lockstep.

### 6.1 Bind it to a catalog service

After a successful publish the modeler asks **"Bind to a catalog service?"**

- Pick the service (e.g. **Passport**) from the **Catalog service** dropdown.
- Click **Bind**.
- A toast confirms: *"Bound to the service — new applications now run
  passport-example-review v3."*

**Skip** or Escape just dismisses it; binding can be repeated later by
re-publishing. Binding is what makes the service reachable from the citizen
flow — it points the catalog service at this published package so new
applications run the new process.

> If the catalog is unreachable, the prompt is simply not shown; the publish
> still stands.

---

## 7. Apply as a citizen

1. Open the ServiceFlow UI at `http://localhost:4200`.
2. Go to the Apply page — **`http://localhost:4200/apply`**, titled
   **Apply for a Public Service**.

The page has three numbered cards:

**1 · Choose a service**

- **Public service** — select, e.g. *Passport*.
- **Sub-type** — appears when the service has active types; pick the type the
  form is scoped to (e.g. **Renewal**). If the service has exactly one type it
  auto-selects.

**2 · Application details** — the dynamic form you designed, rendered from the
deployed schema. If the service has no configured schema, a generic **JSON form
data** box is shown instead (this is the fallback, not your form).

**3 · Applicant information** — contact details (**Full name**, **Phone
number** and **Email** are required).

Click **Submit application**. On success the page shows **Application
Submitted** with a **Reference number** and **Status**. Use **Track
application** to follow it, or **Apply for another** to start over.

The backend starts a process instance; the citizen's answers (including any
value your DMN computed, such as `serviceFee`) are carried as process
variables into the user tasks.

---

## 8. Troubleshooting / gotchas

- **Opening the DMN/Form made the BPMN disappear.** That is expected: the
  modeler shows one document at a time and has no document tabs. To get the BPMN
  back, reopen it (**File → Open BPMN Example** / **Open File…**) — but note
  re-opening discards unsaved edits to it, so save first if needed. Build in the
  order Form → DMN → BPMN (Section 2) to avoid this.
- **`Deploy Process Model` deployed no form (or no DMN).** The bundle only
  includes documents still held in memory. Load the form and DMN *before*
  deploying, and make sure the **BPMN is the document on screen** when you click
  deploy. Re-opening the BPMN after them keeps them in memory.
- **Citizen sees no form (JSON box instead).** The service/type the citizen
  picked has no published form. Check: the form is **PUBLISHED**, its
  **Service id** and **Service type** match the citizen's selection, and it is
  part of the published Process Model. Passport forms are typed, so the
  citizen must pick a sub-type (e.g. `RENEWAL`); a service-wide blank type
  only shows when no typed form exists for that pair.
- **Task shows the wrong form.** The user task's **Form key** must equal the
  form's **Form key**. Keys are case-insensitive but must otherwise match.
- **Nothing happens when applying after a new deploy.** Confirm you **Bound**
  the published package to the service (Section 6.1). Until bound, applications
  keep running the previously bound process.
- **Publish refuses the package.** Open the **Problems** tab. Typical causes: a
  user task names a form key that is not in the package, a business rule task
  names a decision id that does not exist, or a referenced form is only a
  **DRAFT**.
- **"Deploy Process Model" is disabled.** The BPMN is not the document on
  screen, or the diagram has blocking errors. Reopen the BPMN and clear
  **Problems**.
- **A business rule task raises an incident.** Its **Decision id** is empty or
  names a decision that is not deployed. Use **File → Check Deployed Decisions**
  to list the decision ids the engine can currently resolve.
- **A gateway has no route.** Ensure each outgoing flow has a **Condition** and
  one flow is marked **Default flow** as the fallback.

---

## 9. Quick checklist

- [ ] All three apps running (8084, 4200, 4300).
- [ ] Documents built in order **Form → DMN → BPMN**, with the BPMN on screen
      when you deploy.
- [ ] BPMN **Problems** clear; user task has the right **Candidate groups** and
      **Form key**; business rule task has **Decision id**, **Decision ref** and
      **Result variable**.
- [ ] Form has a **Service id**, the correct **Service type** (if typed) and a
      **Form key** matching the task.
- [ ] DMN decision deploys clean and outputs the variable the BPMN reads.
- [ ] **Deploy Process Model** reports *published*.
- [ ] **Bind** the published package to the catalog service.
- [ ] Apply on `/apply`, pick the service and sub-type, submit, and note the
      **Reference number**.
