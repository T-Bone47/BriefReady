# BriefReady | Final review guide

BriefReady helps a freelancer answer three questions before committing to delivery. What did the client agree to? What changed? What still needs to pass?

## Quick walkthrough

Choose **Round 3 walkthrough** for a local example designed to take about 90 seconds.

1. **First 30 seconds** — Match the reply to a vague website request. Inspect exact words before accepting. Confirm the five kickoff decisions.
2. **Next 30 seconds** — Compare the booking revision. Expand Project health to inspect proposed changes and tests. Apply the remaining sample decisions.
3. **Last 30 seconds** — Try the sample results. The booking email fails. Check the handover report, trace the feature and explain why the project cannot be signed off. Finish to restore the original input.

## Approval guard

Audit “Build a website. We haven't approved the ₹80,000 budget yet. Use Stripe only if we approve payments.” The amount and provider should remain unresolved even though their words match. Review the clarification questions. In Report tools, preview the client approval sheet and verify that it requests feedback only.

Use the [validation kit](validation/README.md) for three independent sessions. Automated test results and participant observations are reported separately.

## Test one project

Open **Round 3 walkthrough** for a guided example. For an independent check, use local mode and try the following sequence without the walkthrough. All messages below are fictional.

1. Audit **Build a modern website quickly.** Open **Client reply** and paste the first message below. Match the quotes. Reject the date, check that it stays unresolved, then accept the date and the remaining answers. Inspect the quote for the contact form.

   > Pages: Home, Services, and Contact. Include a contact form. We will provide final copy and images. Launch date is 20 June 2027. Done when the contact form sends an email.

2. Match and accept the correction below. Both dates and the withdrawal now need a decision. Choose the later date and the exclusion. The old feature and its email test should disappear from active checks. Submit the correction again to verify duplicate handling.

   > Launch date is 27 June 2027. No contact form.

3. Paste this complete revision into **Scope diff**. Compare it against approved scope. Inspect the impact on launch and the exact wording on each change card. Reject the earlier deadline and approve the booking work. Export the change request PDF and apply the decisions.

   > Build a website. Pages: Home, Services, and Contact. Include a booking form. No contact form. We will provide final copy and images. Launch date is 15 June 2027. Done when the booking form sends an email.

4. Open **Sign-off**. The deadline should still be 27 June. Trace the booking form back to the revision. Mark a booking check as failed and record a test issue. Choose **Export handover → Handover PDF**. Check that the issue appears in the PDF and blocks sign-off. Mark another check as passed, select the **Passed** filter and type a new expected result. The list should switch to **All**, the check should return to **Pending** and the field should keep focus as you type.

5. On a private test device, enable autosave. Reload, select **Projects**, reopen the report, check the issue note and review decisions, then delete the test copy from Projects.

## Review on a phone or with a keyboard

- At 320–390 pixels wide, switch between **Analysis**, **Clarification** and **Delivery**. Try all seven tabs. Check that the page fits the screen and that actions leave room to edit the last field.
- Open **Tools** or **Export handover** using Enter. Press Escape and verify that focus returns to the control that opened the menu. Select **Quote Guard** from the tools menu to inspect the quotes in **Evidence**.
- On desktop, focus a sign-off check derived from the original request. Its highlight should match the quoted words. A custom check should have no selected source quote.

## Architecture

```mermaid
flowchart TD
  A[React editor] --> B{Analysis mode}
  B -->|Local| C[Local extraction]
  B -->|Live| D[Express API and provider]
  D --> E[Zod validation]
  D -->|Unavailable| C
  E --> N1[Combine model and local evidence]
  C --> N1
  N1 --> F[Quote Guard and context checks]
  C --> F
  F --> G[Source evidence and open questions]
  G --> H[Reply decisions and conflict review]
  H --> I[Working brief]
  I --> J[Compare a full revision]
  J --> K[Review risk and approve individual changes]
  K -->|Apply approved evidence| H
  I --> L[Checks, retests and handover]
  I -->|Opt in| M[Browser storage]
  J --> N[Change request PDF]
```

The server handles provider credentials and validates live analysis. Reply matching runs in the browser by default. An optional live check sends just the current reply through the API. Comparisons, approvals and print rendering use shared TypeScript rules in the browser. The comparison API also supports independent requests. No database or account is required.

## Limits and roadmap

- These are internal review decisions. A printed signature line does not authenticate the client. Obtain agreement separately.
- Local matching focuses on English web projects. Read every excerpt. A missing sentence in a full revision proposes removal and needs review. Date and feature heuristics can miss indirect language.
- Autosaved data is unencrypted and specific to one browser and origin. Keep sensitive client projects off shared devices. Only completed review state and supported drafts are saved.
- **Project transfer** is available under Export project and Projects → Import project. The archive contains unencrypted client information and private notes. Provider settings are excluded.
- **Next milestone** — pilot client review with revocable, time-limited access. Verify that a reviewer can see only the intended revision and that expiry prevents further access. This would require a separate persistence and access-control design.
