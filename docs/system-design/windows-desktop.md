# Windows desktop installation and releases

Run `LeetAnki-Setup-<version>-x64.exe` under the Windows account that will use LeetAnki. The per-user installer adds a Start menu entry. The first launch initializes local PostgreSQL, applies migrations, and seeds the study catalog. Node.js, Docker, and a PostgreSQL service are unnecessary on the user's computer.

In a signed build connected to the release feed, LeetAnki checks for updates on launch and every six hours while open. The toolbar changes to **Update available**. Open it for the version and release notes, choose **Download update**, then **Restart and install**. The normal workspace close confirmation still applies when a recording or an unsaved edit is active. **Check for updates** is available in the same panel. Preview builds can be upgraded by running a newer installer.

## Data and recovery

The desktop profile is at `%APPDATA%\LeetAnki Desktop`. Its `workspace-data` subdirectory holds the database, uploaded study PDFs, attempt recordings, database dumps, and logs. Browser sessions and profile data also live outside the install directory. Uninstalling the application retains this data. The workspace uses a stable private loopback origin at `http://127.0.0.1:3210` for browser storage and a dynamically assigned loopback port for PostgreSQL.

Before applying new migrations to an existing database, LeetAnki writes a PostgreSQL recovery dump under `workspace-data\backups\before-upgrade`. Use **Settings → Backups & data** for a portable Workspace ZIP and Device recovery file. Import both when moving to another computer or switching from a source checkout. Those files also cover data kept separately from PostgreSQL, such as uploaded PDFs.

If first launch fails, the dialog points to `workspace-data\desktop.log`. The same log is accessible via **Updates → Health check** after a successful launch. The optional AI worker reads `GEMINI_API_KEY` and `GEMINI_INSIGHTS_MODEL` from `workspace-data\settings.env`. Anki package import/export requires a separately installed Python environment with Anki and an `ANKI_PYTHON` path in the same file. The embedded POSIX terminal is unavailable on Windows.

## Build an installer

On Windows x64, use Node.js 24, the repository's pinned pnpm version, and Visual Studio C++ build tools. Build from a clean checkout. The packager checks the PostgreSQL archive against a pinned digest and bundles the x64 redistributable C++ runtime from Visual Studio. To use another redistributable CRT directory, set `LEETANKI_WINDOWS_CRT_DIR`.

```powershell
pnpm install --frozen-lockfile --node-linker=hoisted
pnpm desktop:package:windows
```

Find the installer in `.windows-build\installers\<version>`. The **Windows desktop** GitHub Actions workflow also builds a preview installer, installs it, uploads a PDF, installs a higher version, and verifies that the same PDF remains available. The downloadable installer appears under the workflow run's artifacts once the job succeeds. An unsigned preview may produce a Windows SmartScreen prompt.

## Release with updates

1. Set repository variables `LEETANKI_WINDOWS_UPDATE_URL` to the HTTPS directory that will serve updates and `LEETANKI_WINDOWS_PUBLISHER` to the certificate's publisher name. Set the electron-builder signing secrets `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD`. Use a code-signing certificate trusted by Windows. The release script checks the Authenticode signatures and the installed updater's publisher pin.
2. Set the new version in `package.json`. Run the **Windows desktop** workflow with **signed** enabled, or create a matching tag such as `v0.1.1` for version `0.1.1`. The job builds and tests the installer and returns the release files as a private workflow artifact.
3. Transfer the signed installer and its blockmap to the configured HTTPS directory. Publish `latest.yml` only when its referenced artifacts are available. Keep previous installer blockmaps available for clients upgrading from earlier versions. A short plain-text `releaseNotes` field in `latest.yml` can provide the changelog shown by the app.
4. Before promoting the release, use a test feed and a signed previous build to verify that **Check for updates → Download update → Restart and install** relaunches the new version and preserves user data.

The source repo and CI artifacts can stay private. Use a separate endpoint for distributing installers and update files. The installed desktop uses Windows signature verification and the publisher pin to authenticate executables. It downloads update metadata over HTTPS and checks the installer against the provided checksum.
