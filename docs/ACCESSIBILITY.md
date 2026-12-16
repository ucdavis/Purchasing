# Run a PrePurchasing accessibility review

The manual scan runs Chromium against the [seeded sandbox](SANDBOX.md) and checks rendered screens with axe-core. The default scope is WCAG 2.1 Level A and AA, including the applicable 2.0 rules. No CI job runs this scan.

## First run

From the repository root with Docker Desktop and Node 22.18 or newer, start the sandbox and install the browser tools. Skip the first command if this checkout is already running.

```sh
docker compose -f .devcontainer/docker-compose.sandbox.yml up --build --wait
npm ci --prefix sandbox/checks
(cd sandbox/checks && npx playwright install chromium)
```

For each review, run the following commands from the root. The second command opens the report on macOS. On other platforms, open the HTML file directly in your browser.

```sh
npm run a11y
open output/playwright/accessibility/index.html
```

Repeat the Compose command after editing the app to build the version you want to check. The default address is `http://127.0.0.1:5285`. Keep `SANDBOX_PORT` set when using a [second checkout](SANDBOX.md#stop-reset-or-run-another-checkout), or pass a complete loopback origin such as `A11Y_BASE_URL=http://localhost:5286 npm run a11y`. The latter takes precedence. The scanner requires the sandbox sign-in page and blocks off-site requests. Use fictional information only.

## What the walkthrough covers

Each journey uses a new browser context. The scan signs in through the keyboard, opens the real pages and waits for their controls and data. It allows GET and HEAD requests and the local sign-in POST. It does not create, approve or deny orders, save preferences or submit financial information.

| Area | States and interactions |
| --- | --- |
| Sign-in | Local form and unknown login ID error |
| Requester | Dashboard, DEMO-1001, favorite dialog, favorites and saved requests |
| Order entry | Blank request, vendor choices, approver and manager routing, required-field errors, vendor, shipping address and save-for-later dialogs |
| Search and history | Search matches, no results and syntax error, all history, empty filtered table, clearing the filter and keyboard sorting |
| Account and help | Profile, column preferences, edit email, away status, help, and each role’s email preferences |
| Other roles | Approver queue and review controls, manager dashboard and purchaser review of DEMO-1002 |

The approver needs DEMO-1001 to be pending. If it has moved on, use a separate fresh sandbox or [reset the existing one](SANDBOX.md#stop-reset-or-run-another-checkout) if you can discard its local edits. History uses all dates to include the fixed fixtures.

## Read the results

Choose **Level A** or **Level AA** to see just that level’s rules, counts and evidence. Use **All levels** for the full AA target, which includes Level A. The numbers beside the filters count flagged elements across all roles, including repeated controls in different states. Levels come from axe’s WCAG tags and are independent of impact ratings such as serious or critical.

Selecting a level initially shows screens with violations. Use **Show** to include other screens or choose **Needs human review** for checks axe could not decide at that level. These checks are counted separately. Refine the screen list by role or choose a rule in the chart to highlight its findings. Expand a screen to see its screenshot, CSS selectors, HTML, impact and axe guidance. **Reset filters** restores the complete report.

Each run replaces `output/playwright/accessibility/index.html` and `results.json`. The HTML is self-contained. Copy it before another run to compare changes. The earlier `sandbox/checks/axe-results.json` array remains available. All three files are ignored by Git. Treat screenshots, markup and URLs as local test artifacts.

| Command | Behavior |
| --- | --- |
| `npm run a11y` | Show findings and return success when the scan completes. |
| `npm run test:a11y` | Return exit code 1 when axe finds violations. Set `A11Y_REPORT_ONLY=true` for advisory behavior. |
| `npm run a11y -- --wcag22` | Include the additional WCAG 2.2 A and AA rules supported by the installed axe version. |

Setup errors, failed interactions, unexpected HTTP or network errors, axe exceptions or scanning zero states fail either mode. For example, a dropped stylesheet connection can change contrast results even if the page loads. A failed journey is listed in the report and other journeys can still finish. The invalid search example expects a 400 response with the syntax alert.

## Check by hand

Use a keyboard to repeat the task. Check that focus stays visible, follows a sensible order, enters dialogs and returns to the trigger after Escape. Verify announced field names, errors, search counts and status changes with a screen reader. Check readability at 200% zoom and reflow at 320 CSS pixels. Record the role, screen, control, steps and observed result. Automated results alone cannot establish conformance.
