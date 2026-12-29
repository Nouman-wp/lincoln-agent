# Timmy: the 1527 Lincoln estimate agent

Ask a 335-tab construction estimate a question, by typing or by talking, and get an answer backed by the actual rows.

**[Open the live app](https://lincoln-agent.vercel.app)**

![Timmy's welcome screen, with a question box and example questions](docs/app.png)

Timmy answers questions about one Excel workbook: the priced bill of materials (BOM) for an 8-story apartment building at 1527 Lincoln Blvd, Santa Monica. It covers 11,090 lines and $69,295,435.56 of work.

**The AI never reads the whole spreadsheet, and it is told never to do the maths itself.** It writes a database query, SQLite works out the answer from every matching row, and the AI explains the result in plain English.

| You ask | Timmy runs | Timmy answers |
|---|---|---|
| What is the total cost of plumbing? | `SELECT direct_cost FROM trade_summary WHERE trade='Plumbing'` | The total cost for the Plumbing trade is $1,889,662.82. |

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [How a question is answered](#how-a-question-is-answered)
- [Tech stack](#tech-stack)
- [File structure](#file-structure)
- [Data](#data)
- [Memory and caching](#memory-and-caching)
- [Run it locally](#run-it-locally)
- [Environment variables](#environment-variables)
- [Testing](#testing)
- [Limits](#limits)
- [Editing the diagrams](#editing-the-diagrams)

## Features

- **Chat** with answers whose figures are checked against the data before they appear, plus tables where they help.
- **Voice calls** in the browser. Timmy waits until you finish, and says "about 1.9 million dollars" instead of reading out every digit.
- **Visible working.** "How I got this" shows the query and the rows behind an answer.
- **Model fallback.** If one AI model fails, is slow or hits its limit, the next takes over.
- **Optional Google sign-in**, which saves chats and lets Timmy remember short notes about you.

## Architecture

![Architecture: the browser, the Vercel server, outside services, and how the data is prepared](docs/architecture.png)

- **The workbook database ships inside the app**, so a query is a local file read, not a network call.
- **Secret keys stay on the server.** The browser only gets the Supabase URL and publishable key, which are meant to be public.
- **There is no agent framework.** The loop is hand-written in [`loop.ts`](agent/loop.ts#L72) on top of the Vercel AI SDK.

## How a question is answered

![System design: one question from start to finish, model fallback, voice calls and design goals](docs/system-design.png)

The same path as a flowchart:

```mermaid
flowchart TD
    A([Question, typed or spoken]) --> B{"Valid and under<br/>20 a minute?"}
    B -- No --> X([Clear error message])
    B -- Yes --> C["Load notes and recent chats<br/>(signed-in users only)"]
    C --> D{"Guest's first question,<br/>already answered?"}
    D -- Yes --> Z([Show or speak the answer])
    D -- No --> E["Ask the AI model"]
    E -- "Fails, slow or at its limit" --> F{"Another model left?"}
    F -- Yes --> E
    F -- No --> W{"Limit clears within 15 s?<br/>(waits once)"}
    W -- Yes --> E
    W -- No --> X
    E -- "Wants data" --> G["Run a tool"]
    G --> H["Read lincoln.db, read-only"]
    H -- "Rows, or an error to fix<br/>(5 rounds at most)" --> E
    E -- "Writes an answer" --> I{"Typed answer?"}
    I -- No --> Z
    I -- Yes --> J{"Figures match<br/>the data?"}
    J -- Yes --> Z
    J -- "No, sent back once" --> E
    Z -.-> L["LangSmith trace,<br/>sent after the answer"]
```

| Step | Code |
|---|---|
| Browser sends the question | [`frontend/lib/api.ts:9`](frontend/lib/api.ts#L9) |
| Server checks it | [`backend/chat.ts:31`](backend/chat.ts#L31) |
| Rate limit per visitor | [`backend/limit.ts:4`](backend/limit.ts#L4) |
| Notes and recent chats | [`backend/account.ts:9`](backend/account.ts#L9) |
| Saved answers | [`backend/chat.ts:22`](backend/chat.ts#L22) |
| Agent loop | [`agent/loop.ts:72`](agent/loop.ts#L72) |
| Model order | [`agent/models.ts:9`](agent/models.ts#L9) |
| Tools | [`agent/tools.ts:6`](agent/tools.ts#L6) |
| SQL safety check | [`backend/db.ts:31`](backend/db.ts#L31) |
| Figure check | [`agent/figures.ts:13`](agent/figures.ts#L13) |

## Tech stack

Each name links to the official site, and each file link opens the exact line where it is used.

### AI and voice

| Technology | Type | What it does here | Where in the code |
|---|---|---|---|
| [Vercel AI SDK](https://ai-sdk.dev) 7 | SDK | Calls the models, streams words, handles tool calls | [`agent/loop.ts:34`](agent/loop.ts#L34)<br>[`agent/tools.ts:7`](agent/tools.ts#L7) |
| [Groq](https://console.groq.com/docs) | API | Runs GPT-OSS 120B, then Qwen 3.8 27B, then GPT-OSS 20B | [`agent/models.ts:21`](agent/models.ts#L21) |
| [Claude API](https://platform.claude.com/docs) | API | Claude Haiku 5.5, tried first if a key is added. Not active today | [`agent/models.ts:12`](agent/models.ts#L12) |
| [LangSmith](https://docs.langchain.com/langsmith) | SDK | Records each step so answers can be inspected | [`backend/trace.ts:10`](backend/trace.ts#L10) |
| [Deepgram](https://developers.deepgram.com) | API | Timmy's voice: Apollo, with Arcas as backup | [`backend/speech.ts:19`](backend/speech.ts#L19) |
| [Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API) | Browser API | Turns speech into text, and is the last backup voice | [`frontend/lib/speech.ts:17`](frontend/lib/speech.ts#L17) |

### App, data and hosting

| Technology | Type | What it does here | Where in the code |
|---|---|---|---|
| [Next.js](https://nextjs.org) 16 | Framework | Serves the page and the API routes | [`frontend/app/page.tsx:1`](frontend/app/page.tsx#L1)<br>[`frontend/app/api/chat/route.ts:1`](frontend/app/api/chat/route.ts#L1)<br>[`frontend/app/api/speech/route.ts:1`](frontend/app/api/speech/route.ts#L1) |
| [React](https://react.dev) 19 | Library | The interface | [`frontend/components/workspace.tsx:25`](frontend/components/workspace.tsx#L25) |
| [TypeScript](https://www.typescriptlang.org) 5 | Language | Everything except the data script | [`tsconfig.json:2`](tsconfig.json#L2) |
| [Tailwind CSS](https://tailwindcss.com) 4 | Library | Styling and themes | [`frontend/styles.css:1`](frontend/styles.css#L1) |
| [react-markdown](https://github.com/remarkjs/react-markdown) + [remark-gfm](https://github.com/remarkjs/remark-gfm) | Library | Shows formatted answers and tables | [`frontend/components/message.tsx:95`](frontend/components/message.tsx#L95) |
| [highlight.js](https://highlightjs.org) | Library | Colours the SQL | [`frontend/components/code.tsx:46`](frontend/components/code.tsx#L46) |
| [SQLite](https://sqlite.org) through [node:sqlite](https://nodejs.org/api/sqlite.html) | Database | Holds the workbook, opened read-only | [`backend/db.ts:14`](backend/db.ts#L14) |
| [Python](https://www.python.org) + [openpyxl](https://openpyxl.readthedocs.io) | Script | Turns the Excel file into the database, once | [`data/build_db.py:40`](data/build_db.py#L40) |
| [Zod](https://zod.dev) 4 | Library | Checks requests and tool inputs | [`backend/chat.ts:11`](backend/chat.ts#L11)<br>[`agent/tools.ts:10`](agent/tools.ts#L10) |
| [Supabase](https://supabase.com/docs) | SDK + API | Google sign-in, saved chats and notes | [`frontend/lib/account.ts:64`](frontend/lib/account.ts#L64)<br>[`frontend/lib/chats.ts:109`](frontend/lib/chats.ts#L109)<br>[`backend/account.ts:15`](backend/account.ts#L15) |
| [Vercel](https://vercel.com/docs) | Hosting | Every push to `main` goes live | [`vercel.json:4`](vercel.json#L4) |

## File structure

```text
lincoln-agent/
├── agent/                    The AI side
│   ├── loop.ts               Agent loop: model, tools, fallback, retries
│   ├── models.ts             Which models are used, and in what order
│   ├── prompt.ts             Instructions, table descriptions and key facts
│   ├── tools.ts              SQL, item search, row reading and memory tools
│   ├── figures.ts            Checks figures against the data
│   ├── types.ts              Shared types and the call greeting
│   └── evals/
│       ├── questions.json    42 test questions with known answers
│       └── run.mjs           Asks them all and marks the answers
├── backend/                  The server side
│   ├── chat.ts               Handles a question, caches and streams answers
│   ├── db.ts                 Opens SQLite and guards every query
│   ├── account.ts            Notes and past chats for signed-in users
│   ├── speech.ts             Text to speech through Deepgram
│   ├── limit.ts              Requests per minute for each visitor
│   └── trace.ts              Sends finished runs to LangSmith
├── data/
│   ├── build_db.py           Turns the Excel workbook into the database
│   └── lincoln.db            The finished database (15.4 MB)
├── docs/                     README images and their Excalidraw sources
├── frontend/                 The browser side
│   ├── app/                  Page, layout, icon and API routes
│   ├── components/
│   │   ├── workspace.tsx     Main screen
│   │   ├── sidebar.tsx       Chat list
│   │   ├── account-menu.tsx  Sign-in and saved notes
│   │   ├── composer.tsx      Question box
│   │   ├── message.tsx       Answers and "How I got this"
│   │   ├── code.tsx          Code blocks
│   │   ├── call-screen.tsx   Voice call screen
│   │   ├── companion.tsx     Timmy, the character
│   │   └── icons.tsx         Icons
│   ├── lib/
│   │   ├── api.ts            Sends questions and reads the stream
│   │   ├── chats.ts          Saves and syncs chats
│   │   ├── account.ts        Google sign-in
│   │   ├── use-call.ts       Runs a voice call
│   │   ├── speech.ts         Listening and speaking
│   │   ├── spoken.ts         Rounds figures for speech
│   │   └── theme.ts          Light and dark theme
│   ├── fonts/                Satoshi
│   ├── styles.css            Styles and theme colours
│   └── next.config.ts        Adds the database to the deployment
├── package.json
├── tsconfig.json
└── vercel.json
```

## Data

[`build_db.py`](data/build_db.py#L39) reads the workbook once and writes `data/lincoln.db`. The workbook has formulas without saved results, so the script recalculates them with Excel's own rounding.

| Table | Rows | What it holds |
|---|---|---|
| `bom` | 11,090 | Every line of the main bill |
| `trade_lines` | 7,999 | The same work, grouped on the 332 trade tabs |
| `trade_summary` | 332 | One total per trade tab |
| `sheet_text` | 97 | Text such as the owner, architect and exclusions |
| `bom_fts` | | Text search index over `bom` |

Blank cells stay blank. For example, 2,956 lines have no quantity, and Timmy can say so instead of treating them as zero.

The original Excel file is not in this repo. To rebuild the database from it (this replaces `data/lincoln.db`):

```bash
pip install openpyxl
python data/build_db.py "path/to/workbook.xlsx"
```

## Memory and caching

| What | Where it is kept | How long |
|---|---|---|
| Current chat | The browser sends up to 8 earlier messages with each question | While that chat is in use |
| Guest chats | Browser local storage | Until deleted, or moved to an account at sign-in |
| Signed-in chats and up to 30 notes | Supabase | Until deleted |
| Answers to guests' first questions | Server memory, up to 300 | Until the server restarts or a new version is deployed |

## Run it locally

You need [Node.js](https://nodejs.org) (tested on 24.16) and a [Groq API key](https://console.groq.com/keys). The database is already in the repo.

1. Get the code and install the packages.

   ```bash
   git clone https://github.com/Nouman-wp/lincoln-agent.git
   cd lincoln-agent
   npm install
   ```

2. Create a file named `.env.local` in the project folder with at least this line:

   ```bash
   GROQ_API_KEY=your-key
   ```

3. Build and start the app, then open http://localhost:3000.

   ```bash
   npm run build
   npm start
   ```

## Environment variables

| Variable | Needed? | Without it |
|---|---|---|
| `GROQ_API_KEY` | Yes, unless a Claude key is set | Timmy can't answer |
| `ANTHROPIC_API_KEY` | Optional | Claude is skipped and Groq is used |
| `DEEPGRAM_API_KEY` | Optional | Calls use the browser's own voice |
| `NEXT_PUBLIC_SUPABASE_URL`<br>`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Optional | No sign-in, saved accounts or notes |
| `LANGSMITH_API_KEY`<br>`LANGSMITH_PROJECT`<br>`LANGSMITH_ENDPOINT` | Optional | Runs are not recorded |

Never commit `.env.local`. Git already ignores it. On Vercel, add the same variables in the project settings and redeploy.

Sign-in on a new Supabase project also needs Google switched on, the `chats` and `memories` tables with row-level security, and the `search_chats` function. Their setup SQL is not in this repo.

## Testing

[`questions.json`](agent/evals/questions.json) holds 42 questions whose answers were worked out from the workbook separately. With the app running:

```bash
node agent/evals/run.mjs http://localhost:3000 chat
```

On Groq's free plan, the script can send questions too quickly. "Too many questions at once" or "HTTP 429" means a question was refused, not answered wrongly.

## Limits

- **The figure check has gaps.** It covers typed answers, not voice calls, and sends an answer back only once. It looks at exact dollar amounts, numbers with thousands separators, and queries that return a single number.
- **Groq's free plan** allows about 100 requests a day for each model, and most questions need two.
- **Voice calls need Chrome or Edge.**
- **The live app is public.** Anyone with the link can ask about the figures in the workbook.

## Editing the diagrams

Open [excalidraw.com](https://excalidraw.com), choose **Open**, and pick [architecture.excalidraw](docs/architecture.excalidraw) or [system-design.excalidraw](docs/system-design.excalidraw). Then export a PNG over the old one in `docs/`.
