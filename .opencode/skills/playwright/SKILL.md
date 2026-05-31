# Playwright - Browser Automation Skill

MUST USE for any browser-related tasks. Browser automation via Playwright MCP - verification, browsing, information gathering, web scraping, testing, screenshots, and all browser interactions.

## When to Use

- Any browser interaction or automation
- Web scraping or data extraction from websites
- Taking screenshots of web pages
- Testing web applications
- Filling forms, clicking buttons, navigating pages
- Verifying UI changes in a running application

## Capabilities

- Navigate to any URL
- Take screenshots and save to file
- Click elements, fill forms, select dropdowns
- Execute JavaScript in browser context
- Wait for elements, network requests, page loads
- Handle multiple pages/tabs
- Extract text content from pages
- Interact with iframes

## Anti-Patterns

- NEVER use curl, wget, or webfetch for interactive browser tasks
- NEVER attempt to test UI changes without actually opening the browser
- NEVER skip verification of visual changes with screenshots

## Workflow

1. Identify the browser task (navigate, verify, scrape, test)
2. Use Playwright MCP tools to perform the action
3. Verify results (screenshot, extracted data, etc.)
4. Report findings with evidence
