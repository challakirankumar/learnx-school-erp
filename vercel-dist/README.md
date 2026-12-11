# vercel-dist — runtime payloads

The three payload files that belong in this folder are too large for the
GitHub API tool that assembled this repository, so they are uploaded once via
the web interface (open this folder on github.com → **Add file → Upload
files** → drag the three files → Commit changes):

| File | Size | Purpose |
| --- | --- | --- |
| `mini-service-api-node.js` | ~6.8 MB | Node bundle of the Express API, booted in-process by `src/server/vercel-api.ts` |
| `school.db.gz` | ~9.4 MB | Compressed SQLite snapshot — restored to `/tmp` at cold boot; source of truth for the demo data |
| `cc-kit-payload.json` | ~0.4 MB | AI Command Centre kit files (base64 JSON) — extracted to `/tmp` at cold boot |

Until the three files are present the app deploys, but sign-in and every
`/api` route fail. The SHA-256 checksums are listed in the repository README.
