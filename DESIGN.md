# BriefReady design notes

## Hackathon walkthrough

1. Select **Website redesign**. The local preview flags “modern” and “quickly” and shows which kickoff decisions are missing.
2. Choose **Run evidence audit**. Gemini mode sends the text to Google through the server. For an offline demo, first open the mode control in the header and choose local analysis.
3. Use **Evidence** to follow a highlighted phrase to its interpretation. Open **Project readiness** to jump to a missing requirement.
4. Edit the **Project brief**, select the questions worth asking, then use **Preview** to check the outgoing message before copying it.
5. Mark a checklist item complete and export the report.

## Interface choices

- The editor stays visible during analysis. Cancel stops the browser from waiting. A request already sent may still be processed.
- In the local preview, green marks confirmed details and amber marks unclear phrases. Missing details have labels and counts because the request contains no corresponding words to highlight.
- Ten text samples cover a vague request, partial ownership, a mixed store brief, conflicting dates, explicit exclusions, a complete request, scope reversals, ambiguous ownership, missing details and named pages. The editor runs a local preview and surfaces ambiguous terms while typing.
- The report keeps the original text beside the evidence on larger screens. A long request can be expanded. The message dialog supports Escape.
- The illustrations, interaction logic and styles live in the existing React, TypeScript and CSS code. Stack and package dependencies are unchanged. The design tools are optional for contributors.

## Recording reference

The supplied recording at 0 and 15 seconds sets the layout for the editor and the report. The paper grid, teal controls, warm lamp, workflow strip and evidence inspector use the original project’s theme and lamp drawing. The grid and light falloff reproduce the reference. The report retains the user’s team name, measures actual results and adds a fourth status for exclusions. The original SVG typewriter and coffee cup share the lamp’s ink and paper palette. The readiness ring counts confirmed kickoff decisions separately from the Quote Guard match rate.

On small screens the report navigation sits directly below the score. Selecting a different tab hides the original request to leave space for editing. Opening the Quote Guard log returns to Evidence.

## Reference shelf

These links record the design resources considered. The site does not load components, scripts or data from these services.

| Resource | Focus |
| --- | --- |
| [ThinkUI](https://thinkui.xyz) | Visual hierarchy and restraint |
| [Uizze](https://uizze.com) | Independent critique, UI states and visual checks |
| [Outclass](https://outclass.design/) | Layout and typography references |
| [Emil Kowalski](https://emilkowal.ski/ui/great-animations) | Short interaction feedback and reduced motion |
| [Vercel Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines) | Focus, keyboard controls and form feedback |
| [HorizonX](https://horizonx.so) | Component composition |
| [React Bits](https://reactbits.dev/components/animated-list) | List selection feedback |
| [Aceternity UI](https://ui.aceternity.com/components/tabs) | Active tab visibility |
| [Magic UI](https://magicui.design/docs/components/highlighter) | Highlighting exact source phrases |
| [Fancy Components](https://fancycomponents.dev/) | Small visual details and interaction examples |

## Regression checks

Run `npm run build`, `npm --prefix server run build` and `npm run server:test` after installing the dependencies in both directories. Check the intake screen at 320, 390, 768, 1024, 1366 and 1440 CSS pixels wide. Check both themes, file import and undo, overlong input, cancellation, service outage, report filters, editing, preview and checklist progress. Use sample text for online tests.
