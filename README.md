<hgroup>
    <h1 align="center">Apollo State Sync</h1>
    <p align="center">
        Synchronize Apollo Client state effortlessly across all browsing contexts, such as browser tabs, windows, and iframes.  
    </p>
    <p align="center">
        Apollo State Sync keeps Apollo Client state consistent across browsing contexts without redundant network requests.
    </p>
    <p align="center">
        It syncs Apollo's in-memory cache and reactive variables across contexts, and can persist state between sessions so users can resume where they left off. It also avoids duplicate GraphQL subscription channels across contexts.
    </p>
</hgroup>

## 💡 Why use it?

Modern web apps often run across multiple browser tabs or windows within the same workflow. Without shared state synchronization, users can end up with inconsistent data:

- logged in status differs across tabs
- Data edited in one tab stays outdated in another until a manual refresh.
- in-memory caches are inconsistent across tabs
- GraphQL subscriptions are duplicated across tabs
- app state resets unexpectedly when a tab is reopened

Apollo State Sync solves this by keeping state in sync across browsing contexts and user sessions. [Apollo Shared WS](./package/apollo-shared-ws) reuses a shared WebSocket connection to share active subscription channels.

## ✨ Features

- Syncs Apollo Client's state across all browsing contexts.
  - browser tabs
  - windows
  - iframes
  - other active app instances
- Keeps Apollo cache and reactive variables synchronized in real time
- Persists state across browser restarts and user sessions
- Optionally, encrypts the persisted state with to protect user-specific data
- Reuses a single shared WebSocket connection for GraphQL subscriptions
- Minimizes duplicate network traffic by indexing GraphQL subscription channels by payload
- Helps build multi-window and multi-tab apps without custom state plumbing

❗ Apollo State Sync keeps Apollo state synchronized across tabs and windows. For shared GraphQL subscription channels and a single reused WebSocket connection across browsing contexts, install and configure [Apollo Shared WS npm package](./package/apollo-shared-ws).

## 💻 Example use-cases

Explore the [examples](./examples) directory for video demos and sample projects showcasing Apollo State Sync and Apollo Shared WS in action.

|                                                                                                      Shopping site                                                                                                       |                                                                                                    Social media                                                                                                    |
| :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| [<img alt="Preview of the shopping site demo video" width="320" src="./assets/Shopping%20Site%20Example%20-%20Demo%20Thumbnail.png" />](https://github.com/user-attachments/assets/18df5e73-f7a6-417f-8398-2bb8251ccc3e) | [<img alt="Screenshot of the live social media app" width="320" src="./assets/Social%20Media%20Live%20Demo%20-%20In%20Action%20Screenshot.png" />](https://sdev-buildz.github.io/apollo-state-sync/examples/posts) |
|                                                      Watch the <a href="https://github.com/user-attachments/assets/18df5e73-f7a6-417f-8398-2bb8251ccc3e">video</a>                                                       |                                                                Try the [live demo](https://sdev-buildz.github.io/apollo-state-sync/examples/posts)                                                                 |

- User logs in from one tab and is automatically logged in on all other tabs
- Shopping cart updates are shared instantly across every open tab
- Chat applications, dashboards, live-location apps, or scoreboards can be opened in multiple windows without extra network load
- Long-lived user workflows continue seamlessly after closing and reopening the browser

## 📦 Installation

```sh
npm install apollo-state-sync
```

<details>
<summary><strong>Using pnpm</strong></summary>

#### 1) For non-monorepos.

```sh
pnpm add apollo-state-sync
```

#### 2) Adds to specific workspace.

```sh
pnpm add apollo-state-sync --filter="./packages/my-workspace"
```

#### 3) Adds to root workspace.

```sh
pnpm add apollo-state-sync -w
```

</details>

<details>
<summary><strong>Using yarn</strong></summary>

#### 1) For non-monorepos

```sh
yarn add apollo-state-sync
```

#### 2) Adds to specific workspace.

```sh
yarn workspace <workspace-name> add apollo-state-sync
```

#### 3) Adds to root workspace.

```sh
yarn add -W apollo-state-sync
```

</details>

## ⚙️ How it works ( Architecture )

Apollo State Sync listens for state changes in Apollo Client and broadcasts them across browsing contexts using Broadcast Channels. It can also persist state in Local Storage so it remains available when the user reopens the app.

## 🤖 Migration Automation

If you want to migrate an existing Apollo Client TypeScript project to Apollo State Sync, you can run the following commands:

```sh
npm i --save-dev ts-morph
npx apollo-state-sync --help
npx apollo-state-sync
```

By default, WebSocket migration is not enabled. For details on WebSocket configuration and migration, see the [Apollo Shared WebSocket documentation](./packages/apollo-shared-ws/README.md).

To know what the migration does, or to migrate manually, refer to this [API_OVERVIEW](./API_OVERVIEW.md) guide.

## 🔌 API reference

For most use cases, refer to the [API_OVERVIEW](./API_OVERVIEW.md) guide.\
For advanced configurations, refer to this [API Reference](https://sdev-buildz.github.io/apollo-state-sync/api-reference).

## 👥 Community & Support

- 💬 _**Have an idea?**_ Suggest new features in [GitHub Discussions](../../discussions).

- 🚀 _**Support me or my projects**_ through [donations](https://buymeacoffee.com/stevenx.dev).

- 💼 _**Need custom work or consultation?**_ I am available for hire! Reach out via [email](mailto:stevexdev@zohomail.in).
