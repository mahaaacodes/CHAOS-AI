# CHAOS AI

A Windows desktop workspace for working with AI models through provider accounts and API keys that you control.

> **Development status:** Early development. Provider connections, encrypted local API-key storage, provider-specific model discovery, per-provider model preferences, and chat routing through the selected provider/model are implemented. Model comparison is currently Gemini-only. Authentication, cloud sync, a zero-knowledge vault, and a Windows installer are planned work—not current features.

## What works today

- **Electron desktop shell** built with React and TypeScript.
- **Provider connections:** connect, replace, and disconnect API keys for Google Gemini, OpenAI, Anthropic (Claude), Groq, xAI (Grok), and NVIDIA NIM.
- **Local credential protection:** each provider key is encrypted separately using Electron's `safeStorage` API.
- **Provider-specific model discovery:** fetch models using each connected provider's saved API key, then filter out known non-chat catalogue entries (such as image, video, audio, embedding, and classification models).
- **Per-provider model preference:** choose and save a preferred model for each connected provider.
- **Home chat provider picker:** the chat composer shows only the saved preferred model for each connected provider. Change a provider's preferred model on the Providers page, then choose which connected provider to chat with from the home composer.
- **Multi-provider chat:** route text prompts through the selected Gemini, OpenAI, Anthropic, Groq, xAI, or NVIDIA NIM model using that provider's saved key.
- **Gemini model comparison:** send the same prompt to multiple available Gemini models and compare their responses.
- **Conversation history:** save, list, and delete conversations locally. Conversation data is encrypted using Electron's `safeStorage` API.
- **Usage summary:** track request and token counts by provider and model.
- **Renderer security boundaries:** the renderer communicates with the Electron main process through a restricted preload API and IPC handlers validate the sender.

## Current limitations

The following are **not implemented yet**:

- Google sign-in or user accounts.
- Supabase or another cloud backend, database, or cloud synchronization.
- A zero-knowledge / end-to-end encrypted credential vault, recovery keys, or trusted-device management.
- Cross-provider model comparison (the comparison page currently supports Gemini models only).
- Cross-device conversation synchronization.
- A packaged Windows installer, auto-updates, or release distribution workflow.

The current local encryption is **not** a zero-knowledge or end-to-end encryption system. Electron's `safeStorage` protects local secrets using the operating system's credential facilities; it does not provide cloud key synchronization or a user-controlled recovery mechanism.

## Tech stack

| Area | Technology |
| --- | --- |
| Desktop runtime | Electron |
| Build tooling | electron-vite, Vite |
| UI | React, TypeScript |
| Icons | lucide-react |
| Markdown rendering | react-markdown, remark-gfm |
| Provider integrations | Gemini, OpenAI, Anthropic, Groq, xAI, NVIDIA model-list and chat APIs |
| Local secret / conversation encryption | Electron `safeStorage` |

Dependency versions are managed in `package.json` and `package-lock.json`.

## Requirements

- Windows 10 or Windows 11 (x64 development environment).
- A supported Node.js LTS release and its bundled npm.
- Git for Windows.
- Internet access to install packages and download the Electron binary.
- At least one supported provider API key to connect that provider and use its listed models in chat. A Gemini API key is required for the current model-comparison feature.

Electron recommends using a current Node.js LTS release for development. See the [Electron prerequisites](https://www.electronjs.org/docs/latest/tutorial/tutorial-1-prerequisites) and [Node.js release schedule](https://nodejs.org/en/about/previous-releases).

## Run locally

Open Command Prompt or PowerShell in the repository directory.

1. Install dependencies:

   ```cmd
   npm install
   ```

2. Check TypeScript:

   ```cmd
   npm run typecheck
   ```

3. Start the desktop app in development mode:

   ```cmd
   npm run dev
   ```

To create the application build output:

```cmd
npm run build
```

To preview the built application:

```cmd
npm run preview
```

The current build configuration creates Electron/Vite build output. It does **not** create a distributable Windows installer.

## Available scripts

| Command | Purpose |
| --- | --- |
| `npm install` | Install project dependencies |
| `npm run typecheck` | Run TypeScript checks for renderer and Electron configuration |
| `npm run dev` | Start the Electron/Vite development environment |
| `npm run build` | Build the main, preload, and renderer bundles |
| `npm run preview` | Preview the built application |

## Electron installation troubleshooting

Electron requires a platform-specific binary in addition to its npm package. If the package is present but Electron reports that it did not install correctly:

1. Retry the Electron install script with visible output:

   ```cmd
   npm rebuild electron --foreground-scripts --verbose
   ```

2. Check whether the binary is present:

   ```cmd
   npx electron --version
   ```

If installation still fails, inspect the verbose output and consult the [official Electron installation FAQ](https://www.electronjs.org/docs/latest/faq) before changing project dependencies. Network restrictions, proxies, and download configuration can affect binary installation.

## Security and data handling

- Each configured provider API key is encrypted locally with Electron's `safeStorage` API.
- Provider keys are decrypted in the Electron main process only when requesting that provider's model catalogue.
- Provider model preferences are stored locally as non-secret configuration.
- Conversation history is encrypted locally with Electron's `safeStorage` API.
- Provider requests are made from the Electron main process directly to the selected provider API using the user's configured key.
- Usage summaries are stored locally as application data.
- Do not commit API keys, local environment files, credentials, or personal conversation data to the repository.
- Local encryption should not be described as E2EE, zero-knowledge storage, or cloud-vault security.

Review the threat model and complete a security audit before distributing production builds.

## Planned implementation roadmap

1. Stabilize the desktop shell, build, and security boundaries.
2. Design account authentication and the desktop sign-in flow.
3. Define the user-scoped database schema and row-level access policies.
4. Specify the vault threat model, key lifecycle, recovery, and device authorization.
5. Implement client-side vault encryption and encrypted synchronization.
6. Add provider adapters while keeping provider credentials out of the application backend.
7. Add conversation synchronization and model/provider management.
8. Add Windows packaging, signing, update delivery, and release automation.

Provider APIs, Electron/Node compatibility, OAuth requirements, and hosted-service limits must be checked against current vendor documentation when those integrations are implemented.
