# CHAOS AI

CHAOS AI is a Windows desktop workspace for using AI providers through user-owned accounts and credentials.

## Project foundation

The initial desktop shell uses Electron, React and TypeScript. Electron creates a context-isolated, sandboxed renderer with Node integration disabled. The renderer currently contains only the first workspace layout; provider access, authentication, persistence and encryption are not implemented yet.

## Requirements

- Windows 10 or 11
- Node.js (LTS recommended) and npm
- Git for Windows

## Run locally

From Command Prompt, in the project directory:

```cmd
npm install
npm run dev
```

Create a production build with `npm run build`. The current foundation does not yet package a Windows installer.

## Planned implementation order

1. Desktop shell and security boundaries
2. Supabase Google sign-in with PKCE and a desktop callback flow
3. User-scoped database schema and RLS migrations
4. Vault threat model, key lifecycle, device authorization and recovery design
5. Local encrypted credential storage and synchronization format
6. First provider adapter and direct user-key requests
7. Conversation persistence and chat streaming
8. Additional providers, sync, device controls and Windows packaging

Provider API availability, SDK compatibility, OAuth setup and Supabase plan limits must be checked against current vendor documentation before those integrations are implemented. Provider keys must never be sent to the CHAOS AI backend for inference.
