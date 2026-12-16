# PrePurchasing Docker sandbox

Use this sandbox for local investigation, demos and accessibility testing. It runs the real MVC application, SQL Server 2022 and Elasticsearch with fictional data. Anyone who can reach the local port can sign in. Use only synthetic information and keep the port on loopback.

## Start

Run these commands from the repository root with Docker Desktop running Linux containers. The initial build needs internet access for images, NuGet, npm and the versioned DataTables assets. On Apple silicon, Docker must be able to run the SQL Server `linux/amd64` image.

```sh
docker compose -f .devcontainer/docker-compose.sandbox.yml up --build --wait
```

Open [local sign-in](http://127.0.0.1:5285/LogOn). If you set `SANDBOX_PORT`, replace `5285` in every local link in this guide with your chosen port.

Tab to **Login ID**, enter a login below, Tab to **Sign in as user** and press Enter. Use **Logout** to switch roles. Keep separate browser profiles if you need simultaneous sessions.

| Login ID | What to try in Sandbox Lab |
| --- | --- |
| `requester` | Open [DEMO-1001](http://127.0.0.1:5285/Order/Review/1) under **Your Open Orders**, review three waterproof notebooks and the comment, or create a request. Search for `notebooks` in the header. |
| `approver` | Open **Pending your action**, then **DEMO-1001**. **Review Decision** has Approve and Deny. Approval moves it to the account manager. Denial requires a comment. |
| `manager` | After approval, inspect the account manager's pending order and missing-account warning. The fixture deliberately has no financial account. |
| `purchaser` | Review the [completed order DEMO-1002](http://127.0.0.1:5285/Order/Review/2) for index cards. |

The orders have fixed December 2026 dates. Relative labels change with the current day. Use [all order history](http://127.0.0.1:5285/History?selectedOrderStatus=All) to bypass the default 90-day filter.

## Create a request without campus services

1. Sign in as `requester` and choose **Request a new order**. The single workgroup opens directly.
2. Enter a justification such as “Restock sample trays”. Choose **Example Supplies** from the vendor list. Enter **Riley Requester** for delivery and select **Lab receiving**.
3. In the first line enter quantity **2**, leave **Each**, enter **Sample trays** for the description and **12** for the price.
4. Select **Approver & Account Manager**. Choose **Alex Approver** and **Morgan Manager**. This path skips chart lookup and financial validation.
5. Enter a future **Date Needed** in MM/DD/YYYY format. Choose **Create** and confirm. The review page shows the generated request number. Sign in as `approver` to see it in the pending list.

The dashboard and review pages use SQL immediately. Order history, free-text search and some lookups use a snapshot built on startup. Refresh it after edits while the sandbox is running.

```sh
docker compose -f .devcontainer/docker-compose.sandbox.yml run --rm --no-deps index
```

## Stop, reset or run another checkout

Use the standalone Compose file by itself. The regular devcontainer and its database are separate. Re-run the start command to rebuild from edited source and keep data. Stop without deleting SQL or sign-in keys with the following command.

```sh
docker compose -f .devcontainer/docker-compose.sandbox.yml down
```

For a fresh fixture, including after changing the seed, remove the project's volumes. This discards its edits, queued notifications and local sign-in keys.

```sh
docker compose -f .devcontainer/docker-compose.sandbox.yml down --volumes
docker compose -f .devcontainer/docker-compose.sandbox.yml up --build --wait
```

Reload the login page after reset. Browser storage survives Docker resets. If prompted to restore a draft, decline or use a fresh private window.

For schema changes, edit the table definition in [PurchasingTP.AzureDb](../PurchasingTP.AzureDb/dbo/Tables) and rerun the start command. Adding a nullable column normally preserves local edits. For a required column without a default, update [the fixture inserts](../sandbox/seed.sql) and reset the sandbox so the new rows receive values. See the [database guide](DATABASE.md) for the build options and read-only schema comparison steps.

The defaults are project `purchasing-sandbox` and port `5285`. For another checkout, set **both** values before starting. Keep them set for stop, reset and checks too.

```sh
export SANDBOX_PROJECT=purchasing-review
export SANDBOX_PORT=5286
docker compose -f .devcontainer/docker-compose.sandbox.yml up --build --wait
```

With these values, use [sign-in on port 5286](http://127.0.0.1:5286/LogOn).

For startup problems, inspect the service status and logs. A successful start leaves `database` and `index` exited with code 0.

```sh
docker compose -f .devcontainer/docker-compose.sandbox.yml ps -a
docker compose -f .devcontainer/docker-compose.sandbox.yml logs --tail=60 database index app web sql search
```

## Browser checks

With a freshly seeded sandbox running, use Node 22.18 or later on the host. Only these optional checks need host Node.

```sh
cd sandbox/checks
npm ci
npx playwright install chromium
npm run smoke
npm run a11y
```

Both commands use Chromium, sign in via the keyboard and check the dashboard, requester review, search, history, new request form and pending approval. The checks fail on a broken journey, browser script exception, HTTP error or off-site request. **npm run a11y** also runs axe WCAG 2.0, 2.1 and 2.2 A/AA rules, prints findings by state and writes `sandbox/checks/axe-results.json`. Findings are informational. Test keyboard reachability, visible focus, zoom and screen reader output separately.

To exercise submission too, run `npm run smoke -- --create` from the same directory. Each run creates one order and checks that the approver can see it. Neither check approves or denies orders. Reset if DEMO-1001 has moved past the approver or you want to remove test requests.

## Isolation and limits

- The Docker build excludes host app settings, environment files and user secrets. It publishes MVC with built frontend assets. No Vite server, host source mounts, dev certificate or real credentials are needed.
- Only the nginx proxy publishes a port, on `127.0.0.1`. The application, initializers, SQL and search run on a Docker internal network. A browser policy restricts subresources and forms to the local site. The sandbox build omits analytics and Finjector scripts and serves checked DataTables assets locally. Ordinary external help links can still navigate away.
- `LocalLogin:SandboxName` scopes cookies to the project, disables CAS and requires Development with local login enabled. The existing local login still checks active database users and normal permissions. Leave the sandbox setting unset for ordinary development.
- Docker builds [PurchasingTP.AzureDb](../PurchasingTP.AzureDb/PurchasingTP.AzureDb.sqlproj) for SQL Server 2022 and uses SqlPackage to publish it to the local container. Only this Docker build imports [Seed.targets](../sandbox/Seed.targets), which adds [seed.sql](../sandbox/seed.sql) to grant local application access and insert fixtures once. Normal builds of the database project contain no sandbox users or data.
- The order and lookup index builders run once per start. No scheduler, mail sender, data sync or Aggie Enterprise worker runs. Notifications stay in local SQL.
- Campus directory, vendor/address search, chart validation, account-funded completion, live financial submissions and Azure attachments are outside the sandbox. Use the seeded choices above. Pages requiring other external scripts may have limited functionality.
