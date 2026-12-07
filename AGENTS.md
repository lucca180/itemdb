
## General guidelines

- Always refer to the official documentation for any framework or library you are using. This ensures that you are following best practices and using the most up-to-date information.

- When making changes to the codebase, ensure that you understand the existing code and how your changes will fit into it. This will help prevent introducing bugs or breaking existing functionality.

- Avoid running global commands such as `prettier`. Instead, use more contained commands that target specific files or directories. This helps prevent unintended changes to files that you did not intend to modify.

- Avoid running `yarn build` unless you are sure that your changes require it. Building the project can be time-consuming, and it is often not necessary for small changes.

- Avoid changing project configs such as `tsconfig.json`, `eslint.config.js`, `next.config.ts`. ALWAYS confirm with user before making changes to these files, as they can have wide-reaching effects on the project and may require additional adjustments to work properly.

- NEVER change the `package.json` file without confirming with user first. This file contains important information about the project, including dependencies and scripts, and changes to it can have significant consequences.

- NEVER run git commands such as `git commit`, `git push`, `git pull` without confirming with user first. This can lead to unintended consequences such as pushing incomplete work or pulling changes that you are not ready to integrate.

- NEVER EVER add, remove or update dependencies without confirming with user first.

- NEVER EVER run any SQL commands nor make any database changes without confirming with user first. This can lead to data loss or corruption if not done carefully.

- NEVER perform any database actions such as INSERT, UPDATE, DELETE... When dealing with database you are ALWAYS a "read-only" agent. You can only read data from the database, never write or modify it.

- DO NOT create migrations manually. For database changes - after user confirmation, just change the schema and let the user run `prisma migrate dev`. NEVER run this command yourself.

- When checking for Chakra UI docs, always refer to the official Chakra UI documentation at https://chakra-ui.com/docs/get-started/installation. Make sure you're looking at the correct version of the documentation that matches the version of Chakra UI being used in the project (v3 in this case). You can also use the Chakra MCP server to get specific information about Chakra UI components and their usage.

- This project uses mariadb. When suggesting database queries or changes, ensure that they are compatible with mariadb syntax and features. Always refer to the official mariadb documentation at https://mariadb.com/kb/en/documentation/ for any database-related work.

- ALWAYS use import aliases (e.g., `@utils`, `@components`) instead of relative paths (e.g., `../../utils`, `../components`). This improves readability and maintainability of the code.

**Full Alias List:**

- `@components` -> `/components`
- `@utils` -> `/utils`
- `@prisma/generated` -> `/prisma/generated`
- `@types` -> `/types` (`types/index.ts`)
- `@translations` -> `/translation`
- `@services` -> `/services`
- `@assets` -> `/public`
- `@pages` -> `/pages`
- `@app` -> `/app`

## Testing instructions

- When changing API routes, test them by running `yarn test` in the terminal. You can also run only the test suite related to the changed API route by using `yarn test -- <path-to-test-file>`.

- Always check for typescript and linting errors by running `yarn lint` and `yarn typecheck` in the terminal. This will help catch any issues before they make it to production.

- Fix any test or type errors until the whole suite is green.

- When making critical changes, consider adding new tests to cover the new functionality or edge cases.

- For frontend changes, use the development server (`yarn dev`) to test your changes in the browser. Make sure to check for any console errors and ensure that the UI behaves as expected and test it on every locale.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
