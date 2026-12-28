# CodeAlpha_ProjectManager
Task 3: group projects, task board, assignment, comments, notifications and WebSocket live updates.

Stack: HTML, CSS, JavaScript, Express.js, SQLite.

## Run
Needs Node.js 22.13 or newer.

    npm install
    npm start

Open http://localhost:3003

Also: priority, due dates, descriptions, drag and drop, progress bar, task deletion.
Security: hashed passwords, login rate limit, logout ends the session, dark mode.
If you ran an earlier version, delete data.db first.

## Latest
Activity history, owner-only member removal, task filters. Password change.
Delete data.db from any earlier version.

## Deploy with Docker
    docker build -t app .
    docker run -p 3003:3003 app
Data is lost when the container is removed.
