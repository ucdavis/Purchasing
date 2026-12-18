# PrePurchasing

PrePurchasing is a web application designed to streamline the steps required for making campus acquisitions. It allows users to submit any type of order request, including KFS, MyTravel, DPO/DRO/PR, and other campus services. It also aids in departmental approval processes associated with order requests, and integrates seamlessly with DaFIS/KFS.

PrePurchasing was developed in the open by programmers in two colleges and one school, with further integration by the Kuali KFS team. Any programmer on campus has the opportunity to view the code as it's being written and contribute what is important to their clients, and the tools used (GitHub) make it easy to manage and accept these changes. Project management is handled by another tool (Trello), also accessible to anyone, allowing efficient collaboration between programmers on and off campus.

Even more important is the open collaboration between programmers and the clients of the system. From the creative and motivated group of programmers to the dedicated beta testers to the business-savvy steering committee, this is a genuine team effort. A built-in feedback system (UserVoice) allows instant collaboration between beta testers and programmers; a user can report a bug or vote on a feature suggestion right in the application itself, and the programmers can see how popular suggestions are and make changes to the system. Questions about using the system are efficiently routed to the community manager for resolution, and if a question has been asked before it becomes part of an automatic Frequently Asked Questions (FAQ) list.

Also of note, PrePurchasing is a cloud application, which means instead of being housed on servers in the campus data center, it runs on services on the Internet (Microsoft Azure). Like the electricity in your home, PrePurchasing can be adjusted to meet the demands placed on it. And like your utility bills, the campus only pays for how much of it is being used. This is much less expensive than buying an equivalently robust system and housing facility. And the use of cloud-based tools provides better access to everyone; all of the tools mentioned in developing PrePurchasing are also cloud-based.

As a result of this agile, cloud-based development process, PrePurchasing has steadily morphed into an intuitive time- and effort-saving system, and can continue to adapt to the changing business needs of the campus. The entire effort has taken less than a year from start to finish.

The people involved, from all over campus, are the real heroes in this story:

http://prepurchasing.ucdavis.edu/humans.txt

If you want to learn more about PrePurchasing, please see our website at:

http://ucdavis.github.com/Purchasing/index.html


# Development

## Run the Docker sandbox

With Docker Desktop running, start a seeded copy of the current checkout from the repository root.

```sh
docker compose -f .devcontainer/docker-compose.sandbox.yml up --build --wait
```

Open [local sign-in](http://127.0.0.1:5285/LogOn) on the default port. If you set `SANDBOX_PORT`, replace `5285` in the URL with that value.

Use **requester** to view DEMO-1001 or request a new order. Log out and use **approver** to review a pending request. Use fictional data only. No host SDKs, .NET user secrets, CAS account or campus services are needed.

The database persists across starts. To reset just this sandbox, remove its volumes and start again.

```sh
docker compose -f .devcontainer/docker-compose.sandbox.yml down --volumes
docker compose -f .devcontainer/docker-compose.sandbox.yml up --build --wait
```

See the [sandbox guide](docs/SANDBOX.md) for order entry, search refresh, isolated ports, keyboard testing and the Playwright and axe checks.

## Check accessibility locally

With the seeded Docker sandbox running, use Node 22.18 or newer. Install the browser tools once from the repository root.

```sh
npm ci --prefix sandbox/checks
(cd sandbox/checks && npx playwright install chromium)
```

Run `npm run a11y` to walk the main screens with Playwright and axe. Open `output/playwright/accessibility/index.html` for screenshots and WCAG 2.1 A and AA findings. The scan leaves orders and preferences unchanged.

See the [accessibility guide](docs/ACCESSIBILITY.md) for the screens covered, how to read findings, strict mode and manual keyboard checks. These checks run on demand only.

## Set up ordinary development

Install the SDK selected by [global.json](global.json),
then run `dotnet tool restore` from the repository root before a Release build.

This project uses devcontainers, so make sure you have docker setup and then install the devcontainer extension for VSCode if necessary.

See [the database project guide](docs/DATABASE.md) to build the schema on macOS,
Linux or Windows and compare it with a database without deploying changes.

## SSL certs (one time setup for HTTPS)

For HTTPS, set up your dev certs the first time you run a local .NET project. This is a one time setup for your machine, and you can use the same cert for all your projects. For local HTTP without certificates, see [Local login](#local-login).

The setup is different for Windows and Mac/Linux, so make sure to follow the instructions for your OS:

### Mac/Linux

```bash
# 1 Clean out any old dev-certs (optional)
dotnet dev-certs https --clean

# 2 Create and trust a fresh cert (adds it to macOS keychain)
dotnet dev-certs https --trust

# 3 Export that cert to PFX so Kestrel can load it
mkdir -p ~/.aspnet/https
dotnet dev-certs https \
  -ep ~/.aspnet/https/aspnetapp.pfx \
  -p CaesLocalDevCertPW
```

### Windows

```powershell
# 1 Clean old ones
dotnet dev-certs https --clean

# 2 Create + trust (adds to Windows Cert Store)
dotnet dev-certs https --trust

# 3 Export PFX
$certPath   = "$env:USERPROFILE\.aspnet\https"
New-Item -ItemType Directory $certPath -Force | Out-Null
dotnet dev-certs https `
  -ep "$certPath\aspnetapp.pfx" `
  -p CaesLocalDevCertPW
```

### Windows (WSL)

If you work entirely inside WSL 2, just run the mac/Linux commands inside your WSL shell.

### What is this doing?

We setup a dev cert on your local computer and store it in a specific place. Our `docker-compose.yml` file mounts that location into the dev container, and we set some env variables (in `devcontainer.json`) to tell the .net core web server to use that cert.

## Configuration

You'll want to update your appsettings.Development.json file with all of the config settings your need.  Look in 1pass for the settings.

## Running the app

Install Node.js 22.18 or newer as well as the .NET SDK. From the repository root:

```sh
npm start
```

This starts `dotnet watch` at `http://localhost:44395`; Purchasing starts Vite for
frontend hot reload. Debug and Release builds install client dependencies
automatically on first checkout and after package changes. No separate npm
install is required.

In Visual Studio, set Purchasing.Mvc as the startup project and press F5 using
the Purchasing.Mvc or IIS Express profile. The existing HTTPS application URLs
remain available. The development VS Code launch also starts Vite. See
[frontend development](docs/FRONTEND.md) for configuration and built-asset mode.

### Local login

Local login is off by default. To enable it for your own machine, run this from
`Purchasing.Mvc`:

```bash
dotnet user-secrets set "LocalLogin:Enabled" "true"
```

This setting is stored outside the repository, so developers do not need to edit
tracked launch settings. In the `Development` environment, `/LogOn` then offers
normal CAS sign-in or passwordless sign-in using an existing, active user's login
ID. The selected user keeps their normal database permissions. No users or seed
data are created; the configured database must already contain the user.

To return to normal CAS-only login:

```bash
dotnet user-secrets remove "LocalLogin:Enabled"
```

Restart the app after changing the setting. The local login endpoint is unavailable
outside `Development`, even when the flag is enabled. Keep this mode on your local
machine: anyone who can reach it can sign in as an active user.

For local HTTP without certificate setup, run this from `Purchasing.Mvc` in a
bash or zsh shell after setting the user secret above:

```bash
ASPNETCORE_ENVIRONMENT=Development dotnet run --no-launch-profile --urls http://localhost:44395
```

Open `http://localhost:44395/LogOn`. Without a launch profile, set `Development`
explicitly; the local-login preference still comes from your user secrets.

## .NET 10 upgrade validation

See [the upgrade and manual testing plan](docs/NET10-UPGRADE.md) for the eight
AutoMapper replacements, the combined acceptance checklist, and deployment checks.

## Modern frontend

Away Status and Order Review have optional Tailwind/daisyUI Razor views. Away
Status uses a Cally date picker; Order Review adds a request summary, section
navigation, and responsive styling while retaining the existing review controls.
The legacy interface remains the default. Set `ModernUi:Enabled` to true and add
login IDs to `ModernUi:AllowedLogins` to select the modern view for those users.
Both views share the same controller; unconverted pages retain their existing
views and layouts. See [frontend development and migration](docs/FRONTEND.md) for
configuration examples, Vite setup, shared styles, optional React, and publishing.

## Search

See [how search works](docs/SEARCH-BACKENDS.md) for indexed data, queries and
access control, indexing and recovery, configuration, and local integration tests.

See [telemetry configuration](docs/TELEMETRY.md) for structured logging, tracing, metrics, and OTLP export.
