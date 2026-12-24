# contracts

Organize your contracts and keep visibility over them in one place.

## 🚀 Live Demo

**Try it out now!** Visit our live demo at: [https://la3mmchen.github.io/contracts](https://la3mmchen.github.io/contracts)

The demo showcases all the features below with sample data. **No installation or API server required!** The app automatically runs in demo mode when deployed to GitHub Pages.

## ✨ Features

- 📝 **Easy Contract Management** - Add, edit, and organize all your contracts in one place
- 🏷️ **Reference Number Tracking** - Store and search important contract identifiers like purchase orders, invoice numbers, and account references
- 💰 **Track Any Currency** - Optionally record an amount in euros (default), dollars, pounds, and 7 other major currencies
- 🗂️ **Grouped List View** - Group contracts by category, person, or last-updated time, with collapsible sections
- 🩺 **Coverage Matrix** - Visual health-check dashboard grouping contracts by life category (Housing, Mobility, Insurance…) that highlights covered baselines and nudges you about missing necessities, with an optional per-person filter
- 🔗 **Dependency Warnings** - Get alerted on a contract when a connected contract is cancelled or expiring within 30 days, so you don't forget to cancel dependents
- 🔍 **Find Anything Fast** - Search contracts by name, company, reference number, or filter by type and status
- 📄 **Paperless Integration** - Link documents from Paperless-ngx by tag or correspondent
- 📱 **Works Everywhere** - Use on your phone, tablet, or computer - always looks great
- 📤 **Export Your Data** - Download contracts as markdown files or backup everything at once
- 🔒 **Keep Your Data Safe** - Automatic backups and protection against losing your work

![contracts](./docs/images/sneak-peek.png)

**⚠️ Data Storage Warning: Contracts are stored as individual JSON files on disk. While this works for personal use, consider backing up your data regularly to prevent potential data loss.**       

## Usage

The project consists of 2 parts: a frontend app and an API that stores your data locally. You can use these container images:

* ghcr.io/la3mmchen/contracts-app:latest
* ghcr.io/la3mmchen/contracts-api:latest

### Example 

You can use `docker-compose.yml` file:

```yaml
name: apps
services:
  frontend:
    image: ghcr.io/la3mmchen/contracts-app:latest
    environment:
      API_URL: "https://contracts.yourdomain.com/api"
      APP_NAME: "contracts"
      # Contract Categories (comma-separated)
      CONTRACTS_CATEGORIES: "subscription,insurance,utilities,rent,services,software,maintenance,other"
      # Contract Statuses (comma-separated)
      CONTRACTS_STATUSES: "active,expired,cancelled,terminated,closed"
      # Contract Frequencies (comma-separated)
      CONTRACTS_FREQUENCIES: "monthly,quarterly,yearly,weekly,bi-weekly,one-time"
      # Supported Currencies (comma-separated)
      CONTRACTS_CURRENCIES: "USD,EUR,GBP,CAD,AUD,JPY,CHF,SEK,NOK,DKK"
    restart: unless-stopped

  backend:
    image: ghcr.io/la3mmchen/contracts-api:latest
    environment:
      PORT: 3001
      CONTRACTS_DATA_DIR: "/data"
      # Authentication: a single shared password. The API does not start
      # without it, unless you set AUTH_DISABLED: "true" (e.g. when relying on
      # reverse-proxy basic auth).
      APP_PASSWORD: "change-me"
      # Secret used to sign session cookies. Use a long random string.
      # If unset, it is derived from APP_PASSWORD.
      SESSION_SECRET: "a-long-random-string"
      # Set to "production" when served over HTTPS so session cookies get the
      # Secure flag.
      NODE_ENV: "production"
      # Browser origins that may call the API, comma-separated. Not needed when
      # UI and API share one host.
      APP_ORIGIN: "https://contracts.yourdomain.com"
      # Number of reverse proxies in front of the API. The login limit needs it
      # to see the real client address.
      TRUST_PROXY_HOPS: "1"
    volumes:
      - "/data/contracts:/data"
    restart: unless-stopped
```

### Environment Variables Reference

The application supports the following environment variables for customization:

| Variable | Description | Default Values |
|----------|-------------|----------------|
| `CONTRACTS_CATEGORIES` | Contract categories for organization | `subscription,insurance,utilities,rent,services,software,maintenance,other` |
| `CONTRACTS_STATUSES` | Contract status options | `active,expired,cancelled,terminated,closed` |
| `CONTRACTS_FREQUENCIES` | Payment frequency options | `monthly,quarterly,yearly,weekly,bi-weekly,one-time` |
| `CONTRACTS_CURRENCIES` | Supported currencies (EUR is default) | `EUR,USD,GBP,CAD,AUD,JPY,CHF,SEK,NOK,DKK` |

**Note:** All values are comma-separated strings. If an environment variable is not set, the application will use the default values listed above. The default currency for new contracts is EUR.

**Example Custom Configuration:**
```bash
# Custom categories for a specific business
CONTRACTS_CATEGORIES="software,cloud,consulting,training,hardware,maintenance"

# Custom statuses for workflow management
CONTRACTS_STATUSES="draft,pending,active,review,expired,archived"

# Custom frequencies for different business models
CONTRACTS_FREQUENCIES="daily,weekly,monthly,quarterly,annually"

# Custom currencies for international business (EUR is default)
CONTRACTS_CURRENCIES="EUR,USD,GBP,JPY,CNY,INR,BRL"
```

**Notes:**
- **Reference Field**: Each contract includes an optional reference field for storing important identifiers like purchase order numbers, invoice references, account numbers, etc.
- **Optional Amount**: Recording an amount is optional — you can track a contract without one.
- **EUR Default Currency**: New contracts default to EUR instead of USD
- **Enhanced Search**: Search includes reference numbers for better contract discovery

### Coverage Matrix Configuration

The Coverage Matrix dashboard groups contracts into "life categories" (e.g. Housing, Mobility, Insurance) and checks whether you have a contract covering each baseline necessity. Its configuration lives in a JSON file (`coverage.json`) that is loaded at runtime, so you can customize it **without rebuilding** the app. If the file is missing or invalid, built-in defaults are used.

Use the **Person** dropdown in the header to scope the matrix to a single family member. It is populated from the `familyMember` values on your contracts and defaults to "All persons"; selecting a person recalculates coverage using only that person's active contracts. The dropdown only appears when at least one contract has a person assigned.

The person options are not configured in `coverage.json` — they are read from the `familyMember` field of each stored contract. For example, a contract assigned to "Alice" looks like:

```json
{
  "contractId": "rent-2024-001",
  "name": "Apartment Lease",
  "company": "Skyline Properties",
  "status": "active",
  "category": "rent",
  "familyMember": "Alice"
}
```

With that field set, "Alice" becomes selectable in the Person dropdown.

Each baseline defines `keywords` that are matched (case-insensitively) against a contract's category, tags, name, and company to decide whether it's covered:

```json
{
  "categories": [
    {
      "id": "housing",
      "label": "Housing",
      "baselines": [
        { "id": "rent-mortgage", "label": "Rent/Mortgage", "keywords": ["rent", "mortgage", "lease"] },
        { "id": "electricity", "label": "Electricity", "keywords": ["electric", "power", "energy"] }
      ]
    }
  ]
}
```

#### Per-person baseline needs (adults vs. kids)

Different people often need different baselines — adults may need disability or
life insurance, while kids need accident cover. A category can declare an
optional `familyMember` to scope it to one person/group. When set:

- Only contracts whose `familyMember` matches (case-insensitively, trimmed) are
  counted for that category's baselines.
- The category is shown only when the header Person filter is "All persons" or
  that same person. Categories without `familyMember` apply to everyone.
- Selecting a person in the dropdown narrows further (intersection) on top of
  the category's own scope.

`familyMember` accepts either a single member (`"person1"`) or several
(`["person1", "kid"]`). With an array, the category matches contracts belonging
to **any** of the listed members and is shown for any of them.

```json
{
  "categories": [
    {
      "id": "insurance",
      "label": "Insurance",
      "baselines": [
        { "id": "health-insurance", "label": "Health Insurance", "keywords": ["health", "krankenversicherung"] },
        { "id": "liability-insurance", "label": "Liability Insurance", "keywords": ["liability", "haftpflicht"] }
      ]
    },
    {
      "id": "insurance-adults",
      "label": "Insurance (Adults)",
      "familyMember": "person1",
      "baselines": [
        { "id": "disability-insurance", "label": "Disability Insurance", "keywords": ["disability", "berufsunfaehigkeit", "bu"] },
        { "id": "life-insurance", "label": "Life Insurance", "keywords": ["life insurance", "risikoleben"] }
      ]
    },
    {
      "id": "insurance-kids",
      "label": "Insurance (Kids)",
      "familyMember": ["kid1", "kid2"],
      "baselines": [
        { "id": "child-accident", "label": "Accident Insurance", "keywords": ["accident", "unfallversicherung"] }
      ]
    }
  ]
}
```

Here the base "Insurance" category applies to everyone, "Insurance (Adults)" only
counts contracts belonging to `person1`, and "Insurance (Kids)" counts contracts
belonging to `kid1` or `kid2`. The `familyMember` value(s) must match the
`familyMember` set on the relevant contracts.

To override it in Docker, mount your own file over the served default:

```yaml
services:
  frontend:
    image: ghcr.io/la3mmchen/contracts-app:latest
    volumes:
      - "./coverage.json:/usr/share/nginx/html/coverage.json:ro"
```

## 🔐 Authentication

The app has built-in authentication using a **single shared password**.

- **Set `APP_PASSWORD`** on the API (and ideally a long random `SESSION_SECRET`). The frontend then shows a login screen, and all API routes except `/api/health` and `/api/auth/*` require a valid session.
- **Without a password the API does not start.** To run it without a login on purpose, set `AUTH_DISABLED=true`, for example behind a reverse proxy that asks for a login. `npm run dev` and the `docker-compose.yml` in this repository do that for local use. If both are set, the password wins.
- The GitHub Pages demo has no API and is not affected.

**Login limit:** 10 failed logins per client address in 15 minutes, then `429` until the 15 minutes are over. After 100 failures across all addresses, each address gets 3 attempts instead of 10. Behind a reverse proxy, set `TRUST_PROXY_HOPS` to the number of proxies. If it is too low, all visitors count as one client and can block each other; if it is too high, clients can fake their address.

**Upgrading:** an API without `APP_PASSWORD` now needs `AUTH_DISABLED=true`, a UI on another host or port than the API needs `APP_ORIGIN`, and an API behind a proxy needs `TRUST_PROXY_HOPS`.

How it works: submitting the password to `POST /api/auth/login` returns an `HttpOnly`, `SameSite=Lax` session cookie holding an HMAC-signed token (stateless, 7-day expiry — no server-side session store). The browser sends it automatically on subsequent requests; a "Log out" action is available in the app menu.

**Machine clients (backup cron, CI, scripts):** set `API_TOKEN` and send it as `Authorization: Bearer <token>` (or `X-API-Key: <token>`). This is a separate credential from `APP_PASSWORD` so it can be rotated independently, and avoids the login round-trip:

```bash
curl -fsSLo backup.json \
  -H "Authorization: Bearer ${API_TOKEN}" \
  "https://contracts.yourdomain.com/api/contracts/export/json"
```

| Variable | Description | Default |
|----------|-------------|---------|
| `APP_PASSWORD` | Shared login password. Required unless `AUTH_DISABLED=true`. | *(unset)* |
| `AUTH_DISABLED` | `true` runs the API without a login. Ignored when `APP_PASSWORD` is set. | *(unset)* |
| `TRUST_PROXY_HOPS` | Number of reverse proxies in front of the API (0-9). | `0` |
| `SESSION_SECRET` | Secret used to sign session cookies. Use a long random value. | *(derived from `APP_PASSWORD`)* |
| `API_TOKEN` | Token for machine clients via `Authorization: Bearer` / `X-API-Key`. | *(unset)* |
| `NODE_ENV` | Set to `production` (served over HTTPS) to add the `Secure` cookie flag. | *(unset)* |
| `APP_ORIGIN` | Comma-separated browser origins that may call the API, besides the host it is served on. | *(unset)* |

> **Note:** Because the cookie uses `SameSite=Lax`, the frontend and API should be served under the same site (e.g. both behind one reverse proxy, `/` → frontend and `/api` → backend — the documented production setup). If you must serve them on genuinely different domains, `SameSite=Lax` cookies won't be sent cross-site.

For a reverse-proxy example (nginx + SSL), see the [example configuration](docs/example/).

### Use locally

Instaed of running this on a server you can also just use it locally.

```bash
# Build and run the full application
task run

# Load test data (optional)
task load-test-data

# Check application health
task health
```

Keep in mind: data is stored **Local**: `./data/contracts/` (relative to the path in which you clone the repo)

#### 🔧 Available Commands

When running locally, you can levevarge [Taskfile](https://taskfile.dev/) to execute most of the necessary commands.

```bash
# Docker workflows
task build          # Build Docker images
task run           # Start application
task stop          # Stop containers
task clean         # Clean up everything

# Data management
task load-test-data    # Load sample contracts
task clear-test-data   # Remove test contracts only
task data-info         # Storage information

# Export functionality
task test-export-markdown  # Test Markdown export feature (ZIP and individual files)
task test-backup           # Test backup feature

# Monitoring
task logs          # View all logs
task health        # Service health status
```
**Configuration Changes:**
To change configuration (app name, API URL, categories), simply update the environment variables in `docker-compose.yml` and restart the app container:

```bash
docker compose restart app
```

## 🚀 CI/CD

### GitHub Actions
- **Docker Build & Push**: Automatically builds and pushes Docker images to GitHub Container Registry

### Docker Images
Images are available at:
- **App**: `ghcr.io/la3mmchen/contracts-app`
- **API**: `ghcr.io/la3mmchen/contracts-api`

**Usage:**
```bash
# Pull and run from registry
docker pull ghcr.io/la3mmchen/contracts-app:latest
docker pull ghcr.io/la3mmchen/contracts-api:latest

# Run with custom configuration
docker run -e APP_NAME="My Contracts" -e API_URL="http://api:3001/api" ghcr.io/la3mmchen/contracts-app:latest
```

## 🌐 Access Points

### Development
- **Frontend**: http://localhost:3000
- **API**: http://localhost:3001

### Production
- **Frontend**: https://contracts.yourdomain.com
- **API**: https://contracts.yourdomain.com/api
- **Health Check**: https://contracts.yourdomain.com/api/health

📡 **For complete API documentation, see [API Documentation](docs/api.md)**

The API provides endpoints for:
- **Core Operations**: CRUD operations for contracts
- **Search & Filtering**: Find contracts by various criteria
- **Export & Backup**: Markdown export with filtering options
- **System Information**: Data storage and statistics

## Export 

📤 **See [Export Documentation](docs/export.md) for detailed export functionality**

## Backup 

📤 **See [Backup Documentation](docs/backup.md) for detailed backup functionality**

## 🔧 Environment Variables

### Frontend (Client)
| Variable | Default | Description |
|----------|---------|-------------|
| `APP_NAME` | `contracts` | Application title displayed in header |
| `CONTRACTS_CATEGORIES` | `subscription,insurance,utilities,rent,services,software,maintenance,other` | Comma-separated list of contract categories |
| `CONTRACTS_STATUSES` | `active,expired,cancelled,terminated,closed` | Comma-separated list of contract statuses |
| `CONTRACTS_FREQUENCIES` | `monthly,quarterly,yearly,weekly,bi-weekly,one-time` | Comma-separated list of payment frequencies |
| `CONTRACTS_CURRENCIES` | `EUR,USD,GBP,CAD,AUD,JPY,CHF,SEK,NOK,DKK` | Comma-separated list of supported currencies (EUR is default) |
| `API_URL` | `http://localhost:3001/api` | Backend API endpoint |

### Backend (API)
| Variable | Default | Description |
|----------|---------|-------------|
| `CONTRACTS_DATA_DIR` | `/app/data` | Directory for storing contract JSON files |
| `PORT` | `3001` | API server port |
| `APP_PASSWORD` | *(unset)* | Shared login password. The API does not start without it, unless `AUTH_DISABLED=true` |
| `AUTH_DISABLED` | *(unset)* | `true` runs the API without a login. Ignored when `APP_PASSWORD` is set |
| `TRUST_PROXY_HOPS` | `0` | Number of reverse proxies in front of the API, so the login limit sees the real client address |
| `SESSION_SECRET` | *(derived from `APP_PASSWORD`)* | Secret used to sign session cookies. Use a long random value |
| `API_TOKEN` | *(unset)* | Token for machine clients via `Authorization: Bearer` / `X-API-Key` |
| `NODE_ENV` | *(unset)* | Set to `production` (HTTPS) to add the `Secure` flag to session cookies |
| `APP_ORIGIN` | *(unset — own host only)* | Comma-separated browser origins that may call the API, besides the host it is served on |
| `PAPERLESS_URL` | *(unset)* | Internal Paperless-ngx base URL used server-side to fetch documents. Enables the Paperless integration when set together with `PAPERLESS_API_TOKEN` |
| `PAPERLESS_PUBLIC_URL` | *(falls back to `PAPERLESS_URL`)* | Public/external Paperless base URL used only for user-facing document links opened in the browser |
| `PAPERLESS_API_TOKEN` | *(unset)* | API token used to authenticate against Paperless-ngx |

**Example custom configuration:**
```yaml
# docker-compose.yml
environment:
  - APP_NAME=My Contract App
  - API_URL=https://contracts.yourdomain.com/api
  - CONTRACTS_CATEGORIES=subscription,insurance,utilities,rent,services,marketing,legal
  - CONTRACTS_STATUSES=draft,pending,active,review,expired,archived
  - CONTRACTS_FREQUENCIES=daily,weekly,monthly,quarterly,annually
  - CONTRACTS_CURRENCIES=EUR,USD,GBP,JPY,CNY,INR,BRL
(...)
environment:

  - CONTRACTS_DATA_DIR=/app/data
```

**Runtime Configuration:**
The frontend uses runtime configuration loaded from environment variables. Configuration is generated automatically when the container starts, so no rebuilds are needed for configuration changes.

### Production Configuration Tips

**1. API URL Configuration:**
- Use `https://` for production (not `http://`)
- Include the full domain: `https://contracts.yourdomain.com/api`
- Ensure the domain matches your SSL certificate

**2. Data Persistence:**
- Mount `/data/contracts:/data` to persist contract data
- Ensure proper permissions: `chmod 755 /data/contracts`

**3. Security:**
- Enable the built-in authentication by setting `APP_PASSWORD` (and a random `SESSION_SECRET`) on the API; set `NODE_ENV=production`, `APP_ORIGIN` and `TRUST_PROXY_HOPS` when served over HTTPS behind a proxy. See [Authentication](#-authentication).
- Alternatively use basic authentication with nginx and set `AUTH_DISABLED=true`
- Enable SSL/TLS encryption
- Consider using environment-specific `.env` files

**4. Monitoring:**
- Check container logs: `docker compose logs -f contracts_app`
- Monitor API health: `curl https://contracts.yourdomain.com/api/health`
- Verify data persistence: `ls -la /data/contracts/`

## 🏗️ Project Structure

```
contracts/
├── client/          # Frontend React application
├── api/            # Backend Express API
├── test-data/      # Sample contract data
├── docs/           # Documentation
├── docker-compose.yml
└── Taskfile.yml    # Development workflows
```

### 📚 Documentation
- **README.md** - Project overview and quick start
- **[API Documentation](docs/api.md)** - Complete API reference and examples
- **[API Schema](docs/api-schema.md)** - Comprehensive API schema and data types
- **[Export Documentation](docs/export.md)** - Detailed export functionality guide
- **[Backup Documentation](docs/backup.md)** - Backup functionality guide
- **[Example Configuration](docs/example/)** - Docker and nginx setup examples
