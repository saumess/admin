# Mess Admin Dashboard

Admin panel for the SAU Mess Management System. Used by mess admins to manage
students, generate mess cards and view scan reports.

## Features
- Admin login
- Sync student data from Google Sheet (payments, status)
- Generate mess cards for students
- Reports and dashboard from the scan log
- Update site content

## Tech Stack
- Vite + <React/Vue/vanilla JS>
- Database: <MySQL/other>, schema in `/sql`
- Backend: <Node/Express or other>

## Getting Started
```bash
git clone https://github.com/saumess/admin.git
cd admin
npm install
cp .env.example .env
npm run dev
```

## Database Setup
Run the scripts in `/sql` in this order:
1. `<schema file>` creates tables (students, scan_log, accounts, content)
2. `<seed file>` adds a default admin account

## Environment Variables
| Variable | Description |
|---|---|
| `VITE_API_URL` | Backend base URL |

## Project Structure
```
admin/
├── public/   static assets
├── sql/      database schema and seed scripts
└── src/      application code
```

## Related
- [scanpage](https://github.com/saumess/scanpage): worker-facing scan and verify page

## Screenshots
<add dashboard screenshot>
